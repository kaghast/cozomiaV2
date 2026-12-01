import { ERROR_CODES } from '@cozomia/shared';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import sharp, { type Metadata as SharpMetadata } from 'sharp';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { AuditService, pageMeta } from '../system/index.js';

const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif']);
const VARIANTS = [
  { name: 'sm', width: 640 },
  { name: 'md', width: 1280 },
  { name: 'lg', width: 1920 },
] as const;
/** Guards against decompression bombs (≈ 8K × 6K). */
const MAX_PIXELS = 50_000_000;

export interface MediaDto {
  id: string;
  kind: 'IMAGE' | 'DOCUMENT';
  url: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  caption: string | null;
  focalX: number;
  focalY: number;
  folderId: string | null;
  originalName: string;
  createdAt: Date;
  variants: Record<string, { url: string; width: number; height: number }>;
}

type MediaRow = {
  id: string;
  kind: 'IMAGE' | 'DOCUMENT';
  storageKey: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  caption: string | null;
  focalX: number;
  focalY: number;
  folderId: string | null;
  originalName: string;
  createdAt: Date;
  variants: { variant: string; storageKey: string; width: number; height: number }[];
};

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get maxBytes() {
    return this.config.MEDIA_MAX_MB * 1024 * 1024;
  }

  /**
   * Validates by content (never by extension or client MIME), re-encodes images so
   * EXIF/GPS and other metadata are stripped, and stores WebP renditions.
   */
  async upload(file: { buffer: Buffer; originalname: string; size: number } | undefined, actorId: string, alt?: string, folderId?: string | null): Promise<MediaDto> {
    if (folderId && !(await this.prisma.mediaFolder.count({ where: { id: folderId } }))) throw AppException.notFound('Klasör bulunamadı.');
    if (!file?.buffer?.length) throw AppException.badRequest(ERROR_CODES.VALIDATION_FAILED, 'Dosya seçilmedi.');
    if (file.size > this.maxBytes) throw new AppException(ERROR_CODES.VALIDATION_FAILED, `Dosya en fazla ${this.config.MEDIA_MAX_MB} MB olabilir.`, HttpStatus.PAYLOAD_TOO_LARGE);

    const id = crypto.randomUUID();
    const now = new Date();
    const prefix = `public/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}`;
    const originalName = file.originalname.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 255) || 'dosya';
    const written: string[] = [];

    try {
      if (file.buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
        const key = `${prefix}/document.pdf`;
        await this.storage.put(key, file.buffer, 'application/pdf');
        written.push(key);
        const row = await this.prisma.media.create({
          data: {
            id,
            kind: 'DOCUMENT',
            storageKey: key,
            originalName,
            mime: 'application/pdf',
            size: file.size,
            checksum: sha256(file.buffer),
            alt: alt ?? null,
            uploadedById: actorId,
            folderId: folderId ?? null,
          },
          include: { variants: true },
        });
        return this.toDto(row);
      }

      const image = sharp(file.buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
      let meta: SharpMetadata;
      try {
        meta = await image.metadata();
      } catch {
        throw unsupported();
      }
      if (!meta.format || !IMAGE_FORMATS.has(meta.format)) throw unsupported();

      // rotate() bakes EXIF orientation in; sharp drops all metadata unless asked to keep it.
      const normalized = image.rotate();
      const format = meta.format === 'jpeg' ? 'jpeg' : meta.format === 'png' ? 'png' : 'webp';
      const original = await normalized
        .clone()
        .toFormat(format, format === 'jpeg' ? { quality: 88, mozjpeg: true } : format === 'webp' ? { quality: 88 } : {})
        .toBuffer({ resolveWithObject: true });
      const originalKey = `${prefix}/original.${format === 'jpeg' ? 'jpg' : format}`;
      const mime = `image/${format}`;
      await this.storage.put(originalKey, original.data, mime);
      written.push(originalKey);

      const variants: { variant: string; storageKey: string; width: number; height: number; size: number }[] = [];
      for (const v of VARIANTS) {
        if (v.name !== 'sm' && original.info.width <= v.width / 1.5) continue; // skip pointless upscales
        const out = await normalized.clone().resize({ width: v.width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
        const key = `${prefix}/${v.name}.webp`;
        await this.storage.put(key, out.data, 'image/webp');
        written.push(key);
        variants.push({ variant: v.name, storageKey: key, width: out.info.width, height: out.info.height, size: out.info.size });
      }

      const row = await this.prisma.media.create({
        data: {
          id,
          kind: 'IMAGE',
          storageKey: originalKey,
          originalName,
          mime,
          size: original.info.size,
          width: original.info.width,
          height: original.info.height,
          checksum: sha256(file.buffer),
          alt: alt ?? null,
          uploadedById: actorId,
            folderId: folderId ?? null,
          variants: { create: variants },
        },
        include: { variants: true },
      });
      return this.toDto(row);
    } catch (err) {
      await Promise.allSettled(written.map((k) => this.storage.delete(k)));
      throw err;
    }
  }

  async list(q: { page: number; pageSize: number; q?: string; kind?: 'IMAGE' | 'DOCUMENT'; folder?: string }) {
    const where = {
      deletedAt: null,
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.folder ? { folderId: q.folder === 'none' ? null : q.folder } : {}),
      ...(q.q
        ? { OR: [{ originalName: { contains: q.q, mode: 'insensitive' as const } }, { alt: { contains: q.q, mode: 'insensitive' as const } }] }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.media.count({ where }),
      this.prisma.media.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { variants: true } }),
    ]);
    return { data: rows.map((r) => this.toDto(r)), meta: pageMeta(q, total) };
  }

  async get(id: string): Promise<MediaDto> {
    const row = await this.prisma.media.findFirst({ where: { id, deletedAt: null }, include: { variants: true } });
    if (!row) throw AppException.notFound('Medya bulunamadı.');
    return this.toDto(row);
  }

  async update(id: string, data: { alt?: string | null; caption?: string | null; focalX?: number; focalY?: number; folderId?: string | null }): Promise<MediaDto> {
    await this.get(id);
    if (data.folderId && !(await this.prisma.mediaFolder.count({ where: { id: data.folderId } }))) throw AppException.notFound('Klasör bulunamadı.');
    const row = await this.prisma.media.update({ where: { id }, data, include: { variants: true } });
    return this.toDto(row);
  }

  /* ───────────── folders ───────────── */

  async folders() {
    const rows = await this.prisma.mediaFolder.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { media: { where: { deletedAt: null } } } } } });
    return rows.map((f) => ({ id: f.id, name: f.name, count: f._count.media }));
  }

  async createFolder(name: string, actorId: string) {
    const f = await this.prisma.mediaFolder.create({ data: { name } });
    await this.audit.record({ actorUserId: actorId, action: 'media.folder.create', entityType: 'media_folder', entityId: f.id, after: { name } });
    return f;
  }

  async renameFolder(id: string, name: string, actorId: string) {
    if (!(await this.prisma.mediaFolder.count({ where: { id } }))) throw AppException.notFound('Klasör bulunamadı.');
    const f = await this.prisma.mediaFolder.update({ where: { id }, data: { name } });
    await this.audit.record({ actorUserId: actorId, action: 'media.folder.rename', entityType: 'media_folder', entityId: id, after: { name } });
    return f;
  }

  /** Files are kept; they just leave the folder. */
  async deleteFolder(id: string, actorId: string) {
    if (!(await this.prisma.mediaFolder.count({ where: { id } }))) throw AppException.notFound('Klasör bulunamadı.');
    await this.prisma.$transaction([this.prisma.media.updateMany({ where: { folderId: id }, data: { folderId: null } }), this.prisma.mediaFolder.delete({ where: { id } })]);
    await this.audit.record({ actorUserId: actorId, action: 'media.folder.delete', entityType: 'media_folder', entityId: id });
  }

  /** Refuses to delete media still used by a draft, live or scheduled page/post or by settings. */
  async remove(id: string, actorId: string): Promise<void> {
    const media = await this.get(id);
    const usage = await this.usage(id);
    if (usage.length) {
      throw AppException.conflict(`Bu dosya kullanımda: ${usage.slice(0, 5).join(', ')}. Önce bu içeriklerden kaldırın.`);
    }
    await this.prisma.media.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.record({ actorUserId: actorId, action: 'media.delete', entityType: 'media', entityId: id, before: { originalName: media.originalName } });
  }

  /** Human-readable list of places referencing the media id. */
  async usage(id: string): Promise<string[]> {
    const needle = `%${id}%`;
    const rows = await this.prisma.$queryRaw<{ label: string }[]>`
      SELECT 'Sayfa: ' || pt.title AS label FROM page_translations pt
        WHERE pt.og_image_id = ${id}::uuid
           OR EXISTS (SELECT 1 FROM page_blocks b WHERE b.translation_id = pt.id AND b.data::text LIKE ${needle})
           OR EXISTS (SELECT 1 FROM content_revisions r WHERE r.id IN (pt.published_revision_id, pt.scheduled_revision_id) AND r.snapshot::text LIKE ${needle})
      UNION ALL
      SELECT 'Yazı: ' || t.title FROM posts p JOIN post_translations t ON t.post_id = p.id
        WHERE p.deleted_at IS NULL AND (p.cover_media_id = ${id}::uuid
           OR EXISTS (SELECT 1 FROM content_revisions r WHERE r.id IN (t.published_revision_id, t.scheduled_revision_id) AND r.snapshot::text LIKE ${needle}))
      UNION ALL
      SELECT 'Koleksiyon: ' || c.title FROM collection_items c WHERE c.deleted_at IS NULL AND (c.cover_media_id = ${id}::uuid OR c.data::text LIKE ${needle})
      UNION ALL
      SELECT 'Program: ' || pr.title FROM programs pr WHERE pr.deleted_at IS NULL AND pr.cover_media_id = ${id}::uuid
      UNION ALL
      SELECT 'Site ayarları' FROM settings WHERE key = 'site' AND value::text LIKE ${needle}`;
    return [...new Set(rows.map((r) => r.label))];
  }

  /** Resolves ids to public DTOs (skips deleted/unknown ids). */
  async resolveMany(ids: Iterable<string>): Promise<Record<string, MediaDto>> {
    const unique = [...new Set([...ids].filter((v) => /^[0-9a-f-]{36}$/i.test(v)))];
    if (!unique.length) return {};
    const rows = await this.prisma.media.findMany({ where: { id: { in: unique }, deletedAt: null }, include: { variants: true } });
    return Object.fromEntries(rows.map((r) => [r.id, this.toDto(r)]));
  }

  toDto(r: MediaRow): MediaDto {
    return {
      id: r.id,
      kind: r.kind,
      url: this.storage.publicUrl(r.storageKey),
      mime: r.mime,
      size: r.size,
      width: r.width,
      height: r.height,
      alt: r.alt,
      caption: r.caption,
      focalX: r.focalX,
      focalY: r.focalY,
      folderId: r.folderId,
      originalName: r.originalName,
      createdAt: r.createdAt,
      variants: Object.fromEntries(
        r.variants.map((v) => [v.variant, { url: this.storage.publicUrl(v.storageKey), width: v.width, height: v.height }]),
      ),
    };
  }
}

function sha256(buf: Buffer) {
  return createHash('sha256').update(buf).digest('hex');
}

function unsupported() {
  return new AppException(
    ERROR_CODES.VALIDATION_FAILED,
    'Desteklenmeyen dosya türü. JPEG, PNG, WebP, AVIF görsel veya PDF yükleyebilirsiniz.',
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  );
}
