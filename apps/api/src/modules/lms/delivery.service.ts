import { NotificationsService } from '../communication/notifications.service.js';
import { type LiveSessionInput } from '@cozomia/validation';
import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { dataKey, decryptField, encryptField } from '../../common/security/crypto.js';
import { ContactsService } from '../crm/contacts.service.js';
import { ActivityService } from '../crm/activity.service.js';
import { AuditService } from '../system/index.js';
import { buildIcs } from './ics.js';
import { CertificatesService } from './certificates.service.js';
import { LmsAccess } from './lms-access.js';
import { announcementMail, sessionCancelledMail, sessionChangedMail, sessionReminderMail } from './lms.mails.js';

/** Live sessions, attendance, announcements and manual enrollment (staff side). */
@Injectable()
export class DeliveryService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LmsAccess,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly contacts: ContactsService,
    private readonly activity: ActivityService,
    private readonly certificates: CertificatesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.key = dataKey(config);
  }

  private get calendarLink() {
    return `${this.config.WEB_ORIGIN}/hesabim/takvim`;
  }

  /* ───────────── live sessions ───────────── */

  async sessions(programId: string, cohortId?: string) {
    const rows = await this.prisma.liveSession.findMany({
      where: { cohort: { programId }, ...(cohortId ? { cohortId } : {}) },
      orderBy: { startsAt: 'asc' },
      include: { cohort: { select: { id: true, name: true } }, lesson: { select: { id: true, title: true } }, instructor: { select: { id: true, email: true } }, _count: { select: { attendances: true } } },
    });
    return rows.map(({ joinUrlEnc, ...s }) => ({ ...s, joinUrl: joinUrlEnc ? decryptField(joinUrlEnc, this.key) : null }));
  }

  async createSession(programId: string, input: LiveSessionInput, actorId: string) {
    await this.assertCohort(programId, input.cohortId, input.lessonId);
    const { joinUrl, ...data } = input;
    const s = await this.prisma.liveSession.create({ data: { ...data, joinUrlEnc: joinUrl ? encryptField(joinUrl, this.key) : null } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.session.create', entityType: 'live_session', entityId: s.id, after: { ...data, joinUrl: joinUrl ? '[set]' : null } });
    return s;
  }

  /** Updating the start time counts as a reschedule: learners are e-mailed and reminders re-armed. */
  async updateSession(id: string, programId: string, input: LiveSessionInput, actorId: string) {
    const before = await this.prisma.liveSession.findFirst({ where: { id, cohort: { programId } }, include: { cohort: { include: { program: { select: { title: true } } } } } });
    if (!before) throw AppException.notFound('Ders oturumu bulunamadı.');
    if (before.status === 'CANCELLED') throw AppException.conflict('İptal edilmiş oturum düzenlenemez.');
    await this.assertCohort(programId, input.cohortId, input.lessonId);
    const moved = before.startsAt.getTime() !== input.startsAt.getTime();
    const { joinUrl, ...data } = input;
    const s = await this.prisma.liveSession.update({
      where: { id },
      data: {
        ...data,
        joinUrlEnc: joinUrl ? encryptField(joinUrl, this.key) : null,
        ...(moved ? { previousStartsAt: before.startsAt, reminder24SentAt: null, reminder1SentAt: null } : {}),
      },
    });
    await this.audit.record({ actorUserId: actorId, action: moved ? 'lms.session.reschedule' : 'lms.session.update', entityType: 'live_session', entityId: id, before: { startsAt: before.startsAt }, after: { startsAt: input.startsAt } });
    if (moved && input.startsAt > new Date()) {
      for (const l of await this.cohortRecipients(s.cohortId)) {
        await this.notifications.notify({ userId: l.id, event: 'LMS_SESSION', title: `Ders saati değişti: ${s.title}`, body: before.cohort.program.title, link: '/hesabim/takvim', mail: sessionChangedMail(l.email, { title: s.title, program: before.cohort.program.title, startsAt: s.startsAt, previousStartsAt: before.startsAt }, this.calendarLink) });
      }
    }
    return s;
  }

  async cancelSession(id: string, programId: string, reason: string, actorId: string) {
    const s = await this.prisma.liveSession.findFirst({ where: { id, cohort: { programId } }, include: { cohort: { include: { program: { select: { title: true } } } } } });
    if (!s) throw AppException.notFound('Ders oturumu bulunamadı.');
    if (s.status === 'CANCELLED') return s;
    const updated = await this.prisma.liveSession.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.session.cancel', entityType: 'live_session', entityId: id, after: { reason } });
    if (s.startsAt > new Date()) {
      for (const l of await this.cohortRecipients(s.cohortId))
        await this.notifications.notify({ userId: l.id, event: 'LMS_SESSION', title: `Ders iptal edildi: ${s.title}`, body: reason, link: '/hesabim/takvim', mail: sessionCancelledMail(l.email, { title: s.title, program: s.cohort.program.title, startsAt: s.startsAt, reason }, this.calendarLink) });
    }
    return updated;
  }

  async sessionIcs(id: string) {
    const s = await this.prisma.liveSession.findUnique({ where: { id }, include: { cohort: { include: { program: { select: { title: true } } } } } });
    if (!s) throw AppException.notFound('Ders oturumu bulunamadı.');
    return buildIcs([{ uid: `${s.id}@cozomia`, start: s.startsAt, end: s.endsAt, summary: `${s.title} — ${s.cohort.program.title}`, location: s.location ?? 'Çevrim içi', url: this.calendarLink, status: s.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED', sequence: s.previousStartsAt ? 1 : 0 }], s.cohort.program.title);
  }

  /* ───────────── attendance ───────────── */

  async attendance(sessionId: string, programId: string) {
    const s = await this.prisma.liveSession.findFirst({ where: { id: sessionId, cohort: { programId } } });
    if (!s) throw AppException.notFound('Ders oturumu bulunamadı.');
    const enrollments = await this.prisma.enrollment.findMany({
      where: { cohortId: s.cohortId, status: { in: ['ACTIVE', 'COMPLETED'] } },
      include: { user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } }, attendances: { where: { liveSessionId: sessionId } } },
      orderBy: { activatedAt: 'asc' },
    });
    return enrollments.map((e) => ({ enrollmentId: e.id, email: e.user.email, name: `${e.user.profile?.firstName ?? ''} ${e.user.profile?.lastName ?? ''}`.trim(), status: e.attendances[0]?.status ?? null }));
  }

  async markAttendance(sessionId: string, programId: string, records: { enrollmentId: string; status: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED' }[], actorId: string) {
    const s = await this.prisma.liveSession.findFirst({ where: { id: sessionId, cohort: { programId } } });
    if (!s) throw AppException.notFound('Ders oturumu bulunamadı.');
    if (s.status === 'CANCELLED') throw AppException.conflict('İptal edilmiş oturuma yoklama alınamaz.');
    const valid = new Set((await this.prisma.enrollment.findMany({ where: { cohortId: s.cohortId }, select: { id: true } })).map((e) => e.id));
    if (records.some((r) => !valid.has(r.enrollmentId))) throw AppException.badRequest('VALIDATION_FAILED', 'Kayıt bu döneme ait değil.');
    await this.prisma.$transaction([
      ...records.map((r) =>
        this.prisma.attendance.upsert({
          where: { liveSessionId_enrollmentId: { liveSessionId: sessionId, enrollmentId: r.enrollmentId } },
          create: { liveSessionId: sessionId, enrollmentId: r.enrollmentId, status: r.status, markedById: actorId },
          update: { status: r.status, markedById: actorId, markedAt: new Date() },
        }),
      ),
      ...(s.endsAt < new Date() && s.status === 'SCHEDULED' ? [this.prisma.liveSession.update({ where: { id: sessionId }, data: { status: 'COMPLETED' } })] : []),
    ]);
    await this.audit.record({ actorUserId: actorId, action: 'lms.attendance.mark', entityType: 'live_session', entityId: sessionId, after: { count: records.length } });
    for (const r of records) await this.certificates.evaluate(r.enrollmentId);
  }

  /* ───────────── announcements ───────────── */

  async announcements(programId: string) {
    return this.prisma.announcement.findMany({ where: { programId }, orderBy: { publishedAt: 'desc' }, include: { cohort: { select: { name: true } }, author: { select: { email: true } } } });
  }

  async announce(programId: string, input: { cohortId?: string | null; title: string; body: string; notify: boolean }, actorId: string) {
    if (input.cohortId) await this.assertCohort(programId, input.cohortId);
    const program = await this.prisma.program.findUniqueOrThrow({ where: { id: programId }, select: { title: true } });
    const a = await this.prisma.announcement.create({ data: { programId, cohortId: input.cohortId ?? null, title: input.title, body: input.body, authorId: actorId } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.announcement.create', entityType: 'announcement', entityId: a.id });
    if (input.notify) {
      const rows = await this.prisma.enrollment.findMany({ where: { programId, status: { in: ['ACTIVE', 'COMPLETED'] }, ...(input.cohortId ? { cohortId: input.cohortId } : {}) }, select: { user: { select: { id: true, email: true } } } });
      const users = new Map(rows.map((x) => [x.user.id, x.user.email]));
      for (const [userId, email] of users)
        await this.notifications.notify({ userId, event: 'LMS_ANNOUNCEMENT', title: `${program.title}: ${a.title}`, body: a.body.slice(0, 300), link: `/hesabim/egitimlerim/${programId}`, mail: announcementMail(email, { title: a.title, body: a.body, program: program.title }, `${this.config.WEB_ORIGIN}/hesabim`) });
    }
    return a;
  }

  async deleteAnnouncement(id: string, programId: string, actorId: string) {
    const n = await this.prisma.announcement.deleteMany({ where: { id, programId } });
    if (!n.count) throw AppException.notFound('Duyuru bulunamadı.');
    await this.audit.record({ actorUserId: actorId, action: 'lms.announcement.delete', entityType: 'announcement', entityId: id });
  }

  /* ───────────── learners (enrollments) ───────────── */

  async learners(programId: string) {
    const rows = await this.prisma.enrollment.findMany({
      where: { programId },
      orderBy: [{ status: 'asc' }, { activatedAt: 'desc' }],
      include: {
        user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
        cohort: { select: { id: true, name: true } },
        _count: { select: { attendances: { where: { status: { in: ['PRESENT', 'LATE'] } } } } },
      },
    });
    return rows.map((e) => ({
      id: e.id,
      status: e.status,
      source: e.source,
      progressPct: e.progressPct,
      activatedAt: e.activatedAt,
      completedAt: e.completedAt,
      accessExpiresAt: e.accessExpiresAt,
      cohort: e.cohort,
      contactId: e.contactId,
      attended: e._count.attendances,
      user: { id: e.user.id, email: e.user.email, name: `${e.user.profile?.firstName ?? ''} ${e.user.profile?.lastName ?? ''}`.trim() },
    }));
  }

  /** Staff enrollment (corporate groups, scholarships, transfers). The learner needs an account. */
  async enrollManually(programId: string, input: { email: string; cohortId?: string | null; accessExpiresAt: Date | null }, actorId: string) {
    const user = await this.prisma.user.findFirst({ where: { email: input.email, deletedAt: null }, include: { profile: true } });
    if (!user) throw AppException.notFound('Bu e-postayla bir hesap yok. Öğrencinin önce /kayit üzerinden hesap açması gerekir.');
    const program = await this.prisma.program.findUniqueOrThrow({ where: { id: programId }, include: { cohorts: { select: { id: true } } } });
    if (program.cohorts.length && !input.cohortId) throw AppException.badRequest('VALIDATION_FAILED', 'Dönem seçin.');
    if (input.cohortId) await this.assertCohort(programId, input.cohortId);
    const live = await this.prisma.enrollment.findFirst({ where: { userId: user.id, programId, cohortId: input.cohortId ?? null, status: { in: ['ACTIVE', 'COMPLETED'] } } });
    if (live) throw AppException.conflict('Öğrenci bu döneme zaten kayıtlı.');
    const contact = await this.contacts.findOrCreateByEmail({ email: user.email, firstName: user.profile?.firstName ?? user.email, lastName: user.profile?.lastName ?? '', userId: user.id, leadSource: 'manual-enrollment' });
    const e = await this.prisma.enrollment.create({ data: { userId: user.id, contactId: contact.id, programId, cohortId: input.cohortId ?? null, source: 'MANUAL', accessExpiresAt: input.accessExpiresAt } });
    await this.access.recomputeProgress(e.id);
    await this.activity.record({ contactId: contact.id, type: 'ENROLLED', channel: 'ADMIN', subjectType: 'enrollment', subjectId: e.id, actorUserId: actorId, metadata: { program: program.title } });
    await this.audit.record({ actorUserId: actorId, action: 'enrollments.create', entityType: 'enrollment', entityId: e.id, after: { userId: user.id, programId, cohortId: input.cohortId } });
    return e;
  }

  async cancelEnrollment(id: string, programId: string, actorId: string) {
    const e = await this.prisma.enrollment.findFirst({ where: { id, programId } });
    if (!e) throw AppException.notFound('Kayıt bulunamadı.');
    if (e.orderItemId) throw AppException.conflict('Satın alınmış kayıt iade ile iptal edilir (Siparişler → İade).');
    await this.prisma.enrollment.update({ where: { id }, data: { status: 'CANCELLED', endedAt: new Date() } });
    await this.audit.record({ actorUserId: actorId, action: 'enrollments.cancel', entityType: 'enrollment', entityId: id });
  }

  /* ───────────── reminders (worker) ───────────── */

  /** E-mails learners 24 h and 1 h before each scheduled session (once each; re-armed on reschedule). */
  async sendReminders(now = new Date()) {
    let sent = 0;
    for (const [hours, field] of [
      [24, 'reminder24SentAt'],
      [1, 'reminder1SentAt'],
    ] as const) {
      const due = await this.prisma.liveSession.findMany({
        where: { status: 'SCHEDULED', [field]: null, startsAt: { gt: now, lte: new Date(now.getTime() + hours * 3600_000) } },
        include: { cohort: { include: { program: { select: { title: true } } } } },
        take: 100,
      });
      for (const s of due) {
        // A 1-hour-away session never also gets the "tomorrow" mail.
        if (hours === 24 && s.startsAt.getTime() - now.getTime() <= 3600_000) {
          await this.prisma.liveSession.update({ where: { id: s.id }, data: { reminder24SentAt: now } });
          continue;
        }
        const claimed = await this.prisma.liveSession.updateMany({ where: { id: s.id, [field]: null }, data: { [field]: now } });
        if (!claimed.count) continue; // another process got it
        for (const l of await this.cohortRecipients(s.cohortId)) {
          await this.notifications.notify({ userId: l.id, event: 'LMS_SESSION', title: hours === 24 ? `Yarın canlı dersiniz var: ${s.title}` : `Canlı dersiniz 1 saat sonra: ${s.title}`, body: s.cohort.program.title, link: '/hesabim/takvim', mail: sessionReminderMail(l.email, { title: s.title, program: s.cohort.program.title, startsAt: s.startsAt }, hours, this.calendarLink) });
          sent++;
        }
      }
    }
    return sent;
  }

  /* ───────────── helpers ───────────── */

  private async cohortRecipients(cohortId: string): Promise<{ id: string; email: string }[]> {
    // Learners who finished the lessons (COMPLETED) still belong to the cohort and its live sessions.
    const rows = await this.prisma.enrollment.findMany({ where: { cohortId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { user: { select: { id: true, email: true } } } });
    return [...new Map(rows.map((r) => [r.user.id, r.user])).values()];
  }

  private async assertCohort(programId: string, cohortId: string, lessonId?: string | null) {
    if (!(await this.prisma.programCohort.count({ where: { id: cohortId, programId } }))) throw AppException.badRequest('VALIDATION_FAILED', 'Dönem bu programa ait değil.');
    if (lessonId && !(await this.prisma.lesson.count({ where: { id: lessonId, module: { programId } } }))) throw AppException.badRequest('VALIDATION_FAILED', 'Ders bu programa ait değil.');
  }
}

/** Runs reminders every 5 minutes in the worker (api only in inline-jobs dev mode). */
@Injectable()
export class SessionReminderJob implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly delivery: DeliveryService,
    private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (this.config.APP_ENV === 'test') return;
    if (process.env.SERVICE_NAME !== 'worker' && this.jobs.mode !== 'inline') return;
    this.timer = setInterval(() => {
      this.delivery
        .sendReminders()
        .then((n) => n && this.logger.info({ sent: n }, 'Live session reminders sent'))
        .catch((err: unknown) => this.logger.error({ err }, 'Live session reminders failed'));
    }, 5 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
