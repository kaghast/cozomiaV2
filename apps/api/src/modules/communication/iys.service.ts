import { toWaId } from '@cozomia/validation';
import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Logger } from 'pino';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

export type IysType = 'EPOSTA' | 'MESAJ' | 'ARAMA';

export interface IysConsent {
  consentDate: string;
  source: string;
  recipient: string;
  recipientType: 'BIREYSEL';
  status: 'ONAY' | 'RET';
  type: IysType;
}

export class IysError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export interface IysProvider {
  readonly kind: 'iys' | 'fake' | 'disabled';
  addConsent(c: IysConsent): Promise<{ transactionId: string }>;
}

export const IYS_PROVIDER = Symbol('IYS_PROVIDER');

/** Local adapter: records what would be registered (dev/test, refused in production). */
export class FakeIysProvider implements IysProvider {
  readonly kind = 'fake' as const;
  readonly sent: IysConsent[] = [];
  async addConsent(c: IysConsent) {
    this.sent.push(c);
    return { transactionId: `fake-${this.sent.length}` };
  }
}

export class DisabledIysProvider implements IysProvider {
  readonly kind = 'disabled' as const;
  async addConsent(): Promise<{ transactionId: string }> {
    throw new IysError('İYS entegrasyonu kapalı.', false);
  }
}

/** İYS REST API: OAuth2 password grant, then POST /sps/{iysCode}/brands/{brandCode}/consents. */
export class HttpIysProvider implements IysProvider {
  readonly kind = 'iys' as const;
  private token: { value: string; until: number } | null = null;

  constructor(private readonly config: AppConfig) {}

  async addConsent(c: IysConsent) {
    const res = await this.call(`/sps/${this.config.IYS_CODE}/brands/${this.config.IYS_BRAND_CODE}/consents`, c);
    const json = (await res.json().catch(() => ({}))) as { transactionId?: string };
    return { transactionId: json.transactionId ?? 'unknown' };
  }

