import { ERROR_CODES } from '@cozomia/shared';
import { DATA_REQUEST_DAYS, type DataRequestStatus, type DataRequestType } from '@cozomia/validation';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { LOGGER } from '../../common/logging/logger.js';
import { MailJobs } from '../../common/mail/mail.service.js';
import { dataRequestMail } from '../../common/mail/templates.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { dataKey, decryptField } from '../../common/security/crypto.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { AccessService, type AuthUser, PasswordService, SessionService } from '../identity/index.js';
import { AuditService, pageMeta } from '../system/index.js';
import { NotificationsService } from '../communication/notifications.service.js';

export const TYPE_LABEL: Record<DataRequestType, string> = {
  EXPORT: 'Verilerimin bir kopyası',
  ERASURE: 'Verilerimin silinmesi',
  CORRECTION: 'Verilerimin düzeltilmesi',
  OTHER: 'Diğer KVKK talebi',
};

const ANON = 'Anonim';
const REDACTED = '[KVKK talebiyle silindi]';

interface Subject {
  userId: string | null;
  contactIds: string[];
  emails: string[];
}

/**
 * KVKK Art. 11 data subject requests (ADR-036).
 * - EXPORT: generated immediately as a JSON file in private storage, downloadable for
 *   DATA_EXPORT_TTL_DAYS by the requester (and by privacy staff).
 * - ERASURE: queued for staff, who run the anonymization after checking legal holds. Personal
 *   data is replaced or deleted everywhere; order billing snapshots stay (tax-law retention,
 *   KVKK Art. 5/2-ç) and append-only consent/audit records stay as evidence.
 * - CORRECTION / OTHER: free-text, answered by staff.
 * Every request has a 30-day deadline (Art. 13/2).
 */
