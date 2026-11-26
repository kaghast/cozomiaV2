import { NotificationsService } from '../communication/notifications.service.js';
import { type AssignmentInput } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { type Prisma } from '@cozomia/database';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService } from '../system/index.js';
import { MATERIAL_MAX_MB, sniffMaterial } from './curriculum.service.js';
import { LearnerService } from './learner.service.js';
import { LmsAccess } from './lms-access.js';
import { gradedMail } from './lms.mails.js';

type Upload = { buffer: Buffer; originalname: string; size: number } | undefined;

/** Assignments, learner submissions (text / link / private file) and instructor grading. */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LmsAccess,
    private readonly learner: LearnerService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /* ───────────── staff ───────────── */

  async list(programId: string) {
    return this.prisma.assignment.findMany({
      where: { lesson: { module: { programId } } },
      orderBy: { createdAt: 'asc' },
      include: { lesson: { select: { id: true, title: true } }, _count: { select: { submissions: { where: { status: 'SUBMITTED' } } } } },
    });
  }

  async create(programId: string, input: AssignmentInput, actorId: string) {
    await this.assertLesson(programId, input.lessonId);
    const a = await this.prisma.assignment.create({ data: { ...input, instructions: (input.instructions ?? undefined) as Prisma.InputJsonValue | undefined } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.assignment.create', entityType: 'assignment', entityId: a.id, after: { title: input.title } });
    return a;
  }

  async update(id: string, programId: string, input: AssignmentInput, actorId: string) {
    await this.assertLesson(programId, input.lessonId);
    await this.get(id, programId);
    const a = await this.prisma.assignment.update({ where: { id }, data: { ...input, instructions: (input.instructions ?? undefined) as Prisma.InputJsonValue | undefined } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.assignment.update', entityType: 'assignment', entityId: id, after: { title: input.title } });
    return a;
  }

  async remove(id: string, programId: string, actorId: string) {
    await this.get(id, programId);
    if (await this.prisma.submission.count({ where: { assignmentId: id } })) throw AppException.conflict('Teslim edilmiş ödev silinemez.');
    await this.prisma.assignment.delete({ where: { id } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.assignment.delete', entityType: 'assignment', entityId: id });
  }

  /** Grading queue (latest submission per learner and assignment). */
  async submissions(programId: string, status?: 'SUBMITTED' | 'RETURNED' | 'GRADED') {
    const rows = await this.prisma.submission.findMany({
      where: { assignment: { lesson: { module: { programId } } }, ...(status ? { status } : {}) },
      orderBy: { submittedAt: 'asc' },
      include: {
        assignment: { select: { id: true, title: true, maxScore: true, passScore: true } },
        enrollment: { select: { id: true, user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } } } },
      },
    });
    return rows.map(({ fileKey, enrollment, ...s }) => ({
      ...s,
      hasFile: Boolean(fileKey),
      learner: { enrollmentId: enrollment.id, email: enrollment.user.email, name: `${enrollment.user.profile?.firstName ?? ''} ${enrollment.user.profile?.lastName ?? ''}`.trim() },
    }));
  }

  async grade(id: string, programId: string, input: { status: 'GRADED' | 'RETURNED'; score?: number | null; feedback: string | null }, actor: AuthUser) {
    const s = await this.prisma.submission.findFirst({
      where: { id, assignment: { lesson: { module: { programId } } } },
      include: { assignment: { include: { lesson: { select: { id: true, module: { select: { programId: true, program: { select: { title: true } } } } } } } }, enrollment: { include: { user: { select: { email: true } } } } },
    });
    if (!s) throw AppException.notFound('Teslim bulunamadı.');
    if (input.status === 'GRADED' && (input.score === null || input.score === undefined)) throw AppException.badRequest('VALIDATION_FAILED', 'Puan gerekli.');
    if (input.score !== null && input.score !== undefined && input.score > s.assignment.maxScore) throw AppException.badRequest('VALIDATION_FAILED', `Puan en fazla ${s.assignment.maxScore} olabilir.`);
    const updated = await this.prisma.submission.update({
      where: { id },
      data: { status: input.status, score: input.status === 'GRADED' ? input.score : null, feedback: input.feedback, gradedById: actor.id, gradedAt: new Date() },
    });
    await this.audit.record({ actorUserId: actor.id, action: 'lms.submission.grade', entityType: 'submission', entityId: id, after: input });
    // A passed (or simply graded, when no pass mark) assignment completes its lesson.
    const passed = input.status === 'GRADED' && (s.assignment.passScore === null || (input.score ?? 0) >= s.assignment.passScore);
    if (passed) await this.learner.markCompleted(s.enrollmentId, s.assignment.lesson.id);
    const lessonPath = `/hesabim/egitimlerim/${programId}/${s.assignment.lesson.id}`;
    await this.notifications.notify({
      userId: s.enrollment.userId,
      event: 'LMS_GRADED',
      title: input.status === 'GRADED' ? `Ödeviniz değerlendirildi: ${s.assignment.title}` : `Ödeviniz düzeltme için geri gönderildi: ${s.assignment.title}`,
      body: input.status === 'GRADED' && input.score != null ? `Puan: ${input.score}/${s.assignment.maxScore}` : (input.feedback ?? null),
      link: lessonPath,
      mail: gradedMail(s.enrollment.user.email, { title: s.assignment.title, program: s.assignment.lesson.module.program.title, status: input.status, score: input.score ?? null, maxScore: s.assignment.maxScore }, `${this.config.WEB_ORIGIN}${lessonPath}`),
    });
    return updated;
  }

  async staffFile(id: string, programId: string) {
    const s = await this.prisma.submission.findFirst({ where: { id, assignment: { lesson: { module: { programId } } } } });
    if (!s?.fileKey) throw AppException.notFound('Dosya bulunamadı.');
    return this.file(s);
  }

  /* ───────────── learner ───────────── */

  /** Assignments of a lesson with the learner's submissions and due state. */
  async forLesson(user: AuthUser, lessonId: string) {
    const view = await this.learner.lessonView(user, lessonId);
    if (view.locked) return [];
    const enrollment = await this.access.enrollment(user.id, view.programId);
    const rows = await this.prisma.assignment.findMany({
      where: { lessonId },
      orderBy: { createdAt: 'asc' },
      include: { submissions: enrollment ? { where: { enrollmentId: enrollment.id }, orderBy: { attemptNo: 'desc' } } : { take: 0 } },
    });
    return rows.map((a) => {
      const due = this.dueAt(a, enrollment?.activatedAt ?? null);
      const latest = a.submissions[0];
      const canSubmit = Boolean(enrollment) && a.submissions.length < a.maxAttempts && (!latest || latest.status === 'RETURNED') && (a.allowLate || !due || due > new Date());
      return {
        id: a.id,
        title: a.title,
        instructions: a.instructions,
        dueAt: due,
        maxScore: a.maxScore,
        passScore: a.passScore,
        allowLate: a.allowLate,
        submissionTypes: a.submissionTypes,
        attemptsLeft: Math.max(0, a.maxAttempts - a.submissions.length),
        canSubmit,
        submissions: a.submissions.map(({ fileKey, ...s }) => ({ ...s, hasFile: Boolean(fileKey) })),
      };
    });
  }

  async submit(user: AuthUser, assignmentId: string, input: { text: string | null; link: string | null }, file: Upload) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!a) throw AppException.notFound('Ödev bulunamadı.');
    const view = await this.learner.lessonView(user, a.lessonId);
    if (view.locked) throw AppException.forbidden(view.reason ?? 'Bu ders henüz açık değil.');
    const enrollment = await this.access.enrollment(user.id, view.programId);
    if (!enrollment) throw AppException.forbidden('Ödev teslimi için programa kayıtlı olmalısınız.');

    const types = new Set(a.submissionTypes);
    if (input.text && !types.has('TEXT')) throw AppException.badRequest('VALIDATION_FAILED', 'Bu ödev metin teslimi kabul etmiyor.');
    if (input.link && !types.has('LINK')) throw AppException.badRequest('VALIDATION_FAILED', 'Bu ödev bağlantı teslimi kabul etmiyor.');
    if (file?.buffer?.length && !types.has('FILE')) throw AppException.badRequest('VALIDATION_FAILED', 'Bu ödev dosya teslimi kabul etmiyor.');
    if (!input.text && !input.link && !file?.buffer?.length) throw AppException.badRequest('VALIDATION_FAILED', 'Teslim boş olamaz.');

    const previous = await this.prisma.submission.findMany({ where: { assignmentId, enrollmentId: enrollment.id }, orderBy: { attemptNo: 'desc' } });
    if (previous.length >= a.maxAttempts) throw AppException.conflict('Teslim hakkınız doldu.');
    if (previous[0] && previous[0].status !== 'RETURNED') throw AppException.conflict(previous[0].status === 'GRADED' ? 'Ödeviniz notlandı.' : 'Önceki teslim değerlendiriliyor.');
    const due = this.dueAt(a, enrollment.activatedAt);
    const late = Boolean(due && due < new Date());
    if (late && !a.allowLate) throw AppException.conflict('Teslim süresi doldu.');

    let stored: { fileKey: string; fileName: string; mime: string; size: number } | null = null;
    const id = crypto.randomUUID();
    if (file?.buffer?.length) {
      if (file.size > MATERIAL_MAX_MB * 1024 * 1024) throw AppException.badRequest('VALIDATION_FAILED', `Dosya en fazla ${MATERIAL_MAX_MB} MB olabilir.`);
      const kind = sniffMaterial(file.buffer, file.originalname);
      if (!kind) throw AppException.badRequest('VALIDATION_FAILED', 'Desteklenen dosyalar: PDF, PNG, JPEG, ZIP, Word, Excel, PowerPoint, CSV, TXT.');
      const key = `private/lms/submissions/${assignmentId}/${id}/file.${kind.ext}`;
      await this.storage.put(key, file.buffer, kind.mime);
      stored = { fileKey: key, fileName: file.originalname.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 200) || `dosya.${kind.ext}`, mime: kind.mime, size: file.size };
    }
    try {
      const s = await this.prisma.submission.create({ data: { id, assignmentId, enrollmentId: enrollment.id, attemptNo: (previous[0]?.attemptNo ?? 0) + 1, text: input.text, link: input.link, isLate: late, ...stored } });
      const { fileKey: _k, ...dto } = s;
      return dto;
    } catch (err) {
      if (stored) await this.storage.delete(stored.fileKey).catch(() => undefined);
      if ((err as { code?: string }).code === 'P2002') throw AppException.conflict('Bu teslim zaten alındı.');
      throw err;
    }
  }

  async learnerFile(user: AuthUser, submissionId: string) {
    const s = await this.prisma.submission.findFirst({ where: { id: submissionId, enrollment: { userId: user.id } } });
    if (!s?.fileKey) throw AppException.notFound('Dosya bulunamadı.');
    return this.file(s);
  }

  /* ───────────── helpers ───────────── */

  private dueAt(a: { dueAt: Date | null; dueAfterDays: number | null }, activatedAt: Date | null): Date | null {
    if (a.dueAt) return a.dueAt;
    if (a.dueAfterDays !== null && activatedAt) return new Date(activatedAt.getTime() + a.dueAfterDays * 86400_000);
    return null;
  }

  private async file(s: { fileKey: string | null; fileName: string | null; mime: string | null }) {
    const obj = await this.storage.get(s.fileKey!);
    if (!obj) throw AppException.notFound('Dosya bulunamadı.');
    return { obj, fileName: s.fileName ?? 'dosya', mime: s.mime ?? 'application/octet-stream' };
  }

  private async get(id: string, programId: string) {
    const a = await this.prisma.assignment.findFirst({ where: { id, lesson: { module: { programId } } } });
    if (!a) throw AppException.notFound('Ödev bulunamadı.');
    return a;
  }

  private async assertLesson(programId: string, lessonId: string) {
    if (!(await this.prisma.lesson.count({ where: { id: lessonId, module: { programId } } }))) throw AppException.badRequest('VALIDATION_FAILED', 'Ders bu programa ait değil.');
  }
}
