import { type CollectInput } from '@cozomia/validation';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@cozomia/database';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { ActivityService } from '../crm/activity.service.js';
import { PresenceService } from './presence.service.js';
import { parseUserAgent, referrerHost, type UaInfo } from './user-agent.js';

export const INGEST_JOB = 'analytics.ingest';

type CollectEvent = CollectInput['events'][number] & { ts: Date };

/** utm_medium values that mean a paid click (lower-cased). */
const PAID_MEDIUMS = ['cpc', 'ppc', 'paid', 'paidsearch', 'paid_search', 'paid-search', 'display', 'cpm', 'cpv', 'paid_social', 'paidsocial', 'paid-social'];

/**
 * UTM tags of a landing page view. A Google Ads click (auto-tagging adds only `gclid`) without
 * UTM tags counts as google / cpc, so it is never lost as "direct" (ADR-059).
 */
export function landingUtm(e: Pick<CollectEvent, 'utm' | 'click'>) {
  const u = e.utm ?? {};
  return {
    source: u.source ?? (e.click ? 'google' : null),
    medium: u.medium ?? (e.click ? 'cpc' : null),
    campaign: u.campaign ?? null,
    term: u.term ?? null,
    content: u.content ?? null,
  };
}

export interface IngestPayload {
  visitorId: string;
  sessionId: string;
  events: CollectEvent[];
  ua: UaInfo;
  userId: string | null;
  receivedAt: string;
}

/**
 * First-party analytics. The collector enqueues; the ingest job (worker in production) writes
 * visitors, sessions and events, and links an anonymous visitor to the CRM contact once the
 * visitor is seen authenticated (identity linking, scenario 17).
 */
@Injectable()
export class AnalyticsService implements OnModuleInit {
  private readonly ownHosts: string[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly activity: ActivityService,
    private readonly presence: PresenceService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.ownHosts = [config.WEB_ORIGIN, ...config.corsOrigins].map((o) => {
      try {
        return new URL(o).hostname.replace(/^www\./, '');
      } catch {
        return o;
      }
    });
  }

  onModuleInit() {
    this.jobs.register<IngestPayload>({ queue: 'system', name: INGEST_JOB, attempts: 5, logCompleted: false, handler: (p) => this.ingest(p) });
  }

  async enqueue(input: CollectInput & { events: CollectEvent[] }, userAgent: string | undefined, userId: string | null) {
    const ua = parseUserAgent(userAgent);
    if (ua.device === 'BOT') return;

    // Live presence is updated synchronously in the api process (no queue latency).
    const views = input.events.filter((e) => e.type === 'page_view');
    const latest = [...input.events].sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime()).at(-1)!;
    const firstView = views[0];
    if (latest.type !== 'page_leave' || views.length) {
      const at = views.at(-1) ?? latest;
      await this.presence
        .touch({
          visitorId: input.visitorId,
          sessionId: input.sessionId,
          path: at.path,
          title: at.type === 'page_view' ? (at.title?.slice(0, 200) ?? null) : undefined,
          device: ua.device,
          browser: ua.browser,
          source: firstView ? (landingUtm(firstView).source ?? referrerHost(firstView.referrer, this.ownHosts)) : undefined,
          pageViews: views.length,
          authenticated: Boolean(userId),
          at: Date.now(),
        })
        .catch(() => undefined); // presence is best-effort; never lose the event because of it
    }

