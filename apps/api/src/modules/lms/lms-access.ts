import { Injectable } from '@nestjs/common';
import { type Enrollment, type Lesson } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AccessService, type AuthUser } from '../identity/index.js';

export interface LockInfo {
  locked: boolean;
  /** Turkish reason shown to the learner. */
  reason: string | null;
  availableAt: Date | null;
}

const fmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

/**
 * Who may see/manage what in the LMS.
 * - Staff with `lms.manage` manage every program; `lms.teach` (instructors) only programs they
 *   are assigned to (`program_instructors`).
 * - Learners need a live enrollment (ACTIVE/COMPLETED, access not expired). PREVIEW lessons are
 *   open to everyone.
 */
@Injectable()
export class LmsAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async canManage(user: AuthUser, programId: string): Promise<boolean> {
    if (this.access.can(user, ['lms.manage'])) return true;
    if (!this.access.can(user, ['lms.teach'])) return false;
    return (await this.prisma.programInstructor.count({ where: { programId, userId: user.id } })) > 0;
  }

  async assertManage(user: AuthUser, programId: string): Promise<void> {
    if (!(await this.prisma.program.count({ where: { id: programId, deletedAt: null } }))) throw AppException.notFound('Program bulunamadı.');
    if (!(await this.canManage(user, programId))) throw AppException.forbidden('Bu programı yönetme yetkiniz yok.');
  }

  /** Program ids an instructor may manage (null = all). */
  async managedProgramIds(user: AuthUser): Promise<string[] | null> {
    if (this.access.can(user, ['lms.manage'])) return null;
    if (!this.access.can(user, ['lms.teach'])) return [];
    return (await this.prisma.programInstructor.findMany({ where: { userId: user.id }, select: { programId: true } })).map((r) => r.programId);
  }

  async programIdOfLesson(lessonId: string): Promise<string> {
    const l = await this.prisma.lesson.findUnique({ where: { id: lessonId }, select: { module: { select: { programId: true } } } });
    if (!l) throw AppException.notFound('Ders bulunamadı.');
    return l.module.programId;
  }

  async programIdOfModule(moduleId: string): Promise<string> {
    const m = await this.prisma.courseModule.findUnique({ where: { id: moduleId }, select: { programId: true } });
    if (!m) throw AppException.notFound('Modül bulunamadı.');
    return m.programId;
  }

  /** The learner's live enrollment in a program (most recent), or null. */
  async enrollment(userId: string, programId: string, now = new Date()): Promise<Enrollment | null> {
    return this.prisma.enrollment.findFirst({
      where: { userId, programId, status: { in: ['ACTIVE', 'COMPLETED'] }, OR: [{ accessExpiresAt: null }, { accessExpiresAt: { gt: now } }] },
      orderBy: { activatedAt: 'desc' },
    });
  }

  /**
   * Whether a lesson is open for this enrollment: published, module + lesson availability
   * (absolute date or N days after enrollment), and required lessons completed.
   */
  lockState(
    lesson: Pick<Lesson, 'status' | 'availableFrom' | 'availableAfterDays'> & { prerequisites: { requiredLessonId: string; required: { title: string } }[] },
    module: { availableFrom: Date | null; availableAfterDays: number | null },
    enrollment: Pick<Enrollment, 'activatedAt'> | null,
    completed: Set<string>,
    now = new Date(),
  ): LockInfo {
    if (lesson.status !== 'PUBLISHED') return { locked: true, reason: 'Bu ders henüz yayında değil.', availableAt: null };
    const opens = [module.availableFrom, lesson.availableFrom];
    for (const days of [module.availableAfterDays, lesson.availableAfterDays]) {
      if (days !== null && days !== undefined && enrollment) opens.push(new Date(enrollment.activatedAt.getTime() + days * 86400_000));
    }
    const at = opens.filter((d): d is Date => Boolean(d)).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    if (at && at > now) return { locked: true, reason: `${fmt.format(at)} tarihinde açılacak.`, availableAt: at };
    const missing = lesson.prerequisites.filter((p) => !completed.has(p.requiredLessonId));
    if (missing.length) return { locked: true, reason: `Önce tamamlayın: ${missing.map((m) => m.required.title).join(', ')}.`, availableAt: null };
    return { locked: false, reason: null, availableAt: null };
  }

  /** Recomputes progress % over required, published lessons; marks the enrollment completed at 100 %. */
  async recomputeProgress(enrollmentId: string): Promise<number> {
    const e = await this.prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    const required = await this.prisma.lesson.findMany({ where: { status: 'PUBLISHED', isRequired: true, module: { programId: e.programId } }, select: { id: true } });
    const done = required.length
      ? await this.prisma.lessonProgress.count({ where: { enrollmentId, status: 'COMPLETED', lessonId: { in: required.map((r) => r.id) } } })
      : 0;
    const pct = required.length ? Math.floor((done / required.length) * 100) : 0;
    await this.prisma.enrollment.update({
      where: { id: enrollmentId },
      data: { progressPct: pct, ...(pct === 100 && e.status === 'ACTIVE' ? { status: 'COMPLETED', completedAt: new Date() } : {}) },
    });
    return pct;
  }

  async enrollmentById(id: string) {
    const e = await this.prisma.enrollment.findUnique({ where: { id } });
    if (!e) throw AppException.notFound('Kayıt bulunamadı.');
    return e;
  }

  /** The learner-facing certificate of an enrollment (revoked ones are hidden). */
  async certificateOf(enrollmentId: string) {
    return this.prisma.certificate.findFirst({ where: { enrollmentId, revokedAt: null }, select: { id: true, serial: true, programTitle: true, issuedAt: true, hours: true } });
  }
}
