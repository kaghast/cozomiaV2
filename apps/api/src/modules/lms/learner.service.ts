import { parseVideoUrl } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { type Enrollment } from '@cozomia/database';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { dataKey, decryptField } from '../../common/security/crypto.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { type AuthUser } from '../identity/index.js';
import { buildIcs, type IcsEvent } from './ics.js';
import { CertificatesService } from './certificates.service.js';
import { LmsAccess } from './lms-access.js';

/** The join link appears this long before a live session starts. */
export const JOIN_WINDOW_MS = 30 * 60_000;

@Injectable()
export class LearnerService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LmsAccess,
    private readonly storage: StorageService,
    private readonly certificates: CertificatesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.key = dataKey(config);
  }

  /** Dashboard: live enrollments with progress, the next lesson, upcoming sessions, announcements. */
  async dashboard(userId: string) {
    const now = new Date();
    const enrollments = await this.prisma.enrollment.findMany({
      where: { userId, status: { in: ['ACTIVE', 'COMPLETED'] }, OR: [{ accessExpiresAt: null }, { accessExpiresAt: { gt: now } }] },
      orderBy: { activatedAt: 'desc' },
      include: { program: { select: { id: true, title: true, slug: true, kind: true, delivery: true, coverMediaId: true } }, cohort: { select: { id: true, name: true, startsAt: true, endsAt: true } } },
    });
    const sessions = await this.upcomingSessions(enrollments, now, 5);
    const cohortIds = enrollments.flatMap((e) => (e.cohortId ? [e.cohortId] : []));
    const announcements = await this.prisma.announcement.findMany({
      where: { programId: { in: enrollments.map((e) => e.programId) }, OR: [{ cohortId: null }, { cohortId: { in: cohortIds } }], publishedAt: { lte: now } },
      orderBy: { publishedAt: 'desc' },
      take: 10,
      include: { program: { select: { title: true } } },
    });
    return {
      programs: enrollments.map((e) => ({ enrollmentId: e.id, status: e.status, progressPct: e.progressPct, completedAt: e.completedAt, accessExpiresAt: e.accessExpiresAt, program: e.program, cohort: e.cohort })),
      sessions,
      announcements: announcements.map((a) => ({ id: a.id, title: a.title, body: a.body, publishedAt: a.publishedAt, program: a.program.title })),
    };
  }

  /** Curriculum with lock state and progress for one program (learner view). */
  async programView(user: AuthUser, programId: string) {
    const program = await this.prisma.program.findFirst({ where: { id: programId, deletedAt: null }, select: { id: true, title: true, slug: true, summary: true, kind: true, delivery: true } });
    if (!program) throw AppException.notFound('Program bulunamadı.');
    const staff = await this.access.canManage(user, programId);
    const enrollment = await this.access.enrollment(user.id, programId);
    if (!enrollment && !staff) throw AppException.forbidden('Bu programa kayıtlı değilsiniz.');
    const { modules, completed } = await this.load(programId, enrollment);
    return {
      program,
      enrollment: enrollment ? { id: enrollment.id, status: enrollment.status, progressPct: enrollment.progressPct, cohortId: enrollment.cohortId } : null,
      preview: !enrollment,
      modules: modules.map((m) => ({
        id: m.id,
        title: m.title,
        summary: m.summary,
        lessons: m.lessons
          .filter((l) => l.status === 'PUBLISHED' || staff)
          .map((l) => {
            const lock = staff ? { locked: false, reason: null, availableAt: null } : this.access.lockState(l, m, enrollment, completed);
            return { id: l.id, title: l.title, type: l.type, durationMinutes: l.durationMinutes, isRequired: l.isRequired, access: l.access, draft: l.status !== 'PUBLISHED', completed: completed.has(l.id), ...lock };
          }),
      })),
    };
  }

  /** A single lesson for the player. Locked lessons return no content. */
  async lessonView(user: AuthUser | null, lessonId: string) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { module: true, materials: { orderBy: { position: 'asc' } }, prerequisites: { include: { required: { select: { title: true } } } } },
    });
    if (!lesson) throw AppException.notFound('Ders bulunamadı.');
    const programId = lesson.module.programId;
    const staff = user ? await this.access.canManage(user, programId) : false;
    const enrollment = user ? await this.access.enrollment(user.id, programId) : null;
    const isPreview = lesson.access === 'PREVIEW' && lesson.status === 'PUBLISHED';
    if (!staff && !enrollment && !isPreview) throw AppException.forbidden('Bu derse erişmek için programa kayıtlı olmalısınız.');

    const { modules, completed } = await this.load(programId, enrollment);
    const lock = staff || (isPreview && !enrollment) ? { locked: false, reason: null, availableAt: null } : this.access.lockState(lesson, lesson.module, enrollment, completed);
    const ordered = modules.flatMap((m) => m.lessons.filter((l) => l.status === 'PUBLISHED' || staff));
    const idx = ordered.findIndex((l) => l.id === lessonId);
    const nav = { prev: idx > 0 ? { id: ordered[idx - 1]!.id, title: ordered[idx - 1]!.title } : null, next: idx >= 0 && idx < ordered.length - 1 ? { id: ordered[idx + 1]!.id, title: ordered[idx + 1]!.title } : null };
    const progress = enrollment ? await this.prisma.lessonProgress.findUnique({ where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } } }) : null;

    if (lock.locked) {
      return { id: lesson.id, programId, title: lesson.title, type: lesson.type, locked: true, reason: lock.reason, availableAt: lock.availableAt, nav, completed: false, materials: [], body: null, session: null };
    }
    const session = enrollment?.cohortId || staff ? await this.sessionForLesson(lessonId, enrollment?.cohortId ?? null) : null;
    return {
      id: lesson.id,
      programId,
      moduleTitle: lesson.module.title,
      title: lesson.title,
      type: lesson.type,
      durationMinutes: lesson.durationMinutes,
      body: lesson.body,
      locked: false,
      reason: null,
      completed: progress?.status === 'COMPLETED',
      lastPositionS: progress?.lastPositionS ?? null,
      canTrack: Boolean(enrollment),
      nav,
      session,
      materials: lesson.materials.map((m) => ({
        id: m.id,
        kind: m.kind,
        title: m.title,
        fileName: m.fileName,
        mime: m.mime,
        size: m.size,
        isDownloadable: m.isDownloadable,
        url: m.kind === 'LINK' ? m.url : null,
        video: m.kind === 'VIDEO' && m.url ? parseVideoUrl(m.url) : null,
      })),
    };
  }

  /** Marks a lesson started/completed (and remembers a video position). Locked lessons are refused. */
  async updateProgress(user: AuthUser, lessonId: string, input: { completed?: boolean; positionS?: number }) {
    const view = await this.lessonView(user, lessonId);
    if (view.locked) throw AppException.forbidden(view.reason ?? 'Bu ders henüz açık değil.');
    const enrollment = await this.access.enrollment(user.id, view.programId);
    if (!enrollment) throw AppException.forbidden('İlerleme yalnızca kayıtlı öğrenciler için tutulur.');
    const now = new Date();
    await this.prisma.lessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
      create: { enrollmentId: enrollment.id, lessonId, status: input.completed ? 'COMPLETED' : 'IN_PROGRESS', completedAt: input.completed ? now : null, lastPositionS: input.positionS ?? null },
      update: {
        ...(input.completed === true ? { status: 'COMPLETED', completedAt: now } : input.completed === false ? { status: 'IN_PROGRESS', completedAt: null } : {}),
        ...(input.positionS !== undefined ? { lastPositionS: input.positionS } : {}),
      },
    });
    const progressPct = await this.access.recomputeProgress(enrollment.id);
    const certificate = await this.certificates.evaluate(enrollment.id);
    return { completed: input.completed ?? view.completed, progressPct, certificateIssued: certificate };
  }

  /** Completion triggered by the system (passed quiz, graded assignment). */
  async markCompleted(enrollmentId: string, lessonId: string) {
    const now = new Date();
    await this.prisma.lessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId, lessonId } },
      create: { enrollmentId, lessonId, status: 'COMPLETED', completedAt: now },
      update: { status: 'COMPLETED', completedAt: now },
    });
    await this.access.recomputeProgress(enrollmentId);
    await this.certificates.evaluate(enrollmentId);
  }

  /** Streams a private course file after the same access check as the lesson. */
  async materialFile(user: AuthUser, materialId: string) {
    const m = await this.prisma.lessonMaterial.findUnique({ where: { id: materialId } });
    if (!m || m.kind !== 'FILE' || !m.storageKey) throw AppException.notFound('Dosya bulunamadı.');
    const view = await this.lessonView(user, m.lessonId);
    if (view.locked) throw AppException.forbidden(view.reason ?? 'Bu ders henüz açık değil.');
    const obj = await this.storage.get(m.storageKey);
    if (!obj) throw AppException.notFound('Dosya bulunamadı.');
    return { obj, fileName: m.fileName ?? 'dosya', mime: m.mime ?? 'application/octet-stream', downloadable: m.isDownloadable };
  }

  /** Upcoming sessions across the learner's cohorts (+ ICS feed of the same). */
  async calendar(userId: string) {
    const now = new Date();
    const enrollments = await this.prisma.enrollment.findMany({ where: { userId, status: { in: ['ACTIVE', 'COMPLETED'] }, cohortId: { not: null } } });
    return this.upcomingSessions(enrollments, new Date(now.getTime() - 7 * 86400_000), 200, true);
  }

  async calendarIcs(userId: string) {
    const sessions = await this.calendar(userId);
    const events: IcsEvent[] = sessions.map((s) => ({
      uid: `${s.id}@cozomia`,
      start: new Date(s.startsAt),
      end: new Date(s.endsAt),
      summary: `${s.title} — ${s.program}`,
      description: [s.cohort, s.status === 'CANCELLED' ? `İptal: ${s.cancelReason ?? ''}` : null, `Bağlantı: ${this.config.WEB_ORIGIN}/hesabim/takvim`].filter(Boolean).join('\n'),
      location: s.location ?? 'Çevrim içi',
      url: `${this.config.WEB_ORIGIN}/hesabim/takvim`,
      status: s.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED',
      sequence: s.previousStartsAt ? 1 : 0,
    }));
    return buildIcs(events, 'Cozomia derslerim');
  }

  /* ───────────── helpers ───────────── */

  private async load(programId: string, enrollment: Enrollment | null) {
    const modules = await this.prisma.courseModule.findMany({
      where: { programId },
      orderBy: { position: 'asc' },
      include: { lessons: { orderBy: { position: 'asc' }, include: { prerequisites: { include: { required: { select: { title: true } } } } } } },
    });
    const completed = new Set(
      enrollment ? (await this.prisma.lessonProgress.findMany({ where: { enrollmentId: enrollment.id, status: 'COMPLETED' }, select: { lessonId: true } })).map((p) => p.lessonId) : [],
    );
    return { modules, completed };
  }

  private async sessionForLesson(lessonId: string, cohortId: string | null) {
    const s = await this.prisma.liveSession.findFirst({ where: { lessonId, ...(cohortId ? { cohortId } : {}), status: { not: 'CANCELLED' } }, orderBy: { startsAt: 'asc' } });
    return s ? this.sessionDto(s, new Date()) : null;
  }

  private async upcomingSessions(enrollments: Pick<Enrollment, 'cohortId'>[], from: Date, take: number, includeCancelled = false) {
    const cohortIds = enrollments.flatMap((e) => (e.cohortId ? [e.cohortId] : []));
    if (!cohortIds.length) return [];
    const now = new Date();
    const rows = await this.prisma.liveSession.findMany({
      where: { cohortId: { in: cohortIds }, endsAt: { gte: from }, ...(includeCancelled ? {} : { status: { not: 'CANCELLED' } }) },
      orderBy: { startsAt: 'asc' },
      take,
      include: { cohort: { select: { name: true, program: { select: { id: true, title: true } } } } },
    });
    return rows.map((s) => ({ ...this.sessionDto(s, now), program: s.cohort.program.title, programId: s.cohort.program.id, cohort: s.cohort.name }));
  }

  /** The meeting link is revealed only from JOIN_WINDOW_MS before the start until the end. */
  sessionDto(
    s: { id: string; title: string; startsAt: Date; endsAt: Date; status: string; location: string | null; joinUrlEnc: string | null; recordingUrl: string | null; previousStartsAt: Date | null; cancelReason: string | null; lessonId: string | null },
    now: Date,
  ) {
    const open = s.status === 'SCHEDULED' && now.getTime() >= s.startsAt.getTime() - JOIN_WINDOW_MS && now <= s.endsAt;
    return {
      id: s.id,
      title: s.title,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      status: s.status,
      location: s.location,
      lessonId: s.lessonId,
      previousStartsAt: s.previousStartsAt,
      cancelReason: s.cancelReason,
      recordingUrl: s.endsAt < now ? s.recordingUrl : null,
      joinUrl: open && s.joinUrlEnc ? decryptField(s.joinUrlEnc, this.key) : null,
      hasJoinUrl: Boolean(s.joinUrlEnc),
    };
  }
}