  private async call(path: string, body: unknown, retried = false): Promise<Response> {
    const token = await this.accessToken();
    let res: Response;
    try {
      res = await fetch(`${this.config.IYS_BASE_URL}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new IysError(`İYS'ye ulaşılamadı: ${(err as Error).message}`, true);
    }
    if (res.status === 401 && !retried) {
      this.token = null;
      return this.call(path, body, true);
    }
    if (res.ok) return res;
    const text = (await res.text().catch(() => '')).slice(0, 400);
    throw new IysError(`İYS HTTP ${res.status}: ${text}`, res.status >= 500 || res.status === 429);
  }

  private async accessToken() {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    let res: Response;
    try {
      res = await fetch(`${this.config.IYS_BASE_URL}/oauth2/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'password', username: this.config.IYS_USERNAME, password: this.config.IYS_PASSWORD }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new IysError(`İYS'ye ulaşılamadı: ${(err as Error).message}`, true);
    }
    if (!res.ok) throw new IysError(`İYS oturumu açılamadı (HTTP ${res.status}).`, res.status >= 500);
    const json = (await res.json()) as { access_token: string; expires_in?: number };
    this.token = { value: json.access_token, until: Date.now() + Math.max(60, (json.expires_in ?? 3600) - 60) * 1000 };
    return this.token.value;
  }
}

export function createIysProvider(config: AppConfig): IysProvider {
  if (config.IYS_PROVIDER === 'iys') return new HttpIysProvider(config);
  if (config.IYS_PROVIDER === 'fake') return new FakeIysProvider();
  return new DisabledIysProvider();
}

const PURPOSE_TYPE = { COMMUNICATION_EMAIL: 'EPOSTA', COMMUNICATION_SMS: 'MESAJ', COMMUNICATION_WHATSAPP: 'MESAJ' } as const satisfies Record<string, IysType>;
/** Where the consent was collected → İYS source code (ADMIN/WHATSAPP mappings need legal review, R-05). */
const SOURCE: Record<string, string> = { BANNER: 'HS_WEB', REGISTRATION: 'HS_WEB', FORM: 'HS_WEB', CHECKOUT: 'HS_WEB', PORTAL: 'HS_WEB', ADMIN: 'HS_FIZIKSEL_ORTAM', WHATSAPP: 'HS_MESAJ' };
const BATCH = 100;
const MAX_ATTEMPTS = 10;
const RUN_EVERY_MS = 5 * 60_000;

/**
 * İYS hook (SECURITY.md §KVKK 4, EXTERNAL-DEPENDENCIES R-05). Commercial e-mail/SMS/WhatsApp
 * consents are registered in İYS by a sweep over `consent_records` (append-only), so no write
 * path can forget it: every communication consent gets an `iys_syncs` row. A withdrawal (RET) is
 * sent only when an approval was given before. With the provider disabled nothing is recorded,
 * so enabling it later registers the whole history.
 */
@Injectable()
export class IysService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    @Inject(IYS_PROVIDER) readonly provider: IysProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (this.config.APP_ENV === 'test' || this.provider.kind === 'disabled') return;
    if (process.env.SERVICE_NAME !== 'worker' && this.jobs.mode !== 'inline') return;
    this.timer = setInterval(() => void this.sync().catch((err: unknown) => this.logger.error({ err }, 'İYS sync failed')), RUN_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** One sweep: new consent records + PENDING retries. Returns how many were handled. */
  async sync(): Promise<number> {
    if (this.provider.kind === 'disabled' || this.running) return 0;
    this.running = true;
    try {
      const fresh = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT c.id FROM consent_records c LEFT JOIN iys_syncs s ON s.consent_record_id = c.id
        WHERE s.consent_record_id IS NULL AND c.purpose IN ('COMMUNICATION_EMAIL', 'COMMUNICATION_SMS', 'COMMUNICATION_WHATSAPP')
        ORDER BY c.created_at LIMIT ${BATCH}`;
      const retry = await this.prisma.iysSync.findMany({ where: { status: 'PENDING', attempts: { gt: 0 } }, orderBy: { createdAt: 'asc' }, take: BATCH, select: { consentRecordId: true } });
      const ids = [...fresh.map((r) => r.id), ...retry.map((r) => r.consentRecordId)];
      for (const id of ids) await this.one(id);
      return ids.length;
    } finally {
      this.running = false;
    }
  }

  private async one(consentId: string) {
    const c = await this.prisma.consentRecord.findUniqueOrThrow({ where: { id: consentId }, include: { user: { select: { email: true, crmContact: { select: { phone: true, email: true } } } }, contact: { select: { email: true, phone: true, userId: true } } } });
    const type = PURPOSE_TYPE[c.purpose as keyof typeof PURPOSE_TYPE];
    const row = await this.prisma.iysSync.upsert({ where: { consentRecordId: c.id }, create: { consentRecordId: c.id, type }, update: {} });
    const done = (status: 'SENT' | 'FAILED' | 'SKIPPED' | 'PENDING', extra: { transactionId?: string; error?: string } = {}) =>
      this.prisma.iysSync.update({ where: { consentRecordId: c.id }, data: { status, attempts: { increment: status === 'SKIPPED' ? 0 : 1 }, syncedAt: status === 'SENT' ? new Date() : null, transactionId: extra.transactionId, error: extra.error?.slice(0, 480) ?? null } });

    const email = c.contact?.email ?? c.user?.email ?? c.user?.crmContact?.email ?? null;
    const phone = toWaId(c.contact?.phone ?? c.user?.crmContact?.phone ?? null);
    const recipient = type === 'EPOSTA' ? email : phone ? `+${phone}` : null;
    if (!recipient) return done('SKIPPED', { error: type === 'EPOSTA' ? 'E-posta adresi yok.' : 'Cep telefonu numarası yok.' });

    if (!c.granted) {
      const subject = [...(c.contactId ? [{ contactId: c.contactId }] : []), ...(c.userId ? [{ userId: c.userId }] : [])];
      const approvedBefore = subject.length ? await this.prisma.consentRecord.count({ where: { purpose: c.purpose, granted: true, createdAt: { lt: c.createdAt }, OR: subject } }) : 0;
      if (!approvedBefore) return done('SKIPPED', { error: 'Önceden verilmiş bir izin yok; ret bildirimi gerekmiyor.' });
    }

    try {
      const r = await this.provider.addConsent({ consentDate: istanbulTime(c.createdAt), source: SOURCE[c.source] ?? 'HS_WEB', recipient, recipientType: 'BIREYSEL', status: c.granted ? 'ONAY' : 'RET', type });
      await done('SENT', { transactionId: r.transactionId });
    } catch (err) {
      const retryable = err instanceof IysError && err.retryable && row.attempts + 1 < MAX_ATTEMPTS;
      await done(retryable ? 'PENDING' : 'FAILED', { error: (err as Error).message });
    }
  }

  async overview() {
    const groups = await this.prisma.iysSync.groupBy({ by: ['status'], _count: { _all: true } });
    const failures = await this.prisma.iysSync.findMany({ where: { status: { in: ['FAILED', 'PENDING'] }, attempts: { gt: 0 } }, orderBy: { createdAt: 'desc' }, take: 50 });
    const unsynced = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM consent_records c LEFT JOIN iys_syncs s ON s.consent_record_id = c.id
      WHERE s.consent_record_id IS NULL AND c.purpose IN ('COMMUNICATION_EMAIL', 'COMMUNICATION_SMS', 'COMMUNICATION_WHATSAPP')`;
    return {
      provider: this.provider.kind,
      counts: Object.fromEntries(groups.map((g) => [g.status, g._count._all])) as Record<string, number>,
      waiting: Number(unsynced[0]?.n ?? 0),
      failures: failures.map((f) => ({ consentRecordId: f.consentRecordId, type: f.type, status: f.status, attempts: f.attempts, error: f.error, createdAt: f.createdAt })),
    };
  }

  /** FAILED → PENDING again (after fixing the cause, e.g. credentials), then sweep. */
  async retryFailed() {
    const r = await this.prisma.iysSync.updateMany({ where: { status: 'FAILED' }, data: { status: 'PENDING', attempts: 1 } });
    await this.sync();
    return { retried: r.count };
  }
}

/** "YYYY-MM-DD HH:mm:ss" in Europe/Istanbul, the format İYS expects. */
export function istanbulTime(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