    const events = input.events.filter((e) => e.type !== 'heartbeat');
    if (!events.length) return;
    await this.jobs.enqueue<IngestPayload>(INGEST_JOB, { visitorId: input.visitorId, sessionId: input.sessionId, events, ua, userId, receivedAt: new Date().toISOString() });
  }

  async ingest(p: IngestPayload): Promise<void> {
    // Client clocks drift: clamp event times to [received - 1h, received].
    const received = new Date(p.receivedAt);
    const clamp = (d: Date | string) => new Date(Math.min(received.getTime(), Math.max(received.getTime() - 3600_000, new Date(d).getTime())));
    const events = p.events.map((e) => ({ ...e, ts: clamp(e.ts) })).sort((a, b) => a.ts.getTime() - b.ts.getTime());
    const first = events[0]!;
    const last = events.at(-1)!;
    const views = events.filter((e) => e.type === 'page_view');

    await this.prisma.$transaction(async (tx) => {
      await tx.visitor.upsert({
        where: { id: p.visitorId },
        create: { id: p.visitorId, firstSeenAt: first.ts, lastSeenAt: last.ts },
        update: { lastSeenAt: last.ts },
      });

      const existing = await tx.visitorSession.findUnique({ where: { id: p.sessionId } });
      if (existing && existing.visitorId !== p.visitorId) return; // session id reused by another visitor: drop
      if (!existing) {
        const entry = views[0] ?? first;
        const utm = landingUtm(entry);
        await tx.visitorSession.create({
          data: {
            id: p.sessionId,
            visitorId: p.visitorId,
            startedAt: first.ts,
            lastSeenAt: last.ts,
            entryPath: entry.path,
            referrerHost: referrerHost(entry.referrer, this.ownHosts),
            utmSource: utm.source,
            utmMedium: utm.medium,
            utmCampaign: utm.campaign,
            utmTerm: utm.term,
            utmContent: utm.content,
            adClickType: entry.click?.type ?? null,
            adClickId: entry.click?.id ?? null,
            device: p.ua.device,
            browser: p.ua.browser,
            os: p.ua.os,
            userId: p.userId,
          },
        });
      }

      const inserts = events.filter((e) => e.type !== 'page_leave');
      if (inserts.length) {
        await tx.analyticsEvent.createMany({
          data: inserts.map((e) => ({
            id: e.id,
            occurredAt: e.ts,
            sessionId: p.sessionId,
            visitorId: p.visitorId,
            type: e.type,
            path: e.path,
            title: e.title?.slice(0, 200) ?? null,
            label: e.label?.slice(0, 120) ?? null,
            properties: e.type === 'cta_click' && e.href ? { href: e.href.slice(0, 500) } : undefined,
          })),
          skipDuplicates: true,
        });
      }
      for (const leave of events.filter((e) => e.type === 'page_leave' && e.refId && e.durationMs !== undefined)) {
        await tx.analyticsEvent.updateMany({ where: { id: leave.refId!, visitorId: p.visitorId, durationMs: null }, data: { durationMs: leave.durationMs } });
      }
      await tx.visitorSession.update({
        where: { id: p.sessionId },
        data: {
          lastSeenAt: last.ts,
          ...(views.length ? { pageViews: { increment: views.length }, exitPath: views.at(-1)!.path } : {}),
          ...(p.userId && !existing?.userId ? { userId: p.userId } : {}),
        },
      });

      if (p.userId) await this.link(tx, p.visitorId, p.userId, last.ts);
    });
  }

  /** Anonymous → known: attach the visitor (and all its past sessions) to the user's contact. */
  private async link(tx: Prisma.TransactionClient, visitorId: string, userId: string, at: Date) {
    const visitor = await tx.visitor.findUniqueOrThrow({ where: { id: visitorId } });
    if (visitor.userId === userId && visitor.contactId) return;
    const contact = await tx.contact.findFirst({ where: { userId, deletedAt: null }, select: { id: true } });
    await tx.visitor.update({ where: { id: visitorId }, data: { userId, contactId: contact?.id ?? null, linkedAt: visitor.linkedAt ?? at } });
    if (contact && !visitor.contactId) {
      await this.activity.record({ contactId: contact.id, visitorId, type: 'VISITOR_LINKED', channel: 'WEB', occurredAt: at, metadata: { since: visitor.firstSeenAt } }, tx as never);
    }
  }

  /* ───────────── reports ───────────── */

  /**
   * Conversion funnel over sessions started in [from, to]: how many sessions reached each step.
   * Steps are "reached", not strictly ordered (a visitor may open the contact page directly).
   */
  async funnel(q: { from: Date; to: Date; source?: string; device?: string }) {
    const sourceExpr = Prisma.sql`coalesce(s.utm_source, s.referrer_host, '(doğrudan)')`;
    const filters = [Prisma.sql`s.started_at >= ${q.from}`, Prisma.sql`s.started_at <= ${q.to}`];
    if (q.source) filters.push(Prisma.sql`${sourceExpr} = ${q.source}`);
    if (q.device) filters.push(Prisma.sql`s.device = ${q.device}::"DeviceType"`);
    const perSession = Prisma.sql`
      SELECT s.id, ${sourceExpr} AS source, s.page_views,
             coalesce(bool_or(e.type = 'cta_click'), false) AS cta,
             coalesce(bool_or(e.type = 'form_submit'), false) AS form,
             coalesce(bool_or(e.type = 'sign_up'), false) AS signup
      FROM visitor_sessions s
      LEFT JOIN analytics_events e ON e.session_id = s.id AND e.type IN ('cta_click', 'form_submit', 'sign_up')
      WHERE ${Prisma.join(filters, ' AND ')}
      GROUP BY s.id`;
    const [t] = await this.prisma.$queryRaw<{ sessions: bigint; engaged: bigint; cta: bigint; form: bigint; signup: bigint }[]>`
      WITH x AS (${perSession})
      SELECT count(*)::bigint AS sessions, count(*) FILTER (WHERE page_views >= 2)::bigint AS engaged,
             count(*) FILTER (WHERE cta)::bigint AS cta, count(*) FILTER (WHERE form)::bigint AS form,
             count(*) FILTER (WHERE signup)::bigint AS signup
      FROM x`;
    const bySource = await this.prisma.$queryRaw<{ source: string; sessions: bigint; form: bigint; signup: bigint }[]>`
      WITH x AS (${perSession})
      SELECT source, count(*)::bigint AS sessions, count(*) FILTER (WHERE form)::bigint AS form, count(*) FILTER (WHERE signup)::bigint AS signup
      FROM x GROUP BY source ORDER BY sessions DESC LIMIT 15`;
    const n = (v: bigint | undefined) => Number(v ?? 0);
    const steps = [
      { key: 'session', label: 'Oturum', count: n(t?.sessions) },
      { key: 'engaged', label: 'Birden fazla sayfa gezdi', count: n(t?.engaged) },
      { key: 'cta', label: 'Eylem çağrısına tıkladı', count: n(t?.cta) },
      { key: 'form', label: 'Form gönderdi', count: n(t?.form) },
      { key: 'signup', label: 'Hesap oluşturdu', count: n(t?.signup) },
    ];
    return {
      steps,
      bySource: bySource.map((r) => ({ source: r.source, sessions: n(r.sessions), forms: n(r.form), signups: n(r.signup) })),
    };
  }


  /** Traffic report over [from, to] (inclusive), days bucketed in Europe/Istanbul. */
  async traffic(from: Date, to: Date) {
    const range = Prisma.sql`s.started_at >= ${from} AND s.started_at <= ${to}`;
    const evRange = Prisma.sql`e.occurred_at >= ${from} AND e.occurred_at <= ${to}`;
    const [totals] = await this.prisma.$queryRaw<{ visitors: bigint; sessions: bigint; page_views: bigint; bounces: bigint; avg_duration_ms: number | null }[]>`
      SELECT count(DISTINCT s.visitor_id)::bigint AS visitors, count(*)::bigint AS sessions,
             coalesce(sum(s.page_views), 0)::bigint AS page_views,
             count(*) FILTER (WHERE s.page_views <= 1)::bigint AS bounces,
             (SELECT avg(e.duration_ms) FROM analytics_events e WHERE e.type = 'page_view' AND e.duration_ms IS NOT NULL AND ${evRange}) AS avg_duration_ms
      FROM visitor_sessions s WHERE ${range}`;
    const daily = await this.prisma.$queryRaw<{ day: string; visitors: bigint; sessions: bigint; page_views: bigint }[]>`
      SELECT to_char(date_trunc('day', s.started_at AT TIME ZONE 'Europe/Istanbul'), 'YYYY-MM-DD') AS day,
             count(DISTINCT s.visitor_id)::bigint AS visitors, count(*)::bigint AS sessions, coalesce(sum(s.page_views), 0)::bigint AS page_views
      FROM visitor_sessions s WHERE ${range} GROUP BY 1 ORDER BY 1`;
    const pages = await this.prisma.$queryRaw<{ path: string; views: bigint; visitors: bigint; avg_ms: number | null }[]>`
      SELECT e.path, count(*)::bigint AS views, count(DISTINCT e.visitor_id)::bigint AS visitors, avg(e.duration_ms) AS avg_ms
      FROM analytics_events e WHERE e.type = 'page_view' AND ${evRange} GROUP BY e.path ORDER BY views DESC LIMIT 15`;
    const sources = await this.prisma.$queryRaw<{ source: string; sessions: bigint }[]>`
      SELECT coalesce(s.utm_source, s.referrer_host, '(doğrudan)') AS source, count(*)::bigint AS sessions
      FROM visitor_sessions s WHERE ${range} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`;
    const devices = await this.prisma.$queryRaw<{ device: string; sessions: bigint }[]>`
      SELECT s.device::text AS device, count(*)::bigint AS sessions FROM visitor_sessions s WHERE ${range} GROUP BY 1 ORDER BY 2 DESC`;
    const browsers = await this.prisma.$queryRaw<{ browser: string; sessions: bigint }[]>`
      SELECT coalesce(s.browser, 'Diğer') AS browser, count(*)::bigint AS sessions FROM visitor_sessions s WHERE ${range} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`;
    const ctas = await this.prisma.$queryRaw<{ label: string; path: string; clicks: bigint }[]>`
      SELECT coalesce(e.label, '—') AS label, e.path, count(*)::bigint AS clicks FROM analytics_events e
      WHERE e.type = 'cta_click' AND ${evRange} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10`;

    const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
    const sessions = n(totals?.sessions);
    return {
      totals: {
        visitors: n(totals?.visitors),
        sessions,
        pageViews: n(totals?.page_views),
        bounceRate: sessions ? n(totals?.bounces) / sessions : 0,
        avgTimeOnPageMs: totals?.avg_duration_ms === null || totals?.avg_duration_ms === undefined ? null : Math.round(Number(totals.avg_duration_ms)),
      },
      daily: daily.map((d) => ({ day: d.day, visitors: n(d.visitors), sessions: n(d.sessions), pageViews: n(d.page_views) })),
      pages: pages.map((p) => ({ path: p.path, views: n(p.views), visitors: n(p.visitors), avgTimeMs: p.avg_ms === null ? null : Math.round(Number(p.avg_ms)) })),
      sources: sources.map((s) => ({ source: s.source, sessions: n(s.sessions) })),
      devices: devices.map((d) => ({ device: d.device, sessions: n(d.sessions) })),
      browsers: browsers.map((b) => ({ browser: b.browser, sessions: n(b.sessions) })),
      ctas: ctas.map((c) => ({ label: c.label, path: c.path, clicks: n(c.clicks) })),
    };
  }

  /**
   * Ad traffic (ADR-059): sessions that came from a paid click (Google Ads click id or a paid
   * utm_medium), or with `scope: 'all'` from any tagged campaign, started in [from, to].
   * Forms and sign-ups count in the ad session itself. A paid order is credited to the visitor's
   * last such session in the 30 days before payment (last click), even when paid in a later visit.
   */
  async ads(q: { from: Date; to: Date; scope: 'paid' | 'all' }) {
    const paid = Prisma.sql`(s.ad_click_id IS NOT NULL OR lower(coalesce(s.utm_medium, '')) IN (${Prisma.join(PAID_MEDIUMS)}))`;
    const tagged = Prisma.sql`(s.ad_click_id IS NOT NULL OR s.utm_source IS NOT NULL OR s.utm_campaign IS NOT NULL)`;
    const x = Prisma.sql`
      SELECT s.id, s.visitor_id, s.started_at, s.entry_path, s.page_views,
             coalesce(s.utm_source, '(bilinmiyor)') AS source, coalesce(s.utm_medium, '—') AS medium,
             coalesce(s.utm_campaign, '(kampanya adı yok)') AS campaign, s.utm_term AS term,
             coalesce(bool_or(e.type = 'cta_click'), false) AS cta,
             coalesce(bool_or(e.type = 'form_submit'), false) AS form,
             coalesce(bool_or(e.type = 'sign_up'), false) AS signup
      FROM visitor_sessions s
      LEFT JOIN analytics_events e ON e.session_id = s.id AND e.type IN ('cta_click', 'form_submit', 'sign_up')
      WHERE s.started_at >= ${q.from} AND s.started_at <= ${q.to} AND ${q.scope === 'paid' ? paid : tagged}
      GROUP BY s.id`;
    const att = Prisma.sql`
      SELECT DISTINCT ON (o.id) o.id AS order_id, o.number, o.total_minor, o.paid_at,
             x.id AS session_id, x.source, x.medium, x.campaign, x.term, x.entry_path
      FROM orders o
      JOIN visitors v ON v.user_id = o.user_id
      JOIN x ON x.visitor_id = v.id AND x.started_at <= o.paid_at AND x.started_at >= o.paid_at - interval '30 days'
      WHERE o.paid_at IS NOT NULL AND o.status IN ('PAID', 'PARTIALLY_REFUNDED')
      ORDER BY o.id, x.started_at DESC`;
    type Agg = { sessions: bigint; visitors: bigint; bounces: bigint; cta: bigint; form: bigint; signup: bigint; orders: bigint; revenue: bigint | null };
    const aggCols = Prisma.sql`
      count(*)::bigint AS sessions, count(DISTINCT x.visitor_id)::bigint AS visitors,
      count(*) FILTER (WHERE x.page_views <= 1)::bigint AS bounces,
      count(*) FILTER (WHERE x.cta)::bigint AS cta, count(*) FILTER (WHERE x.form)::bigint AS form,
      count(*) FILTER (WHERE x.signup)::bigint AS signup,
      count(a.order_id)::bigint AS orders, sum(a.total_minor)::bigint AS revenue`;
    const from = Prisma.sql`FROM x LEFT JOIN att a ON a.session_id = x.id`;

    const [totals] = await this.prisma.$queryRaw<Agg[]>`WITH x AS (${x}), att AS (${att}) SELECT ${aggCols} ${from}`;
    const campaigns = await this.prisma.$queryRaw<(Agg & { source: string; medium: string; campaign: string })[]>`
      WITH x AS (${x}), att AS (${att})
      SELECT x.source, x.medium, x.campaign, ${aggCols} ${from} GROUP BY 1, 2, 3 ORDER BY sessions DESC LIMIT 50`;
    const landings = await this.prisma.$queryRaw<(Agg & { path: string })[]>`
      WITH x AS (${x}), att AS (${att})
      SELECT x.entry_path AS path, ${aggCols} ${from} GROUP BY 1 ORDER BY sessions DESC LIMIT 20`;
    const terms = await this.prisma.$queryRaw<(Agg & { term: string })[]>`
      WITH x AS (${x}), att AS (${att})
      SELECT x.term, ${aggCols} ${from} WHERE x.term IS NOT NULL GROUP BY 1 ORDER BY sessions DESC LIMIT 20`;
    const daily = await this.prisma.$queryRaw<{ day: string; sessions: bigint; orders: bigint }[]>`
      WITH x AS (${x}), att AS (${att})
      SELECT to_char(date_trunc('day', x.started_at AT TIME ZONE 'Europe/Istanbul'), 'YYYY-MM-DD') AS day,
             count(*)::bigint AS sessions, count(a.order_id)::bigint AS orders
      ${from} GROUP BY 1 ORDER BY 1`;
    const orders = await this.prisma.$queryRaw<{ number: string; total_minor: number; paid_at: Date; source: string; medium: string; campaign: string; term: string | null; entry_path: string }[]>`
      WITH x AS (${x}), att AS (${att})
      SELECT number, total_minor, paid_at, source, medium, campaign, term, entry_path FROM att ORDER BY paid_at DESC LIMIT 25`;

    const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
    const row = (r: Agg) => {
      const sessions = n(r.sessions);
      const ordersN = n(r.orders);
      return {
        sessions,
        visitors: n(r.visitors),
        bounceRate: sessions ? n(r.bounces) / sessions : 0,
        ctaSessions: n(r.cta),
        forms: n(r.form),
        signups: n(r.signup),
        orders: ordersN,
        revenueMinor: n(r.revenue),
        orderRate: sessions ? ordersN / sessions : 0,
      };
    };
    const empty: Agg = { sessions: 0n, visitors: 0n, bounces: 0n, cta: 0n, form: 0n, signup: 0n, orders: 0n, revenue: 0n };
    return {
      scope: q.scope,
      totals: row(totals ?? empty),
      daily: daily.map((d) => ({ day: d.day, sessions: n(d.sessions), orders: n(d.orders) })),
      campaigns: campaigns.map((c) => ({ source: c.source, medium: c.medium, campaign: c.campaign, ...row(c) })),
      landings: landings.map((l) => ({ path: l.path, ...row(l) })),
      terms: terms.map((t) => ({ term: t.term, ...row(t) })),
      orders: orders.map((o) => ({ number: o.number, totalMinor: n(o.total_minor), paidAt: o.paid_at, source: o.source, medium: o.medium, campaign: o.campaign, term: o.term, landingPath: o.entry_path })),
    };
  }
}
