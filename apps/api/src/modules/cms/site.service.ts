import {
  type ConsentSubmitInput,
  type FormSubmissionInput,
  type NavigationUpdateInput,
  LABS_PROJECTS_PATH,
  type NavColumnStyle,
  type NavItemStyle,
  siteSettingsSchema,
  type SiteSettings,
  type SiteSettingsInput,
} from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { mailShell } from '../../common/mail/layout.js';
import { MailJobs } from '../../common/mail/mail.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { pepperedHash } from '../../common/security/crypto.js';
import { AuditService, OutboxService, pageMeta } from '../system/index.js';
import { pagePath } from './content.helpers.js';
import { MediaService } from './media.service.js';
import { RevalidateService } from './revalidate.service.js';

const LOCALE = 'tr';
const SETTINGS_KEY = 'site';
/** HEADER = primary nav, HEADER_CTA = header buttons, EDUCATION = secondary (education) nav, FOOTER = footer links. */
export const MENU_KEYS = ['HEADER', 'HEADER_CTA', 'EDUCATION', 'FOOTER'] as const;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface PublicNavLink {
  label: string;
  href: string;
  external: boolean;
  openInNewTab: boolean;
  description?: string | null;
  style?: NavItemStyle;
}
export interface PublicNavColumn {
  label: string;
  href: string | null;
  style: NavColumnStyle;
  items: PublicNavLink[];
}
/** `href` is '' for a mega-menu item without its own overview page. */
export type PublicNavItem = PublicNavLink & { columns?: PublicNavColumn[] };

