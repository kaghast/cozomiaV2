import { blockMediaIds, BLOCK_SCHEMAS, type BlockType, type PageUpsertInput, type PublishInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { AuditService, pageMeta } from '../system/index.js';
import { assertSlugAllowed, deriveStatus, pagePath, rethrowSlugConflict } from './content.helpers.js';
import { MediaService } from './media.service.js';
import { RedirectsService } from './redirects.service.js';
import { RevalidateService } from './revalidate.service.js';

const LOCALE = 'tr';

export interface PageSnapshot {
  title: string;
  slug: string;
  template: 'DEFAULT' | 'LANDING' | 'LEGAL';
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageId: string | null;
  noindex: boolean;
  blocks: { type: string; data: Record<string, unknown>; isVisible: boolean }[];
}

type PageInput = Omit<PageUpsertInput, 'blocks'> & {
  blocks: { type: string; data: Record<string, unknown>; isVisible: boolean }[];
};

const translationInclude = { blocks: { orderBy: { position: 'asc' as const } }, page: true };

@Injectable()
export class PagesService {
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
      page: { deletedAt: null },
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' as const } }, { slug: { contains: q.q } }] } : {}),
      ...(q.status === 'PUBLISHED' ? { publishedRevisionId: { not: null } } : {}),
      ...(q.status === 'SCHEDULED' ? { publishedRevisionId: null, scheduledRevisionId: { not: null } } : {}),
      ...(q.status === 'DRAFT' ? { publishedRevisionId: null, scheduledRevisionId: null, status: { not: 'ARCHIVED' as const } } : {}),
      ...(q.status === 'ARCHIVED' ? { status: 'ARCHIVED' as const } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.pageTranslation.count({ where }),
      this.prisma.pageTranslation.findMany({
        where,
        include: { page: true },
        orderBy: [{ page: { isHome: 'desc' } }, { updatedAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      data: rows.map((t) => ({
        id: t.pageId,
        title: t.title,
        slug: t.slug,
        path: pagePath(t.publishedSlug ?? t.slug, t.page.isHome),
        isHome: t.page.isHome,
        template: t.page.template,
        status: deriveStatus(t),
        hasUnpublishedChanges: t.hasUnpublishedChanges,
        publishedAt: t.publishedAt,
        scheduledAt: t.scheduledAt,
        updatedAt: t.updatedAt,
      })),
      meta: pageMeta(q, total),
    };
  }

  async get(pageId: string) {
    const t = await this.translation(pageId);
    const revisions = await this.prisma.contentRevision.findMany({
      where: { entityType: 'PAGE', translationId: t.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, kind: true, note: true, createdAt: true, createdBy: { select: { email: true } } },
    });
    const mediaIds = [t.ogImageId, ...t.blocks.flatMap((b) => blockMediaIds(b.type, b.data as Record<string, unknown>))].filter(Boolean) as string[];
    return {
      id: t.pageId,
      title: t.title,
      slug: t.slug,
      template: t.page.template,
      isHome: t.page.isHome,
      seoTitle: t.seoTitle,
      seoDescription: t.seoDescription,
      ogImageId: t.ogImageId,
      noindex: t.noindex,
      status: deriveStatus(t),
      hasUnpublishedChanges: t.hasUnpublishedChanges,
      publishedSlug: t.publishedSlug,
      publishedAt: t.publishedAt,
      scheduledAt: t.scheduledAt,
      publishedRevisionId: t.publishedRevisionId,
      blocks: t.blocks.map((b) => ({ id: b.id, type: b.type, data: b.data, isVisible: b.isVisible })),
      media: await this.media.resolveMany(mediaIds),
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

  async create(input: PageInput, actorId: string) {
    assertSlugAllowed(input.slug);
    try {
      const page = await this.prisma.page.create({
        data: {
          template: input.template ?? 'DEFAULT',
          authorId: actorId,
          translations: {
            create: {
              locale: LOCALE,
              ...this.fields(input),
              blocks: { create: input.blocks.map((b, i) => ({ type: b.type, data: b.data as never, isVisible: b.isVisible, position: i })) },
            },
          },
        },
      });
      return this.get(page.id);
    } catch (err) {
      rethrowSlugConflict(err);
    }
  }

  /** Saves the working copy. Live content is unchanged until the next publish. */
  async update(pageId: string, input: PageInput) {
    assertSlugAllowed(input.slug);
    const t = await this.translation(pageId);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.page.update({ where: { id: pageId }, data: { template: input.template ?? 'DEFAULT' } });
        await tx.pageTranslation.update({
          where: { id: t.id },
          data: { ...this.fields(input), hasUnpublishedChanges: true, status: t.status === 'ARCHIVED' ? 'DRAFT' : t.status },
        });
        await tx.pageBlock.deleteMany({ where: { translationId: t.id } });
        await tx.pageBlock.createMany({
          data: input.blocks.map((b, i) => ({ translationId: t.id, type: b.type, data: b.data as never, isVisible: b.isVisible, position: i })),
        });
      });
    } catch (err) {
      rethrowSlugConflict(err);
    }
    return this.get(pageId);
  }

  /** Publishes now, or schedules when `publishAt` is in the future. */
  async publish(pageId: string, input: PublishInput & { publishAt?: Date }, actorId: string) {
    const t = await this.translation(pageId);
    const snapshot = this.snapshotOf(t);
    this.revalidateBlocks(snapshot);
    const schedule = input.publishAt && input.publishAt.getTime() > Date.now() + 30_000;

    await this.prisma.$transaction(async (tx) => {
      const revision = await tx.contentRevision.create({
        data: {
          entityType: 'PAGE',
          translationId: t.id,
          locale: t.locale,
          kind: schedule ? 'SCHEDULE' : 'PUBLISH',
          snapshot: snapshot as never,
          note: input.note,
          createdById: actorId,
        },
      });
      if (schedule) {
        await tx.pageTranslation.update({
          where: { id: t.id },
          data: { scheduledRevisionId: revision.id, scheduledAt: input.publishAt!, hasUnpublishedChanges: false, status: t.publishedRevisionId ? 'PUBLISHED' : 'SCHEDULED' },
        });
      } else {
        await this.makeLive(tx, t.id, revision.id, snapshot.slug, t.page.isHome);
      }
      await this.audit.record(
        { actorUserId: actorId, action: schedule ? 'content.page.schedule' : 'content.page.publish', entityType: 'page', entityId: pageId, after: { slug: snapshot.slug, publishAt: input.publishAt ?? null } },
        tx,
      );
    });
    if (!schedule) await this.revalidate.trigger(`page ${pageId} published`);
    return this.get(pageId);
  }

  async cancelSchedule(pageId: string, actorId: string) {
    const t = await this.translation(pageId);
    await this.prisma.pageTranslation.update({
      where: { id: t.id },
      data: { scheduledRevisionId: null, scheduledAt: null, hasUnpublishedChanges: true, status: t.publishedRevisionId ? 'PUBLISHED' : 'DRAFT' },
    });
    await this.audit.record({ actorUserId: actorId, action: 'content.page.unschedule', entityType: 'page', entityId: pageId });
    return this.get(pageId);
  }

  async unpublish(pageId: string, actorId: string) {
    const t = await this.translation(pageId);
    if (t.page.isHome) throw AppException.conflict('Ana sayfa yayından kaldırılamaz. Önce başka bir sayfayı ana sayfa yapın.');
    await this.prisma.$transaction(async (tx) => {
      await tx.pageTranslation.update({
        where: { id: t.id },
        data: { publishedRevisionId: null, publishedSlug: null, scheduledRevisionId: null, scheduledAt: null, status: 'DRAFT', hasUnpublishedChanges: true },
      });
      await this.audit.record({ actorUserId: actorId, action: 'content.page.unpublish', entityType: 'page', entityId: pageId }, tx);
    });
    await this.revalidate.trigger(`page ${pageId} unpublished`);
    return this.get(pageId);
  }

  async remove(pageId: string, actorId: string) {
    const t = await this.translation(pageId);
    if (t.page.isHome) throw AppException.conflict('Ana sayfa silinemez.');
    if (t.publishedRevisionId || t.scheduledRevisionId) throw AppException.conflict('Yayındaki veya zamanlanmış bir sayfa silinemez. Önce yayından kaldırın.');
    await this.prisma.$transaction(async (tx) => {
      // Free the slug for reuse; the row stays for audit/history.
      await tx.pageTranslation.update({ where: { id: t.id }, data: { slug: `${t.slug}-silindi-${Date.now()}`.slice(0, 160), status: 'ARCHIVED' } });
      await tx.page.update({ where: { id: pageId }, data: { deletedAt: new Date() } });
      await tx.navigationItem.deleteMany({ where: { pageId } });
      await this.audit.record({ actorUserId: actorId, action: 'content.page.delete', entityType: 'page', entityId: pageId, before: { title: t.title, slug: t.slug } }, tx);
    });
  }

  async setHome(pageId: string, actorId: string) {
    const t = await this.translation(pageId);
    if (!t.publishedRevisionId) throw AppException.conflict('Ana sayfa yapmadan önce sayfayı yayınlayın.');
    await this.prisma.$transaction(async (tx) => {
      await tx.page.updateMany({ where: { isHome: true }, data: { isHome: false } });
      await tx.page.update({ where: { id: pageId }, data: { isHome: true } });
      await this.audit.record({ actorUserId: actorId, action: 'content.page.set_home', entityType: 'page', entityId: pageId }, tx);
    });
    await this.revalidate.trigger('home page changed');
    return this.get(pageId);
  }

  /** Copies a revision into the working copy (the current working copy is kept as a restore point). */
  async restore(pageId: string, revisionId: string, actorId: string) {
    const t = await this.translation(pageId);
    const revision = await this.prisma.contentRevision.findFirst({ where: { id: revisionId, translationId: t.id, entityType: 'PAGE' } });
    if (!revision) throw AppException.notFound('Sürüm bulunamadı.');
    const snap = revision.snapshot as unknown as PageSnapshot;
    await this.prisma.$transaction(async (tx) => {
      await tx.contentRevision.create({
        data: { entityType: 'PAGE', translationId: t.id, locale: t.locale, kind: 'RESTORE_POINT', snapshot: this.snapshotOf(t) as never, note: 'Geri yükleme öncesi çalışma kopyası', createdById: actorId },
      });
      await tx.page.update({ where: { id: pageId }, data: { template: snap.template } });
      await tx.pageTranslation.update({
        where: { id: t.id },
        data: {
          title: snap.title,
          slug: snap.slug,
          seoTitle: snap.seoTitle,
          seoDescription: snap.seoDescription,
          ogImageId: snap.ogImageId,
          noindex: snap.noindex,
          hasUnpublishedChanges: true,
        },
      });
      await tx.pageBlock.deleteMany({ where: { translationId: t.id } });
      await tx.pageBlock.createMany({
        data: snap.blocks.map((b, i) => ({ translationId: t.id, type: b.type, data: b.data as never, isVisible: b.isVisible, position: i })),
      });
    });
    return this.get(pageId);
  }

  /** Keeps the current working copy as a restorable revision (before it is replaced, e.g. by an import). */
  async saveRestorePoint(pageId: string, actorId: string, note: string) {
    const t = await this.translation(pageId);
    await this.prisma.contentRevision.create({
      data: { entityType: 'PAGE', translationId: t.id, locale: t.locale, kind: 'RESTORE_POINT', snapshot: this.snapshotOf(t) as never, note, createdById: actorId },
    });
  }

  /** Working copy of a page, by id (export). */
  async workingCopy(pageId: string): Promise<PageSnapshot & { isHome: boolean }> {
    const t = await this.translation(pageId);
    return { ...this.snapshotOf(t), isHome: t.page.isHome };
  }

  /** Working copy shaped like a published page (admin preview). */
  async preview(pageId: string) {
    const t = await this.translation(pageId);
    const snapshot = this.snapshotOf(t);
    return { ...snapshot, isHome: t.page.isHome, media: await this.mediaFor(snapshot) };
  }

  /** Promotes due scheduled revisions to live. Safe to call often (no-op when nothing is due). */
  async promoteDue(): Promise<number> {
    const due = await this.prisma.pageTranslation.findMany({
      where: { scheduledAt: { lte: new Date() }, scheduledRevisionId: { not: null }, page: { deletedAt: null } },
      include: { page: true },
    });
    for (const t of due) {
      const rev = await this.prisma.contentRevision.findUnique({ where: { id: t.scheduledRevisionId! } });
      if (!rev) continue;
      const snap = rev.snapshot as unknown as PageSnapshot;
      try {
        await this.prisma.$transaction((tx) => this.makeLive(tx, t.id, rev.id, snap.slug, t.page.isHome));
      } catch {
        // Slug now taken by another live page: leave it scheduled; editors see it in the list.
        continue;
      }
    }
    if (due.length) await this.revalidate.trigger('scheduled pages published');
    return due.length;
  }

  /* ───────────── public reads ───────────── */

  async publicBySlug(slug: string | null) {
    await this.promoteDue();
    const t = slug
      ? await this.prisma.pageTranslation.findFirst({ where: { locale: LOCALE, publishedSlug: slug, page: { deletedAt: null } }, include: { page: true } })
      : await this.prisma.pageTranslation.findFirst({ where: { locale: LOCALE, page: { isHome: true, deletedAt: null } }, include: { page: true } });
    const rendered = await this.renderPublished(t);
    if (!rendered || !t) return null;
    // A programme landing page lives at /egitimler/{slug}; its own path redirects there (ADR-040).
    const program = await this.prisma.program.findFirst({ where: { landingPageId: t.pageId, status: 'PUBLISHED', deletedAt: null }, select: { slug: true } });
    return { ...rendered, programSlug: program?.slug ?? null };
  }

  /** Published blocks of a page by id (programme landing pages). */
  async publicByPageId(pageId: string) {
    await this.promoteDue();
    const t = await this.prisma.pageTranslation.findFirst({ where: { locale: LOCALE, pageId, page: { deletedAt: null } }, include: { page: true } });
    return this.renderPublished(t);
  }

  private async renderPublished(t: (Awaited<ReturnType<typeof this.prisma.pageTranslation.findFirst>> & { page: { isHome: boolean } }) | null) {
    if (!t?.publishedRevisionId) return null;
    const rev = await this.prisma.contentRevision.findUnique({ where: { id: t.publishedRevisionId } });
    if (!rev) return null;
    const snap = rev.snapshot as unknown as PageSnapshot;
    return {
      ...snap,
      blocks: snap.blocks.filter((b) => b.isVisible),
      isHome: t.page.isHome,
      path: pagePath(snap.slug, t.page.isHome),
      publishedAt: t.publishedAt,
      updatedAt: rev.createdAt,
      media: await this.mediaFor(snap),
    };
  }

  /** Live pages for sitemap/navigation. */
  async publishedIndex() {
    const rows = await this.prisma.pageTranslation.findMany({
      where: { locale: LOCALE, publishedRevisionId: { not: null }, page: { deletedAt: null } },
      include: { page: true },
    });
    const revs = await this.prisma.contentRevision.findMany({ where: { id: { in: rows.map((r) => r.publishedRevisionId!) } }, select: { id: true, snapshot: true, createdAt: true } });
    const byId = new Map(revs.map((r) => [r.id, r]));
    return rows.map((t) => {
      const rev = byId.get(t.publishedRevisionId!);
      const snap = rev?.snapshot as unknown as PageSnapshot | undefined;
      return { pageId: t.pageId, title: snap?.title ?? t.title, path: pagePath(t.publishedSlug!, t.page.isHome), noindex: snap?.noindex ?? false, updatedAt: rev?.createdAt ?? t.updatedAt };
    });
  }

  /* ───────────── internals ───────────── */

  private async makeLive(tx: Tx, translationId: string, revisionId: string, slug: string, isHome: boolean) {
    const current = await tx.pageTranslation.findUniqueOrThrow({ where: { id: translationId } });
    try {
      await tx.pageTranslation.update({
        where: { id: translationId },
        data: {
          publishedRevisionId: revisionId,
          publishedSlug: slug,
          publishedAt: current.publishedAt ?? new Date(),
          status: 'PUBLISHED',
          // Promoting a schedule keeps edits made after scheduling flagged; publishing now captures everything.
          hasUnpublishedChanges: current.scheduledRevisionId === revisionId ? current.hasUnpublishedChanges : false,
          // Going live (now or by schedule) always supersedes a pending schedule.
          scheduledRevisionId: null,
          scheduledAt: null,
        },
      });
    } catch (err) {
      rethrowSlugConflict(err, 'publishedSlug');
    }
    if (current.publishedSlug && current.publishedSlug !== slug && !isHome) {
      await this.redirects.createAutomatic(tx, pagePath(current.publishedSlug, false), pagePath(slug, false));
    }
    await this.redirects.dropSource(tx, pagePath(slug, false));
  }

  private snapshotOf(t: Awaited<ReturnType<PagesService['translation']>>): PageSnapshot {
    return {
      title: t.title,
      slug: t.slug,
      template: t.page.template,
      seoTitle: t.seoTitle,
      seoDescription: t.seoDescription,
      ogImageId: t.ogImageId,
      noindex: t.noindex,
      blocks: t.blocks.map((b) => ({ type: b.type, data: b.data as Record<string, unknown>, isVisible: b.isVisible })),
    };
  }

  /** Re-validates stored blocks at publish time (schemas may have evolved since saving). */
  private revalidateBlocks(snap: PageSnapshot) {
    snap.blocks.forEach((b, i) => {
      const schema = BLOCK_SCHEMAS[b.type as BlockType];
      if (!schema || !schema.safeParse(b.data).success) {
        throw AppException.conflict(`${i + 1}. blok (${b.type}) geçersiz. Sayfayı düzenleyip tekrar kaydedin.`);
      }
    });
  }

  private mediaFor(snap: Pick<PageSnapshot, 'blocks' | 'ogImageId'>) {
    const ids = [snap.ogImageId, ...snap.blocks.flatMap((b) => blockMediaIds(b.type, b.data))].filter(Boolean) as string[];
    return this.media.resolveMany(ids);
  }

  private fields(input: PageInput) {
    return {
      title: input.title,
      slug: input.slug,
      seoTitle: input.seoTitle || null,
      seoDescription: input.seoDescription || null,
      ogImageId: input.ogImageId || null,
      noindex: input.noindex ?? false,
    };
  }

  private async translation(pageId: string) {
    const t = await this.prisma.pageTranslation.findFirst({
      where: { pageId, locale: LOCALE, page: { deletedAt: null } },
      include: translationInclude,
    });
    if (!t) throw AppException.notFound('Sayfa bulunamadı.');
    return t;
  }
}
