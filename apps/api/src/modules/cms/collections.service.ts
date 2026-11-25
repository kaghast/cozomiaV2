import { type CollectionItemInput, type CollectionKind, collectionMediaIds, COLLECTION_DESCRIPTORS } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { type CollectionItem, Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AuditService } from '../system/index.js';
import { type MediaDto, MediaService } from './media.service.js';
import { RevalidateService } from './revalidate.service.js';

/** Reusable CMS collections (ADR-030): FAQ, testimonials, events, projects, services. */
@Injectable()
export class CollectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly audit: AuditService,
    private readonly revalidate: RevalidateService,
  ) {}

  /* ───────────── admin ───────────── */

  async list(kind: CollectionKind, q: { q?: string; status?: string }) {
    const rows = await this.prisma.collectionItem.findMany({
      where: { kind, deletedAt: null, ...(q.status ? { status: q.status as 'DRAFT' } : {}), ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}) },
      orderBy: kind === 'EVENT' ? [{ startsAt: 'desc' }] : [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      take: 500,
    });
    const media = await this.mediaFor(rows);
    return rows.map((r) => this.view(r, media));
  }

  async get(id: string) {
    const r = await this.prisma.collectionItem.findFirst({ where: { id, deletedAt: null } });
    if (!r) throw AppException.notFound('Kayıt bulunamadı.');
    return this.view(r, await this.mediaFor([r]));
  }

  async create(input: CollectionItemInput, actorId: string) {
    await this.assertSlug(input);
    const last = await this.prisma.collectionItem.aggregate({ where: { kind: input.kind, deletedAt: null }, _max: { sortOrder: true } });
    const r = await this.prisma.collectionItem.create({ data: { ...this.columns(input), sortOrder: (last._max.sortOrder ?? 0) + 10 } });
    await this.audit.record({ actorUserId: actorId, action: 'content.collection.create', entityType: 'collection_item', entityId: r.id, after: input });
    await this.revalidate.trigger(`collection ${input.kind}`);
    return this.get(r.id);
  }

  async update(id: string, input: CollectionItemInput, actorId: string) {
    const before = await this.get(id);
    if (before.kind !== input.kind) throw AppException.badRequest('VALIDATION_FAILED', 'Kayıt türü değiştirilemez.');
    await this.assertSlug(input, id);
    await this.prisma.collectionItem.update({ where: { id }, data: { ...this.columns(input), ...(input.status === 'PUBLISHED' && before.status !== 'PUBLISHED' ? { publishedAt: new Date() } : {}) } });
    await this.audit.record({ actorUserId: actorId, action: 'content.collection.update', entityType: 'collection_item', entityId: id, before, after: input });
    await this.revalidate.trigger(`collection ${input.kind}`);
    return this.get(id);
  }

  async remove(id: string, actorId: string) {
    const before = await this.get(id);
    // Free the slug for reuse; the row stays for audit.
    await this.prisma.collectionItem.update({ where: { id }, data: { deletedAt: new Date(), slug: before.slug ? `${before.slug}-silindi-${Date.now()}` : null } });
    await this.audit.record({ actorUserId: actorId, action: 'content.collection.delete', entityType: 'collection_item', entityId: id, before });
    await this.revalidate.trigger(`collection ${before.kind}`);
  }

  /** New manual order (drag-and-drop in the admin). Ids not of this kind are ignored. */
  async reorder(kind: CollectionKind, ids: string[], actorId: string) {
    await this.prisma.$transaction(ids.map((id, i) => this.prisma.collectionItem.updateMany({ where: { id, kind }, data: { sortOrder: (i + 1) * 10 } })));
    await this.audit.record({ actorUserId: actorId, action: 'content.collection.reorder', entityType: 'collection_item', after: { kind, ids } });
    await this.revalidate.trigger(`collection ${kind}`);
  }

  /* ───────────── public ───────────── */

  /** Published entries; events: upcoming only (soonest first). */
  async publicList(kind: CollectionKind, q: { group?: string; limit?: number }) {
    const now = new Date();
    const rows = await this.prisma.collectionItem.findMany({
      where: {
        kind,
        status: 'PUBLISHED',
        deletedAt: null,
        ...(q.group ? { group: { equals: q.group, mode: 'insensitive' } } : {}),
        ...(kind === 'EVENT' ? { startsAt: { gte: new Date(now.getTime() - 6 * 3600_000) } } : {}),
      },
      orderBy: kind === 'EVENT' ? [{ startsAt: 'asc' }] : [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      take: q.limit ?? 200,
    });
    const media = await this.mediaFor(rows);
    return rows.map((r) => this.publicView(r, media));
  }

  async publicBySlug(kind: CollectionKind, slug: string) {
    if (!COLLECTION_DESCRIPTORS[kind].hasPage) return null;
    const r = await this.prisma.collectionItem.findFirst({ where: { kind, slug, status: 'PUBLISHED', deletedAt: null } });
    if (!r) return null;
    return this.publicView(r, await this.mediaFor([r]));
  }

  /** Sitemap entries for kinds with their own pages (past events included: they stay indexable). */
  async publishedIndex() {
    const rows = await this.prisma.collectionItem.findMany({ where: { status: 'PUBLISHED', deletedAt: null, kind: { in: ['EVENT', 'PROJECT'] }, slug: { not: null } }, select: { kind: true, slug: true, updatedAt: true } });
    return rows.map((r) => ({ path: `${COLLECTION_DESCRIPTORS[r.kind].publicPath}/${r.slug}`, updatedAt: r.updatedAt, noindex: false }));
  }

  /* ───────────── helpers ───────────── */

  private columns(input: CollectionItemInput) {
    const startsAt = input.kind === 'EVENT' ? new Date(String(input.data.startsAt)) : null;
    return {
      kind: input.kind,
      status: input.status,
      title: input.title,
      slug: input.slug,
      summary: input.summary ?? null,
      group: input.group ?? null,
      coverMediaId: COLLECTION_DESCRIPTORS[input.kind].hasCover ? (input.coverMediaId ?? null) : null,
      startsAt,
      data: input.data as Prisma.InputJsonValue,
      ...(input.status === 'PUBLISHED' ? {} : { publishedAt: null }),
    };
  }

  private async assertSlug(input: CollectionItemInput, id?: string) {
    if (!input.slug) return;
    const clash = await this.prisma.collectionItem.findFirst({ where: { kind: input.kind, slug: input.slug, ...(id ? { id: { not: id } } : {}) } });
    if (clash) throw AppException.conflict('Bu kısa ad bu koleksiyonda kullanılıyor.');
  }

  private async mediaFor(rows: CollectionItem[]) {
    return this.media.resolveMany(rows.flatMap((r) => [...(r.coverMediaId ? [r.coverMediaId] : []), ...collectionMediaIds(r.kind, r.data as Record<string, unknown>)]));
  }

  private view(r: CollectionItem, media: Record<string, MediaDto>) {
    const ids = [...(r.coverMediaId ? [r.coverMediaId] : []), ...collectionMediaIds(r.kind, r.data as Record<string, unknown>)];
    return { ...r, cover: r.coverMediaId ? (media[r.coverMediaId] ?? null) : null, media: Object.fromEntries(ids.flatMap((id) => (media[id] ? [[id, media[id]]] : []))) };
  }

  private publicView(r: CollectionItem, media: Record<string, MediaDto>) {
    const own = Object.fromEntries(collectionMediaIds(r.kind, r.data as Record<string, unknown>).flatMap((id) => (media[id] ? [[id, media[id]]] : [])));
    const data = { ...(r.data as Record<string, unknown>) };
    if (r.kind === 'TESTIMONIAL') delete data.consentConfirmed;
    return {
      id: r.id,
      kind: r.kind,
      title: r.title,
      slug: r.slug,
      path: r.slug && COLLECTION_DESCRIPTORS[r.kind].hasPage ? `${COLLECTION_DESCRIPTORS[r.kind].publicPath}/${r.slug}` : null,
      summary: r.summary,
      group: r.group,
      startsAt: r.startsAt,
      cover: r.coverMediaId ? (media[r.coverMediaId] ?? null) : null,
      data,
      media: own,
      updatedAt: r.updatedAt,
    };
  }
}
