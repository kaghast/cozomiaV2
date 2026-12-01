import crypto from 'node:crypto';
import { type Readable } from 'node:stream';
import { ERROR_CODES } from '@cozomia/shared';
import { blockMediaIds, PAGE_TRANSFER_FORMAT, pageTransferSchema, pageUpsertSchema, remapBlockMedia } from '@cozomia/validation';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { AuditService } from '../system/index.js';
import { MediaService } from './media.service.js';
import { PagesService } from './pages.service.js';

const sha256 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

async function readAll(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of body) chunks.push(typeof c === 'string' ? Buffer.from(c) : (c as Buffer));
  return Buffer.concat(chunks);
}

export interface ImportResult {
  page: { id: string; title: string; slug: string };
  created: boolean;
  media: { uploaded: number; reused: number };
}

/**
 * Page export / import between environments (ADR-052): the working copy of one page and the
 * images it uses travel as one JSON file. The import never publishes — it creates a draft page,
 * or (when confirmed) replaces the draft of the page with the same slug, keeping the replaced
 * working copy as a restore point.
 */
@Injectable()
export class PageTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly media: MediaService,
    private readonly pages: PagesService,
    private readonly audit: AuditService,
  ) {}

  async export(pageId: string, actorId: string) {
    const snap = await this.pages.workingCopy(pageId);
    const ids = [...new Set([snap.ogImageId, ...snap.blocks.flatMap((b) => blockMediaIds(b.type, b.data))].filter(Boolean) as string[])];
    const rows = await this.prisma.media.findMany({ where: { id: { in: ids }, deletedAt: null } });
    const media = [];
    for (const m of rows) {
      const stored = await this.storage.get(m.storageKey);
      if (!stored) continue; // file gone: the import drops the reference (or reports a required image)
      media.push({ ref: m.id, name: m.originalName, alt: m.alt, caption: m.caption, focalX: m.focalX, focalY: m.focalY, data: (await readAll(stored.body)).toString('base64') });
    }
    await this.audit.record({ actorUserId: actorId, action: 'content.page.export', entityType: 'page', entityId: pageId, after: { slug: snap.slug, media: media.length } });
    return {
      file: `cozomia-sayfa-${snap.slug}-${new Date().toISOString().slice(0, 10)}.json`,
      bundle: {
        format: PAGE_TRANSFER_FORMAT,
        version: 1 as const,
        exportedAt: new Date().toISOString(),
        page: {
          title: snap.title,
          slug: snap.slug,
          template: snap.template,
          seoTitle: snap.seoTitle,
          seoDescription: snap.seoDescription,
          ogImageId: snap.ogImageId,
          noindex: snap.noindex,
          blocks: snap.blocks,
        },
        media,
      },
    };
  }

  async import(file: { buffer: Buffer } | undefined, overwrite: boolean, actorId: string): Promise<ImportResult> {
    if (!file?.buffer?.length) throw AppException.badRequest(ERROR_CODES.VALIDATION_FAILED, 'Dosya seçilmedi.');
    let raw: unknown;
    try {
      raw = JSON.parse(file.buffer.toString('utf8'));
    } catch {
      throw AppException.badRequest(ERROR_CODES.VALIDATION_FAILED, 'Dosya okunamadı: geçerli bir JSON dışa aktarım dosyası seçin.');
    }
    const parsed = pageTransferSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      throw new AppException(ERROR_CODES.VALIDATION_FAILED, `Dosya içe aktarılamadı: ${issue.message} (${issue.path.join('.') || 'dosya'})`, HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const bundle = parsed.data;

    // Decide on the target before anything is uploaded.
    const existing = await this.prisma.pageTranslation.findFirst({ where: { locale: 'tr', slug: bundle.page.slug, page: { deletedAt: null } }, select: { pageId: true, title: true } });
    if (existing && !overwrite) {
      throw AppException.conflict(`“/${bundle.page.slug}” adresinde zaten bir sayfa var (${existing.title}). Taslağını bu dosyayla değiştirmek için onaylayın.`, ERROR_CODES.PAGE_EXISTS);
    }

    // Images: reuse an identical file already in the library, otherwise upload (validated and re-encoded).
    const map = new Map<string, string>();
    let uploaded = 0;
    let reused = 0;
    for (const m of bundle.media) {
      const buffer = Buffer.from(m.data, 'base64');
      const same = await this.prisma.media.findFirst({ where: { checksum: sha256(buffer), deletedAt: null }, select: { id: true } });
      if (same) {
        map.set(m.ref, same.id);
        reused++;
        continue;
      }
      const dto = await this.media.upload({ buffer, originalname: m.name, size: buffer.length }, actorId, m.alt ?? undefined);
      if (m.caption || m.focalX !== undefined || m.focalY !== undefined) await this.media.update(dto.id, { caption: m.caption ?? null, focalX: m.focalX, focalY: m.focalY });
      map.set(m.ref, dto.id);
      uploaded++;
    }
    // A reference without a file is kept only if that image exists here (same environment).
    const known = new Set((await this.prisma.media.findMany({ where: { id: { in: [...this.refs(bundle)].filter((r) => !map.has(r)) }, deletedAt: null }, select: { id: true } })).map((m) => m.id));
    const target = (id: string) => map.get(id) ?? (known.has(id) ? id : '');
    const strip = (data: Record<string, unknown>) => {
      const out = { ...data };
      if (out.mediaId === '') delete out.mediaId;
      if (Array.isArray(out.items)) out.items = (out.items as Record<string, unknown>[]).filter((it) => it.mediaId !== '');
      return out;
    };

    const input = pageUpsertSchema.safeParse({
      ...bundle.page,
      ogImageId: bundle.page.ogImageId ? target(bundle.page.ogImageId) || null : null,
      blocks: bundle.page.blocks.map((b) => ({ type: b.type, isVisible: b.isVisible, data: strip(remapBlockMedia(b.type, b.data as Record<string, unknown>, target)) })),
    });
    if (!input.success) {
      const issue = input.error.issues[0]!;
      const at = issue.path[0] === 'blocks' && typeof issue.path[1] === 'number' ? `${issue.path[1] + 1}. blok: ` : '';
      throw new AppException(ERROR_CODES.VALIDATION_FAILED, `Sayfa içe aktarılamadı — ${at}${issue.message}`, HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const page = {
      ...input.data,
      blocks: input.data.blocks.map((b) => ({ type: b.type, data: b.data as Record<string, unknown>, isVisible: b.isVisible })),
    };

    let detail;
    if (existing) {
      await this.pages.saveRestorePoint(existing.pageId, actorId, 'İçe aktarma öncesi çalışma kopyası');
      detail = await this.pages.update(existing.pageId, page);
    } else {
      detail = await this.pages.create(page, actorId);
    }
    await this.audit.record({
      actorUserId: actorId,
      action: 'content.page.import',
      entityType: 'page',
      entityId: detail!.id,
      after: { slug: page.slug, replacedDraft: Boolean(existing), uploaded, reused, source: bundle.source ?? null },
    });
    return { page: { id: detail!.id, title: detail!.title, slug: detail!.slug }, created: !existing, media: { uploaded, reused } };
  }

  private refs(bundle: { page: { ogImageId?: string | null; blocks: { type: string; data: unknown }[] } }) {
    const ids = new Set<string>();
    if (bundle.page.ogImageId) ids.add(bundle.page.ogImageId);
    for (const b of bundle.page.blocks) for (const id of blockMediaIds(b.type, b.data as Record<string, unknown>)) ids.add(id);
    return ids;
  }
}