@Injectable()
export class PrivacyService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly mail: MailJobs,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.key = dataKey(config);
  }

  // ── requester (portal) ──

  async listMine(userId: string) {
    const rows = await this.prisma.dataRequest.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((r) => this.present(r));
  }

  async create(user: AuthUser, input: { type: DataRequestType; details?: string; password?: string }) {
    if (input.type === 'ERASURE') {
      const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      if (!(await this.passwords.verify(u.passwordHash, input.password ?? '')))
        throw new AppException(ERROR_CODES.INVALID_CREDENTIALS, 'Şifreniz hatalı.', HttpStatus.UNPROCESSABLE_ENTITY, [
          { path: 'password', message: 'Şifreniz hatalı.' },
        ]);
    }
    const open = await this.prisma.dataRequest.findFirst({
      where: { userId: user.id, type: input.type, status: { in: ['RECEIVED', 'IN_PROGRESS'] } },
    });
    if (open) throw AppException.conflict('Bu türde açık bir talebiniz zaten var.');
    if (input.type === 'EXPORT') {
      const recent = await this.prisma.dataRequest.findFirst({
        where: { userId: user.id, type: 'EXPORT', createdAt: { gt: new Date(Date.now() - 3600_000) } },
      });
      if (recent) throw AppException.conflict('Son bir saat içinde bir kopya hazırlandı; lütfen onu indirin.');
    }
    const contact = await this.prisma.contact.findFirst({ where: { userId: user.id }, select: { id: true } });
    const req = await this.prisma.dataRequest.create({
      data: {
        type: input.type,
        userId: user.id,
        contactId: contact?.id ?? null,
        email: user.email,
        details: input.details || null,
        dueAt: new Date(Date.now() + DATA_REQUEST_DAYS * 86400_000),
      },
    });
    await this.audit.record({ actorUserId: user.id, action: 'privacy.request.create', entityType: 'data_request', entityId: req.id, after: { type: req.type } });
    if (req.type === 'EXPORT') return this.present(await this.fulfilExport(req.id, null));
    await this.notifyStaff(req.id, req.type);
    return this.present(req);
  }

  /** Users who can handle KVKK requests (privacy.manage or SUPER_ADMIN). */
  private async notifyStaff(requestId: string, type: DataRequestType) {
    const staff = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        roles: { some: { role: { OR: [{ key: 'SUPER_ADMIN' }, { permissions: { some: { permission: { key: 'privacy.manage' } } } }] } } },
      },
      select: { id: true },
    });
    await this.notifications.notifyMany(
      staff.map((s) => ({
        userId: s.id,
        event: 'PRIVACY_REQUEST' as const,
        title: `Yeni KVKK başvurusu: ${TYPE_LABEL[type]}`,
        body: `30 gün içinde yanıtlanmalı.`,
        link: `/yonetim/kvkk?talep=${requestId}`,
      })),
    );
  }

  async exportFile(requestId: string, actor: AuthUser, staff: boolean) {
    const r = await this.prisma.dataRequest.findUnique({ where: { id: requestId } });
    if (!r || (!staff && r.userId !== actor.id)) throw AppException.notFound('Talep bulunamadı.');
    if (!r.exportKey || !r.exportExpiresAt || r.exportExpiresAt <= new Date())
      throw AppException.notFound('Dosyanın süresi doldu; yeni bir kopya isteyebilirsiniz.');
    const obj = await this.storage.get(r.exportKey);
    if (!obj) throw AppException.notFound('Dosya bulunamadı.');
    await this.audit.record({ actorUserId: actor.id, action: 'privacy.export.download', entityType: 'data_request', entityId: r.id });
    return { obj, fileName: `cozomia-kisisel-veriler-${r.createdAt.toISOString().slice(0, 10)}.json` };
  }

  // ── staff (privacy.manage) ──

  async list(q: { status?: DataRequestStatus; type?: DataRequestType; page: number; pageSize: number }) {
    const where = { ...(q.status ? { status: q.status } : {}), ...(q.type ? { type: q.type } : {}) };
    const [rows, total, overdue, open] = await Promise.all([
      this.prisma.dataRequest.findMany({
        where,
        orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { handledBy: { select: { profile: { select: { firstName: true, lastName: true } } } } },
      }),
      this.prisma.dataRequest.count({ where }),
      this.prisma.dataRequest.count({ where: { status: { in: ['RECEIVED', 'IN_PROGRESS'] }, dueAt: { lt: new Date() } } }),
      this.prisma.dataRequest.count({ where: { status: { in: ['RECEIVED', 'IN_PROGRESS'] } } }),
    ]);
    return {
      data: rows.map((r) => ({
        ...this.present(r),
        handledBy: r.handledBy?.profile ? `${r.handledBy.profile.firstName} ${r.handledBy.profile.lastName}`.trim() : null,
      })),
      meta: { ...pageMeta(q, total), open, overdue },
    };
  }

  async get(id: string) {
    const r = await this.prisma.dataRequest.findUnique({ where: { id } });
    if (!r) throw AppException.notFound('Talep bulunamadı.');
    const subject = await this.subject(r);
    const [orders, enrollments] = subject.userId
      ? await Promise.all([
          this.prisma.order.count({ where: { userId: subject.userId, status: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] } } }),
          this.prisma.enrollment.count({ where: { userId: subject.userId, status: 'ACTIVE' } }),
        ])
      : [0, 0];
    const user = subject.userId
      ? await this.prisma.user.findUnique({ where: { id: subject.userId }, select: { deletedAt: true } })
      : null;
    return {
      ...this.present(r),
      subject: {
        hasAccount: Boolean(subject.userId),
        anonymized: Boolean(user?.deletedAt),
        contacts: subject.contactIds.length,
        paidOrders: orders,
        activeEnrollments: enrollments,
      },
    };
  }

  /** Staff logs a request received by e-mail, letter or phone (person may have no account). */
  async createForEmail(actor: AuthUser, input: { email: string; type: DataRequestType; details?: string }) {
    const email = input.email.trim().toLowerCase();
    const [user, contact] = await Promise.all([
      this.prisma.user.findFirst({ where: { email, deletedAt: null }, select: { id: true } }),
      this.prisma.contact.findFirst({ where: { email, deletedAt: null }, select: { id: true } }),
    ]);
    const r = await this.prisma.dataRequest.create({
      data: {
        type: input.type,
        userId: user?.id ?? null,
        contactId: contact?.id ?? null,
        email,
        details: input.details || null,
        status: 'IN_PROGRESS',
        handledById: actor.id,
        dueAt: new Date(Date.now() + DATA_REQUEST_DAYS * 86400_000),
      },
    });
    await this.audit.record({ actorUserId: actor.id, action: 'privacy.request.create', entityType: 'data_request', entityId: r.id, after: { type: r.type, onBehalf: true } });
    if (r.type === 'EXPORT') return this.present(await this.fulfilExport(r.id, actor.id, false));
    return this.present(r);
  }

  async update(actor: AuthUser, id: string, input: { status: 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED'; resolution?: string }) {
    const r = await this.prisma.dataRequest.findUnique({ where: { id } });
    if (!r) throw AppException.notFound('Talep bulunamadı.');
    if (r.status === 'COMPLETED' || r.status === 'REJECTED') throw AppException.conflict('Bu talep kapatılmış.');
    if (r.type === 'ERASURE' && input.status === 'COMPLETED')
      throw AppException.conflict('Silme talebini “Anonimleştir” ile tamamlayın.');
    const done = input.status !== 'IN_PROGRESS';
    const updated = await this.prisma.dataRequest.update({
      where: { id },
      data: { status: input.status, resolution: input.resolution ?? r.resolution, handledById: actor.id, completedAt: done ? new Date() : null },
    });
    await this.audit.record({ actorUserId: actor.id, action: 'privacy.request.update', entityType: 'data_request', entityId: id, before: { status: r.status }, after: { status: input.status } });
    if (done) await this.notifyRequester(updated.email, updated.type, input.status, input.resolution ?? '');
    return this.present(updated);
  }

  /** Runs the anonymization for an ERASURE request. */
  async erase(actor: AuthUser, id: string, resolution?: string) {
    const r = await this.prisma.dataRequest.findUnique({ where: { id } });
    if (!r) throw AppException.notFound('Talep bulunamadı.');
    if (r.type !== 'ERASURE') throw AppException.conflict('Yalnızca silme talepleri anonimleştirilebilir.');
    if (r.status === 'COMPLETED' || r.status === 'REJECTED') throw AppException.conflict('Bu talep kapatılmış.');
    if (r.userId === actor.id) throw AppException.conflict('Kendi hesabınızın silme talebini başka bir yetkili işlemeli.');
    const subject = await this.subject(r);
    const originalEmail = r.email;
    const summary = await this.anonymize(subject, r.id);
    const text =
      resolution ||
      'Kişisel verileriniz silindi veya anonim hâle getirildi. Vergi mevzuatı gereği saklanması zorunlu fatura bilgileri yasal süre boyunca saklanacak, ardından silinecektir.';
    const updated = await this.prisma.dataRequest.update({
      where: { id },
      data: { status: 'COMPLETED', completedAt: new Date(), handledById: actor.id, resolution: text, email: this.anonEmail(r.id) },
    });
    await this.audit.record({ actorUserId: actor.id, action: 'privacy.erasure.execute', entityType: 'data_request', entityId: id, after: summary });
    // Last message to the original address; nothing of it is kept afterwards.
    await this.notifyRequester(originalEmail, 'ERASURE', 'COMPLETED', text);
    return { ...this.present(updated), summary };
  }

  // ── internals ──

  private async subject(r: { userId: string | null; contactId: string | null; email: string }): Promise<Subject> {
    const contacts = await this.prisma.contact.findMany({
      where: {
        OR: [
          ...(r.userId ? [{ userId: r.userId }] : []),
          ...(r.contactId ? [{ id: r.contactId }] : []),
          ...(r.email.endsWith('.invalid') ? [] : [{ email: r.email }]),
        ],
      },
      select: { id: true, email: true },
    });
    const emails = [...new Set([r.email, ...contacts.map((c) => c.email).filter((e): e is string => Boolean(e))])].filter(
      (e) => !e.endsWith('.invalid'),
    );
    return { userId: r.userId, contactIds: contacts.map((c) => c.id), emails };
  }

  private anonEmail(seed: string) {
    return `silindi-${seed.slice(-12)}@anonymized.invalid`;
  }

  /** Builds the export and stores it privately; marks the request completed. */
  async fulfilExport(requestId: string, actorId: string | null, notify = true) {
    const r = await this.prisma.dataRequest.findUniqueOrThrow({ where: { id: requestId } });
    const data = await this.collect(await this.subject(r));
    const key = `private/privacy/exports/${r.id}.json`;
    await this.storage.put(key, Buffer.from(JSON.stringify(data, null, 2), 'utf8'), 'application/json');
    const updated = await this.prisma.dataRequest.update({
      where: { id: r.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        handledById: actorId,
        exportKey: key,
        exportExpiresAt: new Date(Date.now() + this.config.DATA_EXPORT_TTL_DAYS * 86400_000),
        resolution: `Kişisel verilerinizin kopyası hazır. Dosya ${this.config.DATA_EXPORT_TTL_DAYS} gün boyunca indirilebilir.`,
      },
    });
    if (notify && r.userId)
      await this.mail.queue(
        dataRequestMail(r.email, 'Kişisel verilerinizin kopyası hazır', `İstediğiniz kopya hazırlandı. Hesabım → Gizlilik bölümünden ${this.config.DATA_EXPORT_TTL_DAYS} gün içinde indirebilirsiniz.`, {
          href: `${this.config.WEB_ORIGIN}/hesabim/gizlilik`,
          label: 'Gizlilik sayfasına git',
        }),
      );
    return updated;
  }

  /** Everything we hold about the person, in plain field names (KVKK Art. 11/1-b). */
  private async collect(s: Subject) {
    const p = this.prisma;
    const uid = s.userId;
    const byContact = { contactId: { in: s.contactIds } };
    const [user, consents, orders, enrollments, conversations, notifications, prefs, contacts, submissions, sessions] = await Promise.all([
      uid ? p.user.findUnique({ where: { id: uid }, select: { email: true, status: true, locale: true, createdAt: true, lastLoginAt: true, emailVerifiedAt: true, profile: { select: { firstName: true, lastName: true, phone: true, title: true, bio: true, timezone: true } }, roles: { select: { role: { select: { name: true } } } } } }) : null,
      p.consentRecord.findMany({ where: { OR: [...(uid ? [{ userId: uid }] : []), byContact] }, orderBy: { createdAt: 'asc' }, select: { purpose: true, granted: true, policyVersion: true, source: true, createdAt: true } }),
      uid ? p.order.findMany({ where: { userId: uid }, orderBy: { placedAt: 'asc' }, select: { number: true, status: true, currency: true, totalMinor: true, taxMinor: true, billing: true, consents: true, placedAt: true, paidAt: true, invoiceNumber: true, items: { select: { nameSnapshot: true, quantity: true, totalMinor: true, refundedMinor: true } } } }) : [],
      uid ? p.enrollment.findMany({ where: { userId: uid }, select: { status: true, source: true, activatedAt: true, completedAt: true, progressPct: true, program: { select: { title: true } }, certificate: { select: { serial: true, recipientName: true, issuedAt: true, revokedAt: true } }, attempts: { select: { attemptNo: true, status: true, submittedAt: true, scorePct: true, passed: true, assessment: { select: { title: true } } } }, submissions: { select: { attemptNo: true, text: true, link: true, fileName: true, status: true, score: true, feedback: true, submittedAt: true, assignment: { select: { title: true } } } }, attendances: { select: { status: true, session: { select: { title: true, startsAt: true } } } } } }) : [],
      p.conversation.findMany({ where: { OR: [...(uid ? [{ userId: uid }] : []), byContact] }, orderBy: { createdAt: 'asc' }, select: { channel: true, status: true, customerName: true, customerEmail: true, customerPhone: true, createdAt: true, messages: { where: { direction: { in: ['IN', 'OUT'] } }, orderBy: { createdAt: 'asc' }, select: { direction: true, body: true, createdAt: true } } } }),
      uid ? p.notification.findMany({ where: { userId: uid }, orderBy: { createdAt: 'asc' }, select: { type: true, title: true, body: true, readAt: true, createdAt: true } }) : [],
      uid ? p.notificationPreference.findMany({ where: { userId: uid }, select: { eventKey: true, channel: true, enabled: true } }) : [],
      p.contact.findMany({ where: { id: { in: s.contactIds } }, select: { firstName: true, lastName: true, email: true, phone: true, jobTitle: true, lifecycle: true, leadSource: true, createdAt: true, company: { select: { name: true } }, activities: { orderBy: { occurredAt: 'asc' }, select: { type: true, channel: true, occurredAt: true, pageUrl: true } } } }),
      s.emails.length ? p.formSubmission.findMany({ where: { email: { in: s.emails } }, orderBy: { createdAt: 'asc' }, select: { name: true, email: true, phone: true, company: true, subject: true, message: true, pagePath: true, marketingConsent: true, createdAt: true, form: { select: { title: true } } } }) : [],
      uid ? p.session.findMany({ where: { userId: uid }, orderBy: { createdAt: 'desc' }, take: 50, select: { client: true, userAgent: true, createdAt: true, lastUsedAt: true, revokedAt: true } }) : [],
    ]);
    const decrypt = (billing: unknown) => {
      const b = { ...(billing as Record<string, unknown>) };
      if (typeof b.identityNumberEnc === 'string') {
        try {
          b.identityNumber = decryptField(b.identityNumberEnc, this.key);
        } catch {
          b.identityNumber = null;
        }
      }
      delete b.identityNumberEnc;
      return b;
    };
    return {
      generatedAt: new Date().toISOString(),
      controller: 'Cozomia',
      note: 'KVKK m. 11 kapsamında hakkınızda işlenen kişisel verilerin kopyasıdır. Tutarlar kuruş cinsindendir (minor).',
      account: user ? { ...user, roles: user.roles.map((r) => r.role.name) } : null,
      consents,
      orders: orders.map((o) => ({ ...o, billing: decrypt(o.billing) })),
      enrollments,
      conversations,
      notifications,
      notificationPreferences: prefs,
      crmRecords: contacts,
      formSubmissions: submissions,
      logins: sessions,
    };
  }

  /** Replaces or deletes personal data for the subject. Idempotent. */
  private async anonymize(s: Subject, seed: string) {
    const now = new Date();
    const email = this.anonEmail(seed);
    const files: string[] = [];
    const summary = await this.prisma.$transaction(
      async (tx) => {
        const counts: Record<string, number> = {};
        const conversationWhere = {
          OR: [
            ...(s.userId ? [{ userId: s.userId }] : []),
            { contactId: { in: s.contactIds } },
            ...(s.emails.length ? [{ customerEmail: { in: s.emails } }] : []),
          ],
        };
        const convIds = (await tx.conversation.findMany({ where: conversationWhere, select: { id: true } })).map((c) => c.id);
        counts.messages = (await tx.message.updateMany({ where: { conversationId: { in: convIds } }, data: { body: REDACTED, meta: undefined, error: null } })).count;
        await tx.$executeRaw`UPDATE messages SET meta = NULL WHERE conversation_id = ANY(${convIds}::uuid[])`;
        counts.conversations = (
          await tx.conversation.updateMany({
            where: { id: { in: convIds } },
            data: { customerName: ANON, customerEmail: null, customerPhone: null, externalThreadId: null, tokenHash: null, startPath: null, tags: [], status: 'CLOSED', closedAt: now },
          })
        ).count;
        if (s.emails.length)
          counts.formSubmissions = (
            await tx.formSubmission.updateMany({
              where: { email: { in: s.emails } },
              data: { name: ANON, email, phone: null, company: null, subject: null, message: REDACTED, internalNote: null, ipHash: null },
            })
          ).count;
        if (s.contactIds.length) {
          counts.notes = (await tx.crmNote.deleteMany({ where: { contactId: { in: s.contactIds } } })).count;
          counts.tasks = (await tx.crmTask.deleteMany({ where: { contactId: { in: s.contactIds } } })).count;
          counts.activities = (await tx.crmActivity.deleteMany({ where: { contactId: { in: s.contactIds } } })).count;
          await tx.lead.updateMany({ where: { contactId: { in: s.contactIds } }, data: { title: 'Anonimleştirilmiş fırsat' } });
          await tx.contactTag.deleteMany({ where: { contactId: { in: s.contactIds } } });
          await tx.visitor.updateMany({ where: { contactId: { in: s.contactIds } }, data: { contactId: null } });
          counts.contacts = (
            await tx.contact.updateMany({
              where: { id: { in: s.contactIds } },
              data: { firstName: ANON, lastName: '', email: null, phone: null, jobTitle: null, companyId: null, leadSource: null, anonymizedAt: now, deletedAt: now },
            })
          ).count;
        }
        if (s.userId) {
          const uid = s.userId;
          await tx.visitor.updateMany({ where: { userId: uid }, data: { userId: null } });
          await tx.userProfile.updateMany({ where: { userId: uid }, data: { firstName: ANON, lastName: 'Kullanıcı', phone: null, title: null, bio: null } });
          for (const t of [tx.userMfa, tx.mfaRecoveryCode, tx.mfaChallenge, tx.pushSubscription, tx.notification, tx.notificationPreference, tx.verificationToken, tx.oAuthAccount] as unknown as { deleteMany(a: object): Promise<unknown> }[])
            await t.deleteMany({ where: { userId: uid } });
          await tx.cart.deleteMany({ where: { userId: uid, status: 'ACTIVE' } });
          const subs = await tx.submission.findMany({ where: { enrollment: { userId: uid }, fileKey: { not: null } }, select: { fileKey: true } });
          files.push(...subs.map((x) => x.fileKey!));
          await tx.submission.updateMany({ where: { enrollment: { userId: uid } }, data: { text: null, link: null, fileKey: null, fileName: null } });
          counts.certificates = (
            await tx.certificate.updateMany({
              where: { enrollment: { userId: uid } },
              data: { recipientName: ANON, revokedAt: now, revokeReason: 'KVKK silme talebi' },
            })
          ).count;
          await tx.dataRequest.updateMany({ where: { userId: uid }, data: { email } });
          await tx.user.update({ where: { id: uid }, data: { email, passwordHash: null, status: 'SUSPENDED', deletedAt: now } });
          await this.sessions.revokeAllForUser(uid, 'ACCOUNT_ERASED', undefined, tx);
          counts.ordersKept = await tx.order.count({ where: { userId: uid } });
        }
        return counts;
      },
      { timeout: 60_000 },
    );
    for (const key of files) await this.storage.delete(key).catch((err: unknown) => this.logger.warn({ err, key }, 'erasure: file delete failed'));
    if (s.userId) this.access.invalidateUser(s.userId);
    return summary;
  }

  private async notifyRequester(to: string, type: DataRequestType, status: DataRequestStatus, resolution: string) {
    if (to.endsWith('.invalid')) return;
    const title = status === 'REJECTED' ? 'KVKK talebiniz hakkında' : 'KVKK talebiniz sonuçlandı';
    await this.mail.queue(dataRequestMail(to, title, `${TYPE_LABEL[type]} talebiniz ${status === 'REJECTED' ? 'reddedildi' : 'tamamlandı'}.\n\n${resolution}`));
  }

  private present(r: {
    id: string;
    type: DataRequestType;
    status: DataRequestStatus;
    email: string;
    details: string | null;
    resolution: string | null;
    dueAt: Date;
    completedAt: Date | null;
    exportKey: string | null;
    exportExpiresAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: r.id,
      type: r.type,
      status: r.status,
      email: r.email,
      details: r.details,
      resolution: r.resolution,
      dueAt: r.dueAt,
      completedAt: r.completedAt,
      overdue: (r.status === 'RECEIVED' || r.status === 'IN_PROGRESS') && r.dueAt < new Date(),
      exportAvailable: Boolean(r.exportKey && r.exportExpiresAt && r.exportExpiresAt > new Date()),
      exportExpiresAt: r.exportExpiresAt,
      createdAt: r.createdAt,
    };
  }
}