@Injectable()
export class SiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly mail: MailJobs,
    private readonly audit: AuditService,
    private readonly revalidate: RevalidateService,
    private readonly outbox: OutboxService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /* ───────────── settings ───────────── */

  async settings(): Promise<SiteSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
    const parsed = siteSettingsSchema.safeParse(row?.value ?? { siteName: 'Cozomia' });
    return parsed.success ? parsed.data : siteSettingsSchema.parse({ siteName: 'Cozomia' });
  }

  async publicSettings() {
    const s = await this.settings();
    const media = await this.media.resolveMany(s.defaultOgImageId ? [s.defaultOgImageId] : []);
    return { ...s, defaultOgImage: s.defaultOgImageId ? media[s.defaultOgImageId] ?? null : null };
  }

  async updateSettings(input: SiteSettingsInput, actorId: string) {
    const before = await this.settings();
    const value = siteSettingsSchema.parse(input);
    await this.prisma.setting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value: value as never, updatedBy: actorId }, update: { value: value as never, updatedBy: actorId } });
    await this.audit.record({ actorUserId: actorId, action: 'settings.site.update', entityType: 'setting', entityId: SETTINGS_KEY, before, after: value });
    await this.revalidate.trigger('site settings changed');
    return this.settings();
  }

  /* ───────────── navigation ───────────── */

  /** Admin view: the menu as a tree (top items → mega-menu columns → links). */
  async menu(key: string) {
    const menu = await this.prisma.navigationMenu.upsert({ where: { key }, create: { key }, update: {}, include: { items: { where: { locale: LOCALE }, orderBy: { position: 'asc' } } } });
    const kids = (parentId: string | null) => menu.items.filter((i) => i.parentId === parentId);
    const base = (i: (typeof menu.items)[number]) => ({ id: i.id, label: i.label, pageId: i.pageId, url: i.url, openInNewTab: i.openInNewTab });
    return kids(null).map((top) => ({
      ...base(top),
      columns: kids(top.id).map((col) => ({
        ...base(col),
        style: (col.style === 'DEFAULT' ? 'LINKS' : col.style) as NavColumnStyle,
        items: kids(col.id).map((l) => ({ ...base(l), description: l.description, style: l.style as NavItemStyle })),
      })),
    }));
  }

  async updateMenu(key: string, input: NavigationUpdateInput, actorId: string) {
    const all = input.items.flatMap((t) => [t, ...t.columns.flatMap((c) => [c, ...c.items])]);
    const pageIds = all.map((i) => i.pageId).filter(Boolean) as string[];
    if (pageIds.length) {
      const found = await this.prisma.page.count({ where: { id: { in: [...new Set(pageIds)] }, deletedAt: null } });
      if (found !== new Set(pageIds).size) throw AppException.badRequest('VALIDATION_FAILED', 'Menüde silinmiş veya bilinmeyen bir sayfa var.');
    }
    await this.prisma.$transaction(async (tx) => {
      const menu = await tx.navigationMenu.upsert({ where: { key }, create: { key }, update: {} });
      await tx.navigationItem.deleteMany({ where: { menuId: menu.id, locale: LOCALE } });
      const row = (i: { label: string; pageId?: string | null; url?: string | null; openInNewTab?: boolean }, position: number, parentId: string | null, extra: { description?: string | null; style?: string } = {}) =>
        tx.navigationItem.create({
          data: { menuId: menu.id, locale: LOCALE, position, parentId, label: i.label, pageId: i.pageId || null, url: i.url || null, openInNewTab: i.openInNewTab ?? false, description: extra.description || null, style: extra.style ?? 'DEFAULT' },
          select: { id: true },
        });
      for (const [ti, top] of input.items.entries()) {
        const t = await row(top, ti, null);
        for (const [ci, col] of top.columns.entries()) {
          const c = await row(col, ci, t.id, { style: col.style });
          for (const [li, link] of col.items.entries()) await row(link, li, c.id, { description: link.description, style: link.style });
        }
      }
      await this.audit.record({ actorUserId: actorId, action: 'content.navigation.update', entityType: 'navigation', entityId: key, after: input }, tx);
    });
    await this.revalidate.trigger('navigation changed');
    return this.menu(key);
  }

  /**
   * Menus with page links resolved to live paths. Links to unpublished pages are omitted; empty
   * columns disappear, and a mega-menu item with neither a link nor columns left is dropped.
   */
  async publicNavigation() {
    const menus = await this.prisma.navigationMenu.findMany({ include: { items: { where: { locale: LOCALE }, orderBy: { position: 'asc' } } } });
    const pageIds = menus.flatMap((m) => m.items.map((i) => i.pageId)).filter(Boolean) as string[];
    const live = await this.prisma.pageTranslation.findMany({
      where: { pageId: { in: pageIds }, locale: LOCALE, publishedSlug: { not: null }, page: { deletedAt: null } },
      include: { page: true },
    });
    const paths = new Map(live.map((t) => [t.pageId, pagePath(t.publishedSlug!, t.page.isHome)]));
    // Labs projects marked “show in menu” fill the LABS_* columns (ADR-049), in their admin order.
    const labs = menus.some((m) => m.items.some((i) => i.style.startsWith('LABS_')))
      ? await this.prisma.collectionItem.findMany({ where: { kind: 'LABS_PROJECT', status: 'PUBLISHED', deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })
      : [];
    const labsLinks = (category: string): PublicNavLink[] =>
      labs.flatMap((p) => {
        const d = p.data as { category?: string; href?: string; showInMenu?: boolean; menuDescription?: string };
        if (d.category !== category || !d.showInMenu || !d.href) return [];
        return [{ label: p.title, href: d.href, external: /^https?:/.test(d.href), openInNewTab: false, description: d.menuDescription ?? null, style: 'DEFAULT' as NavItemStyle }];
      });
    const out: Record<string, PublicNavItem[]> = { HEADER: [], HEADER_CTA: [], EDUCATION: [], FOOTER: [] };
    for (const m of menus) {
      const hrefOf = (i: { pageId: string | null; url: string | null }) => (i.pageId ? (paths.get(i.pageId) ?? null) : i.url);
      const kids = (parentId: string | null) => m.items.filter((i) => i.parentId === parentId);
      out[m.key] = kids(null).flatMap((top): PublicNavItem[] => {
        const href = hrefOf(top);
        const columns = kids(top.id).flatMap((col) => {
          const links = kids(col.id).flatMap((l) => {
            const h = hrefOf(l);
            return h ? [{ label: l.label, href: h, external: /^https?:/.test(h), openInNewTab: l.openInNewTab, description: l.description, style: l.style as NavItemStyle }] : [];
          });
          const ch = hrefOf(col);
          const style = (col.style === 'DEFAULT' ? 'LINKS' : col.style) as NavColumnStyle;
          const items = style === 'LABS_PRODUCT' ? [...labsLinks('PRODUCT'), ...links] : style === 'LABS_EDTECH' ? [...labsLinks('EDTECH'), ...links] : links;
          // NEXT_PROGRAM is filled by the site from the catalogue, so it stays even without links.
          return items.length || ch || style === 'NEXT_PROGRAM' ? [{ label: col.label, href: ch, style, items }] : [];
        });
        if (!href && !columns.length) return [];
        // A Labs mega menu leads to the full project list instead of an overview page.
        const topHref = columns.some((c) => c.style.startsWith('LABS_')) ? LABS_PROJECTS_PATH : (href ?? '');
        return [{ label: top.label, href: topHref, external: /^https?:/.test(topHref), openInNewTab: top.openInNewTab, ...(columns.length ? { columns } : {}) }];
      });
    }
    return out;
  }

  /* ───────────── forms ───────────── */

  forms() {
    return this.prisma.formDefinition.findMany({ orderBy: { key: 'asc' }, include: { _count: { select: { submissions: { where: { status: 'NEW' } } } } } });
  }

  async updateForm(id: string, data: { title: string; successMessage: string; notifyEmail?: string | null; isActive: boolean }, actorId: string) {
    const before = await this.prisma.formDefinition.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Form bulunamadı.');
    const row = await this.prisma.formDefinition.update({ where: { id }, data: { ...data, notifyEmail: data.notifyEmail || null } });
    await this.audit.record({ actorUserId: actorId, action: 'content.form.update', entityType: 'form', entityId: id, before, after: data });
    await this.revalidate.trigger('form settings changed');
    return row;
  }

  async publicForm(key: string) {
    const f = await this.prisma.formDefinition.findUnique({ where: { key } });
    if (!f?.isActive) return null;
    return { key: f.key, title: f.title };
  }

  /**
   * Stores a public form submission. Honeypot hits are stored as SPAM and get the same success
   * response (bots learn nothing). Staff notification goes through the mail queue.
   */
  async submit(key: string, input: FormSubmissionInput & { marketingConsent: boolean }, ip: string | undefined) {
    const form = await this.prisma.formDefinition.findUnique({ where: { key } });
    if (!form?.isActive) throw AppException.notFound('Form bulunamadı.');
    const spam = Boolean(input.website);
    const policy = await this.prisma.setting.findUnique({ where: { key: 'privacy.policyVersion' } });
    const submission = await this.prisma.$transaction(async (tx) => {
      const row = await tx.formSubmission.create({
      data: {
        formId: form.id,
        status: spam ? 'SPAM' : 'NEW',
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        company: input.company || null,
        subject: input.subject || null,
        message: input.message,
        pagePath: input.pagePath?.slice(0, 500) ?? null,
        marketingConsent: input.marketingConsent,
        policyVersion: typeof policy?.value === 'string' ? policy.value : 'unversioned',
        ipHash: ip ? pepperedHash(ip, this.config.HASH_PEPPER) : null,
      },
      });
      if (!spam) {
        await this.outbox.add(tx, { aggregateType: 'form_submission', aggregateId: row.id, type: 'cms.form.submitted', payload: { submissionId: row.id } });
      }
      return row;
    });
    if (!spam) await this.outbox.kick();
    if (!spam && form.notifyEmail) {
      const adminUrl = `${this.config.WEB_ORIGIN}/yonetim/formlar/${submission.id}`;
      await this.mail.queue({
        to: form.notifyEmail,
        subject: `Yeni form gönderimi: ${form.title}`,
        text: `${form.title} formundan yeni bir gönderim var.\n\nAd: ${input.name}\nE-posta: ${input.email}\n\nGörüntülemek için: ${adminUrl}`,
        html: mailShell(
          'Yeni form gönderimi',
          `<p><strong>${escapeHtml(form.title)}</strong> formundan yeni bir gönderim var.</p><p>Ad: ${escapeHtml(input.name)}<br>E-posta: ${escapeHtml(input.email)}</p><p><a href="${escapeHtml(adminUrl)}">Yönetim panelinde görüntüle</a></p>`,
          'Bu e-postayı form bildirimlerinin alıcısı olduğunuz için aldınız.',
        ),
      });
    }
    return { message: form.successMessage };
  }

  async submissions(q: { page: number; pageSize: number; q?: string; status?: string; formKey?: string; requestStatus?: 'AWAITING_REPLY' | 'ANSWERED' | 'RESOLVED' }) {
    const where = {
      ...(q.status ? { status: q.status as 'NEW' } : { status: { not: 'SPAM' as const } }),
      ...(q.formKey ? { form: { key: q.formKey } } : {}),
      ...(q.requestStatus ? { requestStatus: q.requestStatus } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' as const } }, { email: { contains: q.q, mode: 'insensitive' as const } }] } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.formSubmission.count({ where }),
      this.prisma.formSubmission.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: { id: true, status: true, requestStatus: true, name: true, email: true, subject: true, createdAt: true, form: { select: { key: true, title: true } } },
      }),
    ]);
    return { data: rows, meta: pageMeta(q, total) };
  }

  async submission(id: string) {
    const row = await this.prisma.formSubmission.findUnique({
      where: { id },
      include: { form: { select: { key: true, title: true } }, handledBy: { select: { email: true } } },
    });
    if (!row) throw AppException.notFound('Gönderim bulunamadı.');
    const { ipHash: _ipHash, ...rest } = row;
    return rest;
  }

  async updateSubmission(id: string, data: { status: 'NEW' | 'IN_PROGRESS' | 'DONE' | 'SPAM'; internalNote?: string | null }, actorId: string) {
    await this.submission(id);
    await this.prisma.formSubmission.update({ where: { id }, data: { status: data.status, internalNote: data.internalNote ?? undefined, handledById: actorId } });
    return this.submission(id);
  }

  /* ───────────── cookie consent ───────────── */

  async recordConsent(input: ConsentSubmitInput, ip: string | undefined, userAgent: string | undefined) {
    const evidence = {
      ipHash: ip ? pepperedHash(ip, this.config.HASH_PEPPER) : null,
      userAgentFamily: userAgent?.match(/(Edg|Firefox|Chrome|Safari)\//)?.[1] ?? 'other',
    };
    await this.prisma.consentRecord.createMany({
      data: [
        { visitorId: input.consentId, purpose: 'NECESSARY', granted: true, policyVersion: input.policyVersion, source: 'BANNER', evidence },
        { visitorId: input.consentId, purpose: 'ANALYTICS', granted: input.analytics, policyVersion: input.policyVersion, source: 'BANNER', evidence },
        { visitorId: input.consentId, purpose: 'MARKETING', granted: input.marketing, policyVersion: input.policyVersion, source: 'BANNER', evidence },
      ],
    });
  }
}
