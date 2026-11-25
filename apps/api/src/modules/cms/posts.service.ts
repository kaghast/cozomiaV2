import { readingMinutes, richTextExcerpt, type PostUpsertInput, type PublishInput, type TaxonomyUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { AuditService, pageMeta } from '../system/index.js';
import { assertSlugAllowed, deriveStatus, postPath, rethrowSlugConflict } from './content.helpers.js';
import { MediaService } from './media.service.js';
import { RedirectsService } from './redirects.service.js';
import { RevalidateService } from './revalidate.service.js';

const LOCALE = 'tr';

export interface PostSnapshot {
  title: string;
  slug: string;
  excerpt: string;
  body: unknown;
  readingMinutes: number;
  coverMediaId: string | null;
  isFeatured: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  author: { name: string } | null;
  categories: { id: string; name: string; slug: string }[];
  tags: { id: string; name: string; slug: string }[];
}

type PostInput = PostUpsertInput & { body: unknown; categoryIds: string[]; tagIds: string[] };

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly redirects: RedirectsService,
    private readonly revalidate: RevalidateService,
    private readonly audit: AuditService,
  ) {}

  async list(q: { page: number; pageSize: number; q?: string; status?: string }) {
    const where = {
      locale: LOCALE,
      post: { deletedAt: null },
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' as const } }, { slug: { contains: q.q } }] } : {}),
      ...(q.status === 'PUBLISHED' ? { publishedRevisionId: { not: null } } : {}),
      ...(q.status === 'SCHEDULED' ? { publishedRevisionId: null, scheduledRevisionId: { not: null } } : {}),
      ...(q.status === 'DRAFT' ? { publishedRevisionId: null, scheduledRevisionId: null } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.postTranslation.count({ where }),
      this.prisma.postTranslation.findMany({
        where,
        include: { post: { include: { author: { include: { profile: true } } } } },
        orderBy: { updatedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      data: rows.map((t) => ({
        id: t.postId,
        title: t.title,
        slug: t.slug,
        path: postPath(t.publishedSlug ?? t.slug),
        status: deriveStatus(t),
        hasUnpublishedChanges: t.hasUnpublishedChanges,
        isFeatured: t.post.isFeatured,
        author: t.post.author?.profile ? `${t.post.author.profile.firstName} ${t.post.author.profile.lastName}` : null,
        publishedAt: t.publishedAt,
        scheduledAt: t.scheduledAt,
        updatedAt: t.updatedAt,
      })),
      meta: pageMeta(q, total),
    };
  }

  async get(postId: string) {
    const t = await this.translation(postId);
    const revisions = await this.prisma.contentRevision.findMany({
      where: { entityType: 'POST', translationId: t.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, kind: true, note: true, createdAt: true, createdBy: { select: { email: true } } },
    });
    return {
      id: t.postId,
      title: t.title,
      slug: t.slug,
      excerpt: t.excerpt,
      body: t.body,
      coverMediaId: t.post.coverMediaId,
      isFeatured: t.post.isFeatured,
      categoryIds: t.post.categories.map((c) => c.taxonomyId),
      tagIds: t.post.tags.map((c) => c.taxonomyId),
      seoTitle: t.seoTitle,
      seoDescription: t.seoDescription,
      noindex: t.noindex,
      status: deriveStatus(t),
      hasUnpublishedChanges: t.hasUnpublishedChanges,
      publishedSlug: t.publishedSlug,
      publishedAt: t.publishedAt,
      scheduledAt: t.scheduledAt,
      media: await this.media.resolveMany(t.post.coverMediaId ? [t.post.coverMediaId] : []),
      revisions: revisions.map((r) => ({
        id: r.id,
        kind: r.kind,
        note: r.note,
        createdAt: r.createdAt,
        createdBy: r.createdBy?.email ?? null,
        isLive: r.id === t.publishedRevisionId,
        isScheduled: r.id === t.scheduledRevisionId,
      })),
    };
  }

  async create(input: PostInput, actorId: string) {
    assertSlugAllowed(input.slug);
    await this.assertTaxonomies(input.categoryIds, 'CATEGORY');
    await this.assertTaxonomies(input.tagIds, 'TAG');
    try {
      const post = await this.prisma.post.create({
        data: {
          authorId: actorId,
          coverMediaId: input.coverMediaId || null,
          isFeatured: input.isFeatured ?? false,
          categories: { create: input.categoryIds.map((taxonomyId) => ({ taxonomyId })) },
          tags: { create: input.tagIds.map((taxonomyId) => ({ taxonomyId })) },
          translations: { create: { locale: LOCALE, ...this.fields(input) } },
        },
      });
      return this.get(post.id);
    } catch (err) {
      rethrowSlugConflict(err);
    }
  }

  async update(postId: string, input: PostInput) {
    assertSlugAllowed(input.slug);
    const t = await this.translation(postId);
    await this.assertTaxonomies(input.categoryIds, 'CATEGORY');
    await this.assertTaxonomies(input.tagIds, 'TAG');
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.post.update({ where: { id: postId }, data: { coverMediaId: input.coverMediaId || null, isFeatured: input.isFeatured ?? false } });
        await tx.postCategory.deleteMany({ where: { postId } });
        await tx.postTag.deleteMany({ where: { postId } });
        if (input.categoryIds.length) await tx.postCategory.createMany({ data: input.categoryIds.map((taxonomyId) => ({ postId, taxonomyId })) });
        if (input.tagIds.length) await tx.postTag.createMany({ data: input.tagIds.map((taxonomyId) => ({ postId, taxonomyId })) });
        await tx.postTranslation.update({ where: { id: t.id }, data: { ...this.fields(input), hasUnpublishedChanges: true } });
      });
    } catch (err) {
      rethrowSlugConflict(err);
    }
    return this.get(postId);
  }

  async publish(postId: string, input: PublishInput & { publishAt?: Date }, actorId: string) {
    const t = await this.translation(postId);
    const snapshot = await this.snapshotOf(t);
    const schedule = input.publishAt && input.publishAt.getTime() > Date.now() + 30_000;
    await this.prisma.$transaction(async (tx) => {
      const revision = await tx.contentRevision.create({
        data: { entityType: 'POST', translationId: t.id, locale: t.locale, kind: schedule ? 'SCHEDULE' : 'PUBLISH', snapshot: snapshot as never, note: input.note, createdById: actorId },
      });
      if (schedule) {
        await tx.postTranslation.update({
          where: { id: t.id },
          data: { scheduledRevisionId: revision.id, scheduledAt: input.publishAt!, hasUnpublishedChanges: false, status: t.publishedRevisionId ? 'PUBLISHED' : 'SCHEDULED' },
        });
      } else {
        await this.makeLive(tx, t.id, revision.id, snapshot.slug);
      }
      await this.audit.record(
        { actorUserId: actorId, action: schedule ? 'content.post.schedule' : 'content.post.publish', entityType: 'post', entityId: postId, after: { slug: snapshot.slug, publishAt: input.publishAt ?? null } },
        tx,
      );
    });
    if (!schedule) await this.revalidate.trigger(`post ${postId} published`);
    return this.get(postId);
  }

  async cancelSchedule(postId: string, actorId: string) {
    const t = await this.translation(postId);
    await this.prisma.postTranslation.update({
      where: { id: t.id },
      data: { scheduledRevisionId: null, scheduledAt: null, hasUnpublishedChanges: true, status: t.publishedRevisionId ? 'PUBLISHED' : 'DRAFT' },
    });
    await this.audit.record({ actorUserId: actorId, action: 'content.post.unschedule', entityType: 'post', entityId: postId });
    return this.get(postId);
  }

  async unpublish(postId: string, actorId: string) {
    const t = await this.translation(postId);
    await this.prisma.$transaction(async (tx) => {
      await tx.postTranslation.update({
        where: { id: t.id },
        data: { publishedRevisionId: null, publishedSlug: null, scheduledRevisionId: null, scheduledAt: null, status: 'DRAFT', hasUnpublishedChanges: true },
      });
      await this.audit.record({ actorUserId: actorId, action: 'content.post.unpublish', entityType: 'post', entityId: postId }, tx);
    });
    await this.revalidate.trigger(`post ${postId} unpublished`);
    return this.get(postId);
  }

  async remove(postId: string, actorId: string) {
    const t = await this.translation(postId);
    if (t.publishedRevisionId || t.scheduledRevisionId) throw AppException.conflict('Yayındaki veya zamanlanmış bir yazı silinemez. Önce yayından kaldırın.');
    await this.prisma.$transaction(async (tx) => {
      await tx.postTranslation.update({ where: { id: t.id }, data: { slug: `${t.slug}-silindi-${Date.now()}`.slice(0, 160), status: 'ARCHIVED' } });
      await tx.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
      await this.audit.record({ actorUserId: actorId, action: 'content.post.delete', entityType: 'post', entityId: postId, before: { title: t.title } }, tx);
    });
  }

  async restore(postId: string, revisionId: string, actorId: string) {
    const t = await this.translation(postId);
    const revision = await this.prisma.contentRevision.findFirst({ where: { id: revisionId, translationId: t.id, entityType: 'POST' } });
    if (!revision) throw AppException.notFound('Sürüm bulunamadı.');
    const snap = revision.snapshot as unknown as PostSnapshot;
    const current = await this.snapshotOf(t);
    const existing = await this.prisma.taxonomy.findMany({ where: { id: { in: [...snap.categories, ...snap.tags].map((x) => x.id) } }, select: { id: true } });
    const alive = new Set(existing.map((e) => e.id));
    await this.prisma.$transaction(async (tx) => {
      await tx.contentRevision.create({
        data: { entityType: 'POST', translationId: t.id, locale: t.locale, kind: 'RESTORE_POINT', snapshot: current as never, note: 'Geri yükleme öncesi çalışma kopyası', createdById: actorId },
      });
      await tx.post.update({ where: { id: postId }, data: { coverMediaId: snap.coverMediaId, isFeatured: snap.isFeatured } });
      await tx.postCategory.deleteMany({ where: { postId } });
      await tx.postTag.deleteMany({ where: { postId } });
      await tx.postCategory.createMany({ data: snap.categories.filter((c) => alive.has(c.id)).map((c) => ({ postId, taxonomyId: c.id })) });
      await tx.postTag.createMany({ data: snap.tags.filter((c) => alive.has(c.id)).map((c) => ({ postId, taxonomyId: c.id })) });
      await tx.postTranslation.update({
        where: { id: t.id },
        data: {
          title: snap.title,
          slug: snap.slug,
          excerpt: snap.excerpt,
          body: snap.body as never,
          readingMinutes: snap.readingMinutes,
          seoTitle: snap.seoTitle,
          seoDescription: snap.seoDescription,
          noindex: snap.noindex,
          hasUnpublishedChanges: true,
        },
      });
    });
    return this.get(postId);
  }

  async preview(postId: string) {
    const t = await this.translation(postId);
    const snap = await this.snapshotOf(t);
    return { ...snap, path: postPath(snap.slug), publishedAt: t.publishedAt ?? new Date(), media: await this.media.resolveMany(snap.coverMediaId ? [snap.coverMediaId] : []) };
  }

  async promoteDue(): Promise<number> {
    const due = await this.prisma.postTranslation.findMany({ where: { scheduledAt: { lte: new Date() }, scheduledRevisionId: { not: null }, post: { deletedAt: null } } });
    for (const t of due) {
      const rev = await this.prisma.contentRevision.findUnique({ where: { id: t.scheduledRevisionId! } });
      if (!rev) continue;
      try {
        await this.prisma.$transaction((tx) => this.makeLive(tx, t.id, rev.id, (rev.snapshot as unknown as PostSnapshot).slug, t.scheduledAt ?? undefined));
      } catch {
        continue;
      }
    }
    if (due.length) await this.revalidate.trigger('scheduled posts published');
    return due.length;
  }

  /* ───────────── public reads ───────────── */

  async publicList(q: { page: number; pageSize: number; category?: string; tag?: string }) {
    await this.promoteDue();
    const filters: Prisma.Sql[] = [Prisma.sql`t.locale = ${LOCALE}`, Prisma.sql`t.published_revision_id IS NOT NULL`, Prisma.sql`p.deleted_at IS NULL`];
    if (q.category) filters.push(Prisma.sql`r.snapshot->'categories' @> ${JSON.stringify([{ slug: q.category }])}::jsonb`);
    if (q.tag) filters.push(Prisma.sql`r.snapshot->'tags' @> ${JSON.stringify([{ slug: q.tag }])}::jsonb`);
    const where = Prisma.join(filters, ' AND ');
    const from = Prisma.sql`FROM post_translations t JOIN posts p ON p.id = t.post_id JOIN content_revisions r ON r.id = t.published_revision_id`;
    const counted = await this.prisma.$queryRaw<{ count: bigint }[]>`SELECT count(*)::bigint AS count ${from} WHERE ${where}`;
    const count = counted[0]?.count ?? 0n;
    const rows = await this.prisma.$queryRaw<{ snapshot: PostSnapshot; published_at: Date }[]>`
      SELECT r.snapshot, t.published_at ${from} WHERE ${where}
      ORDER BY t.published_at DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
    const media = await this.media.resolveMany(rows.map((r) => r.snapshot.coverMediaId).filter(Boolean) as string[]);
    return {
      data: rows.map(({ snapshot: s, published_at }) => ({
        title: s.title,
        slug: s.slug,
        path: postPath(s.slug),
        excerpt: s.excerpt,
        readingMinutes: s.readingMinutes,
        isFeatured: s.isFeatured,
        author: s.author,
        categories: s.categories,
        cover: s.coverMediaId ? media[s.coverMediaId] ?? null : null,
        publishedAt: published_at,
      })),
      meta: pageMeta(q, Number(count)),
    };
  }

  async publicBySlug(slug: string) {
    await this.promoteDue();
    const t = await this.prisma.postTranslation.findFirst({ where: { locale: LOCALE, publishedSlug: slug, post: { deletedAt: null } } });
    if (!t?.publishedRevisionId) return null;
    const rev = await this.prisma.contentRevision.findUnique({ where: { id: t.publishedRevisionId } });
    if (!rev) return null;
    const snap = rev.snapshot as unknown as PostSnapshot;
    return { ...snap, path: postPath(snap.slug), publishedAt: t.publishedAt, updatedAt: rev.createdAt, media: await this.media.resolveMany(snap.coverMediaId ? [snap.coverMediaId] : []) };
  }

  async publishedIndex() {
    const rows = await this.prisma.postTranslation.findMany({
      where: { locale: LOCALE, publishedRevisionId: { not: null }, post: { deletedAt: null } },
      select: { publishedSlug: true, noindex: true, updatedAt: true, publishedAt: true },
    });
    return rows.map((r) => ({ path: postPath(r.publishedSlug!), noindex: r.noindex, updatedAt: r.publishedAt ?? r.updatedAt }));
  }

  /* ───────────── taxonomies ───────────── */

  async taxonomies(kind?: 'CATEGORY' | 'TAG') {
    const rows = await this.prisma.taxonomyTranslation.findMany({
      where: { locale: LOCALE, ...(kind ? { kind } : {}) },
      orderBy: { name: 'asc' },
      include: { taxonomy: { include: { _count: { select: { postCategories: true, postTags: true } } } } },
    });
    return rows.map((r) => ({
      id: r.taxonomyId,
      kind: r.kind,
      name: r.name,
      slug: r.slug,
      description: r.description,
      postCount: r.kind === 'CATEGORY' ? r.taxonomy._count.postCategories : r.taxonomy._count.postTags,
    }));
  }

  async createTaxonomy(input: TaxonomyUpsertInput) {
    try {
      const tax = await this.prisma.taxonomy.create({
        data: { kind: input.kind, translations: { create: { kind: input.kind, locale: LOCALE, name: input.name, slug: input.slug, description: input.description || null } } },
      });
      return (await this.taxonomies(input.kind)).find((t) => t.id === tax.id)!;
    } catch (err) {
      rethrowSlugConflict(err);
    }
  }

  async updateTaxonomy(id: string, input: TaxonomyUpsertInput) {
    const row = await this.prisma.taxonomyTranslation.findFirst({ where: { taxonomyId: id, locale: LOCALE } });
    if (!row) throw AppException.notFound('Kayıt bulunamadı.');
    try {
      await this.prisma.taxonomyTranslation.update({ where: { id: row.id }, data: { name: input.name, slug: input.slug, description: input.description || null } });
    } catch (err) {
      rethrowSlugConflict(err);
    }
    return (await this.taxonomies(row.kind)).find((t) => t.id === id)!;
  }

  async removeTaxonomy(id: string) {
    const deleted = await this.prisma.taxonomy.deleteMany({ where: { id } });
    if (!deleted.count) throw AppException.notFound('Kayıt bulunamadı.');
  }

  /* ───────────── internals ───────────── */

  private async makeLive(tx: Tx, translationId: string, revisionId: string, slug: string, firstPublishedAt?: Date) {
    const current = await tx.postTranslation.findUniqueOrThrow({ where: { id: translationId } });
    try {
      await tx.postTranslation.update({
        where: { id: translationId },
        data: {
          publishedRevisionId: revisionId,
          publishedSlug: slug,
          publishedAt: current.publishedAt ?? firstPublishedAt ?? new Date(),
          status: 'PUBLISHED',
          hasUnpublishedChanges: current.scheduledRevisionId === revisionId ? current.hasUnpublishedChanges : false,
          scheduledRevisionId: null,
          scheduledAt: null,
        },
      });
    } catch (err) {
      rethrowSlugConflict(err, 'publishedSlug');
    }
    if (current.publishedSlug && current.publishedSlug !== slug) {
      await this.redirects.createAutomatic(tx, postPath(current.publishedSlug), postPath(slug));
    }
    await this.redirects.dropSource(tx, postPath(slug));
  }

  private async snapshotOf(t: Awaited<ReturnType<PostsService['translation']>>): Promise<PostSnapshot> {
    const ids = [...t.post.categories.map((c) => c.taxonomyId), ...t.post.tags.map((c) => c.taxonomyId)];
    const names = await this.prisma.taxonomyTranslation.findMany({ where: { taxonomyId: { in: ids }, locale: LOCALE } });
    const byId = new Map(names.map((n) => [n.taxonomyId, { id: n.taxonomyId, name: n.name, slug: n.slug }]));
    const profile = t.post.author?.profile;
    return {
      title: t.title,
      slug: t.slug,
      excerpt: t.excerpt ?? richTextExcerpt(t.body as never),
      body: t.body,
      readingMinutes: t.readingMinutes,
      coverMediaId: t.post.coverMediaId,
      isFeatured: t.post.isFeatured,
      seoTitle: t.seoTitle,
      seoDescription: t.seoDescription,
      noindex: t.noindex,
      author: profile ? { name: `${profile.firstName} ${profile.lastName}` } : null,
      categories: t.post.categories.map((c) => byId.get(c.taxonomyId)).filter(Boolean) as PostSnapshot['categories'],
      tags: t.post.tags.map((c) => byId.get(c.taxonomyId)).filter(Boolean) as PostSnapshot['tags'],
    };
  }

  private fields(input: PostInput) {
    return {
      title: input.title,
      slug: input.slug,
      excerpt: input.excerpt || null,
      body: input.body as never,
      readingMinutes: readingMinutes(input.body as never),
      seoTitle: input.seoTitle || null,
      seoDescription: input.seoDescription || null,
      noindex: input.noindex ?? false,
    };
  }

  private async assertTaxonomies(ids: string[], kind: 'CATEGORY' | 'TAG') {
    if (!ids.length) return;
    const found = await this.prisma.taxonomy.count({ where: { id: { in: ids }, kind } });
    if (found !== new Set(ids).size) throw AppException.badRequest('VALIDATION_FAILED', kind === 'CATEGORY' ? 'Geçersiz kategori.' : 'Geçersiz etiket.');
  }

  private async translation(postId: string) {
    const t = await this.prisma.postTranslation.findFirst({
      where: { postId, locale: LOCALE, post: { deletedAt: null } },
      include: { post: { include: { categories: true, tags: true, author: { include: { profile: true } } } } },
    });
    if (!t) throw AppException.notFound('Yazı bulunamadı.');
    return t;
  }
}
