import { type AssessmentInput, type TemplateInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { type Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService } from '../system/index.js';
import { CertificatesService } from './certificates.service.js';
import { LearnerService } from './learner.service.js';
import { LmsAccess } from './lms-access.js';
import { isScorable, missingRequired, scoreAttempt, type ScoreQuestion } from './scoring.js';

/** Seconds of grace after a time limit before answers are refused. */
const GRACE_S = 30;

const templateInclude = { questions: { orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' } } } } } satisfies Prisma.AssessmentTemplateInclude;
type TemplateFull = Prisma.AssessmentTemplateGetPayload<{ include: typeof templateInclude }>;

/**
 * Assessment engine (DATABASE §7, ADR-032): reusable versioned templates; assessments place a
 * template in a program with a purpose (pre-test, lesson quiz, post-test, satisfaction);
 * attempts are auto-scored where possible and finished by staff otherwise.
 */
@Injectable()
export class AssessmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LmsAccess,
    private readonly learner: LearnerService,
    private readonly certificates: CertificatesService,
    private readonly audit: AuditService,
  ) {}

  /* ───────────── templates ───────────── */

  async templates(q: { q?: string }) {
    const rows = await this.prisma.assessmentTemplate.findMany({
      where: { archivedAt: null, ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}) },
      orderBy: [{ updatedAt: 'desc' }],
      include: { _count: { select: { questions: true, assessments: true } } },
    });
    const locked = await this.lockedIds(rows.map((r) => r.id));
    // Show only the newest version of each family.
    const latest = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const root = r.rootId ?? r.id;
      const cur = latest.get(root);
      if (!cur || r.version > cur.version) latest.set(root, r);
    }
    return [...latest.values()].map((r) => ({ ...r, isLocked: locked.has(r.id) }));
  }

  async template(id: string) {
    const t = await this.prisma.assessmentTemplate.findUnique({ where: { id }, include: templateInclude });
    if (!t) throw AppException.notFound('Şablon bulunamadı.');
    return { ...t, isLocked: (await this.lockedIds([id])).has(id) };
  }

  async createTemplate(input: TemplateInput, actorId: string, base?: { rootId: string; version: number }) {
    const t = await this.prisma.assessmentTemplate.create({
      data: { title: input.title, description: input.description, createdById: actorId, ...(base ? { rootId: base.rootId, version: base.version } : {}), questions: { create: this.questionRows(input) } },
    });
    await this.audit.record({ actorUserId: actorId, action: 'assessments.template.create', entityType: 'assessment_template', entityId: t.id, after: { title: input.title, version: t.version } });
    return this.template(t.id);
  }

  /** Edits in place while unused; a template with attempts is locked (a new version is needed). */
  async updateTemplate(id: string, input: TemplateInput, actorId: string) {
    const t = await this.template(id);
    if (t.isLocked) throw AppException.conflict('Bu şablonla yapılmış denemeler var; düzenlemek için yeni sürüm oluşturun.');
    await this.prisma.$transaction(async (tx) => {
      await tx.assessmentQuestion.deleteMany({ where: { templateId: id } });
      await tx.assessmentTemplate.update({ where: { id }, data: { title: input.title, description: input.description, questions: { create: this.questionRows(input) } } });
    });
    await this.audit.record({ actorUserId: actorId, action: 'assessments.template.update', entityType: 'assessment_template', entityId: id, after: { title: input.title } });
    return this.template(id);
  }

  /** Copies a (locked) template as version + 1; assessments keep pointing at the version they used. */
  async newVersion(id: string, actorId: string) {
    const t = await this.template(id);
    const root = t.rootId ?? t.id;
    const last = await this.prisma.assessmentTemplate.aggregate({ where: { OR: [{ id: root }, { rootId: root }] }, _max: { version: true } });
    return this.createTemplate(this.toInput(t), actorId, { rootId: root, version: (last._max.version ?? 1) + 1 });
  }

  async archiveTemplate(id: string, actorId: string) {
    await this.prisma.assessmentTemplate.update({ where: { id }, data: { archivedAt: new Date() } });
    await this.audit.record({ actorUserId: actorId, action: 'assessments.template.archive', entityType: 'assessment_template', entityId: id });
  }

  /* ───────────── assessments (per program) ───────────── */

  async assessments(programId: string) {
    const rows = await this.prisma.assessment.findMany({
      where: { programId },
      orderBy: [{ purpose: 'asc' }, { createdAt: 'asc' }],
      include: {
        template: { select: { id: true, title: true, version: true } },
        cohort: { select: { id: true, name: true } },
        lesson: { select: { id: true, title: true } },
        _count: { select: { attempts: { where: { status: { not: 'IN_PROGRESS' } } } } },
      },
    });
    const pending = await this.prisma.assessmentAttempt.groupBy({ by: ['assessmentId'], where: { status: 'SUBMITTED', assessment: { programId } }, _count: true });
    return rows.map((r) => ({ ...r, timeLimitMinutes: r.timeLimitS ? Math.round(r.timeLimitS / 60) : null, pendingGrading: pending.find((p) => p.assessmentId === r.id)?._count ?? 0 }));
  }

  async createAssessment(programId: string, input: AssessmentInput, actorId: string) {
    await this.assertPlacement(programId, input);
    const { timeLimitMinutes, ...data } = input;
    const a = await this.prisma.assessment.create({ data: { ...data, programId, timeLimitS: timeLimitMinutes ? timeLimitMinutes * 60 : null } });
    await this.audit.record({ actorUserId: actorId, action: 'assessments.assessment.create', entityType: 'assessment', entityId: a.id, after: input });
    return a;
  }

  async updateAssessment(id: string, programId: string, input: AssessmentInput, actorId: string) {
    const before = await this.prisma.assessment.findFirst({ where: { id, programId } });
    if (!before) throw AppException.notFound('Değerlendirme bulunamadı.');
    const attempts = await this.prisma.assessmentAttempt.count({ where: { assessmentId: id } });
    if (attempts && (before.templateId !== input.templateId || before.purpose !== input.purpose)) throw AppException.conflict('Denemesi olan değerlendirmenin şablonu ve amacı değiştirilemez.');
    await this.assertPlacement(programId, input);
    const { timeLimitMinutes, ...data } = input;
    const a = await this.prisma.assessment.update({ where: { id }, data: { ...data, timeLimitS: timeLimitMinutes ? timeLimitMinutes * 60 : null } });
    await this.audit.record({ actorUserId: actorId, action: 'assessments.assessment.update', entityType: 'assessment', entityId: id, after: input });
    return a;
  }

  async deleteAssessment(id: string, programId: string, actorId: string) {
    const a = await this.prisma.assessment.findFirst({ where: { id, programId } });
    if (!a) throw AppException.notFound('Değerlendirme bulunamadı.');
    if (await this.prisma.assessmentAttempt.count({ where: { assessmentId: id } })) throw AppException.conflict('Denemesi olan değerlendirme silinemez; yayından kaldırın.');
    await this.prisma.assessment.delete({ where: { id } });
    await this.audit.record({ actorUserId: actorId, action: 'assessments.assessment.delete', entityType: 'assessment', entityId: id });
  }

  /* ───────────── learner ───────────── */

  /** Published assessments visible to the learner in a program (status, attempts, results). */
  async forLearner(user: AuthUser, programId: string) {
    const enrollment = await this.access.enrollment(user.id, programId);
    if (!enrollment) throw AppException.forbidden('Bu programa kayıtlı değilsiniz.');
    const now = new Date();
    const rows = await this.prisma.assessment.findMany({
      where: { programId, isPublished: true, OR: [{ cohortId: null }, { cohortId: enrollment.cohortId }] },
      orderBy: [{ purpose: 'asc' }, { createdAt: 'asc' }],
      include: { attempts: { where: { enrollmentId: enrollment.id }, orderBy: { attemptNo: 'desc' } }, lesson: { select: { id: true, title: true } } },
    });
    return rows.map((a) => {
      const done = a.attempts.filter((x) => x.status !== 'IN_PROGRESS');
      const inProgress = a.attempts.find((x) => x.status === 'IN_PROGRESS');
      const open = (!a.opensAt || a.opensAt <= now) && (!a.closesAt || a.closesAt > now);
      const showScore = this.resultsVisible(a, now);
      const best = done.filter((x) => x.scorePct !== null).sort((x, y) => (y.scorePct ?? 0) - (x.scorePct ?? 0))[0];
      return {
        id: a.id,
        title: a.title,
        purpose: a.purpose,
        lesson: a.lesson,
        opensAt: a.opensAt,
        closesAt: a.closesAt,
        isRequired: a.isRequired,
        timeLimitMinutes: a.timeLimitS ? Math.round(a.timeLimitS / 60) : null,
        maxAttempts: a.maxAttempts,
        attemptsUsed: done.length,
        open,
        canStart: open && (Boolean(inProgress) || done.length < a.maxAttempts),
        inProgress: Boolean(inProgress),
        lastStatus: done[0]?.status ?? null,
        bestScorePct: showScore ? (best?.scorePct ?? null) : null,
        passed: showScore ? (best?.passed ?? null) : null,
      };
    });
  }

  /** Starts (or resumes) an attempt. Questions are sent without the correct answers. */
  async start(user: AuthUser, assessmentId: string) {
    const { assessment, enrollment } = await this.learnerContext(user, assessmentId);
    const now = new Date();
    if ((assessment.opensAt && assessment.opensAt > now) || (assessment.closesAt && assessment.closesAt <= now)) throw AppException.conflict('Bu değerlendirme şu anda açık değil.');
    let attempt = await this.prisma.assessmentAttempt.findFirst({ where: { assessmentId, enrollmentId: enrollment.id, status: 'IN_PROGRESS' } });
    if (attempt && this.expired(attempt, assessment.timeLimitS, now)) {
      await this.finish(attempt.id);
      attempt = null;
    }
    if (!attempt) {
      const used = await this.prisma.assessmentAttempt.count({ where: { assessmentId, enrollmentId: enrollment.id } });
      if (used >= assessment.maxAttempts) throw AppException.conflict('Deneme hakkınız doldu.');
      try {
        attempt = await this.prisma.assessmentAttempt.create({ data: { assessmentId, enrollmentId: enrollment.id, attemptNo: used + 1 } });
      } catch (err) {
        if ((err as { code?: string }).code !== 'P2002') throw err;
        attempt = await this.prisma.assessmentAttempt.findFirstOrThrow({ where: { assessmentId, enrollmentId: enrollment.id, status: 'IN_PROGRESS' } });
      }
    }
    return this.attemptView(attempt.id, user.id);
  }

  async saveAnswers(user: AuthUser, attemptId: string, answers: { questionId: string; optionIds: string[]; text?: string | null; numberValue?: number | null }[]) {
    const attempt = await this.ownAttempt(user, attemptId);
    if (attempt.status !== 'IN_PROGRESS') throw AppException.conflict('Bu deneme gönderildi.');
    if (this.expired(attempt, attempt.assessment.timeLimitS, new Date(), GRACE_S)) {
      await this.finish(attemptId);
      throw AppException.conflict('Süre doldu; yanıtlarınız gönderildi.');
    }
    const questions = await this.prisma.assessmentQuestion.findMany({ where: { templateId: attempt.assessment.templateId }, include: { options: { select: { id: true } } } });
    const byId = new Map(questions.map((q) => [q.id, q]));
    for (const a of answers) {
      const q = byId.get(a.questionId);
      if (!q) throw AppException.badRequest('VALIDATION_FAILED', 'Soru bu değerlendirmeye ait değil.');
      const valid = new Set(q.options.map((o) => o.id));
      if (a.optionIds.some((o) => !valid.has(o))) throw AppException.badRequest('VALIDATION_FAILED', 'Geçersiz seçenek.');
      if ((q.type === 'SINGLE' || q.type === 'TRUE_FALSE') && a.optionIds.length > 1) throw AppException.badRequest('VALIDATION_FAILED', 'Bu soruda tek seçenek işaretlenebilir.');
      const max = (q.config as { max?: number } | null)?.max ?? 5;
      if ((q.type === 'RATING' || q.type === 'LIKERT') && a.numberValue != null && (a.numberValue < 1 || a.numberValue > max)) throw AppException.badRequest('VALIDATION_FAILED', 'Geçersiz puan.');
    }
    await this.prisma.$transaction(
      answers.map((a) =>
        this.prisma.assessmentAnswer.upsert({
          where: { attemptId_questionId: { attemptId, questionId: a.questionId } },
          create: { attemptId, questionId: a.questionId, optionIds: a.optionIds, text: a.text ?? null, numberValue: a.numberValue ?? null },
          update: { optionIds: a.optionIds, text: a.text ?? null, numberValue: a.numberValue ?? null },
        }),
      ),
    );
    return { saved: answers.length };
  }

  async submit(user: AuthUser, attemptId: string) {
    const attempt = await this.ownAttempt(user, attemptId);
    if (attempt.status !== 'IN_PROGRESS') return this.attemptView(attemptId, user.id);
    const timedOut = this.expired(attempt, attempt.assessment.timeLimitS, new Date(), GRACE_S);
    if (!timedOut) {
      const questions = await this.prisma.assessmentQuestion.findMany({ where: { templateId: attempt.assessment.templateId }, select: { id: true, type: true, required: true, prompt: true } });
      const answers = await this.prisma.assessmentAnswer.findMany({ where: { attemptId } });
      const missing = missingRequired(questions, answers);
      if (missing.length) {
        throw new AppException('VALIDATION_FAILED', `${missing.length} zorunlu soru yanıtlanmadı.`, 422, missing.map((id) => ({ path: `answers.${id}`, message: 'Bu soru zorunlu.' })));
      }
    }
    await this.finish(attemptId);
    return this.attemptView(attemptId, user.id);
  }

  /** Scores the attempt; GRADED when nothing needs a human, else SUBMITTED for staff. */
  private async finish(attemptId: string) {
    const attempt = await this.prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { assessment: true, answers: true } });
    if (attempt.status !== 'IN_PROGRESS') return;
    const questions = await this.questionsFor(attempt.assessment.templateId);
    const totals = scoreAttempt(questions, attempt.answers);
    await this.prisma.$transaction([
      ...totals.scored
        .filter((s) => attempt.answers.some((a) => a.questionId === s.questionId))
        .map((s) => this.prisma.assessmentAnswer.update({ where: { attemptId_questionId: { attemptId, questionId: s.questionId } }, data: { score: s.score } })),
      this.prisma.assessmentAttempt.update({
        where: { id: attemptId },
        data: { submittedAt: new Date(), autoScore: totals.autoScore, maxScore: totals.maxScore, ...(totals.pending ? { status: 'SUBMITTED' } : this.finalFields(totals.autoScore, 0, totals.maxScore, attempt.assessment.passScore)) },
      }),
    ]);
    if (!totals.pending) await this.afterGraded(attemptId);
  }

  /* ───────────── staff grading ───────────── */

  async attempts(programId: string, q: { status?: string; assessmentId?: string }) {
    const rows = await this.prisma.assessmentAttempt.findMany({
      where: { assessment: { programId }, status: q.status ? (q.status as 'SUBMITTED') : { not: 'IN_PROGRESS' }, ...(q.assessmentId ? { assessmentId: q.assessmentId } : {}) },
      orderBy: { submittedAt: 'asc' },
      include: { assessment: { select: { id: true, title: true, purpose: true, isAnonymous: true } }, enrollment: { select: { user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } } } } },
    });
    return rows.map(({ enrollment, ...a }) => ({
      ...a,
      learner: a.assessment.isAnonymous ? null : { email: enrollment.user.email, name: `${enrollment.user.profile?.firstName ?? ''} ${enrollment.user.profile?.lastName ?? ''}`.trim() },
    }));
  }

  async attemptForStaff(id: string, programId: string) {
    const a = await this.prisma.assessmentAttempt.findFirst({ where: { id, assessment: { programId } }, include: { assessment: true, answers: true, enrollment: { select: { user: { select: { email: true } } } } } });
    if (!a) throw AppException.notFound('Deneme bulunamadı.');
    const t = await this.template(a.assessment.templateId);
    const { enrollment, ...rest } = a;
    return { ...rest, learnerEmail: a.assessment.isAnonymous ? null : enrollment.user.email, questions: t.questions };
  }

  async gradeAttempt(id: string, programId: string, grades: { questionId: string; score: number }[], actor: AuthUser) {
    const a = await this.prisma.assessmentAttempt.findFirst({ where: { id, assessment: { programId } }, include: { assessment: true, answers: true } });
    if (!a) throw AppException.notFound('Deneme bulunamadı.');
    if (a.status === 'IN_PROGRESS') throw AppException.conflict('Deneme henüz gönderilmedi.');
    const questions = await this.questionsFor(a.assessment.templateId);
    const qById = new Map(questions.map((q) => [q.id, q]));
    for (const g of grades) {
      const q = qById.get(g.questionId);
      if (!q || !isScorable(q)) throw AppException.badRequest('VALIDATION_FAILED', 'Bu soru notlanamaz.');
      if (g.score > q.points) throw AppException.badRequest('VALIDATION_FAILED', `Puan en fazla ${q.points} olabilir.`);
    }
    await this.prisma.$transaction(
      grades.map((g) =>
        this.prisma.assessmentAnswer.upsert({
          where: { attemptId_questionId: { attemptId: id, questionId: g.questionId } },
          create: { attemptId: id, questionId: g.questionId, score: g.score, gradedById: actor.id },
          update: { score: g.score, gradedById: actor.id },
        }),
      ),
    );
    const answers = await this.prisma.assessmentAnswer.findMany({ where: { attemptId: id } });
    const scorable = questions.filter(isScorable);
    const ungraded = scorable.filter((q) => answers.find((x) => x.questionId === q.id)?.score == null && answers.some((x) => x.questionId === q.id));
    const total = answers.reduce((s, x) => s + (x.score ?? 0), 0);
    const maxScore = scorable.reduce((s, q) => s + q.points, 0);
    const auto = a.autoScore ?? 0;
    await this.prisma.assessmentAttempt.update({
      where: { id },
      data: ungraded.length ? { manualScore: total - auto } : this.finalFields(auto, total - auto, maxScore, a.assessment.passScore),
    });
    await this.audit.record({ actorUserId: actor.id, action: 'assessments.attempt.grade', entityType: 'assessment_attempt', entityId: id, after: { grades } });
    if (!ungraded.length) await this.afterGraded(id);
    return this.attemptForStaff(id, programId);
  }

  /* ───────────── reports ───────────── */

  /** Pre/post comparison per learner and per learning outcome (satisfaction is never mixed in). */
  async prePostReport(programId: string, cohortId?: string) {
    const attempts = await this.prisma.assessmentAttempt.findMany({
      where: { status: 'GRADED', assessment: { programId, purpose: { in: ['PRE_TEST', 'POST_TEST'] } }, ...(cohortId ? { enrollment: { cohortId } } : {}) },
      orderBy: { attemptNo: 'asc' },
      include: {
        assessment: { select: { purpose: true, templateId: true } },
        answers: { include: { question: { select: { outcomeTag: true, pairKey: true, points: true, prompt: true } } } },
        enrollment: { select: { id: true, user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } } } },
      },
    });
    // First graded pre-test vs best graded post-test per learner.
    const people = new Map<string, { name: string; email: string; pre: number | null; post: number | null }>();
    const outcome = new Map<string, { pre: number[]; post: number[] }>();
    const seenPre = new Set<string>();
    for (const a of attempts) {
      const key = a.enrollment.id;
      const p = people.get(key) ?? { name: `${a.enrollment.user.profile?.firstName ?? ''} ${a.enrollment.user.profile?.lastName ?? ''}`.trim(), email: a.enrollment.user.email, pre: null, post: null };
      const isPre = a.assessment.purpose === 'PRE_TEST';
      if (isPre && seenPre.has(key)) continue;
      if (isPre) {
        seenPre.add(key);
        p.pre = a.scorePct;
      } else p.post = Math.max(p.post ?? -1, a.scorePct ?? -1);
      people.set(key, p);
      for (const ans of a.answers) {
        const tag = ans.question.outcomeTag ?? ans.question.pairKey;
        if (!tag || ans.score == null || !ans.question.points) continue;
        const o = outcome.get(tag) ?? { pre: [], post: [] };
        (isPre ? o.pre : o.post).push((ans.score / ans.question.points) * 100);
        outcome.set(tag, o);
      }
    }
    const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
    const learners = [...people.values()].map((p) => ({ ...p, post: p.post === -1 ? null : p.post, delta: p.pre !== null && p.post !== null && p.post !== -1 ? Math.round((p.post - p.pre) * 10) / 10 : null }));
    const paired = learners.filter((l) => l.delta !== null);
    return {
      summary: { learners: learners.length, paired: paired.length, preAvg: avg(learners.flatMap((l) => (l.pre !== null ? [l.pre] : []))), postAvg: avg(learners.flatMap((l) => (l.post !== null ? [l.post] : []))), deltaAvg: avg(paired.map((l) => l.delta!)) },
      learners,
      outcomes: [...outcome.entries()].map(([tag, o]) => ({ tag, preAvg: avg(o.pre), postAvg: avg(o.post), delta: avg(o.pre) !== null && avg(o.post) !== null ? Math.round((avg(o.post)! - avg(o.pre)!) * 10) / 10 : null })).sort((a, b) => a.tag.localeCompare(b.tag, 'tr')),
    };
  }

  /** Satisfaction survey results: averages, distributions and comments (anonymous when configured). */
  async satisfactionReport(assessmentId: string, programId: string) {
    const a = await this.prisma.assessment.findFirst({ where: { id: assessmentId, programId, purpose: 'SATISFACTION' } });
    if (!a) throw AppException.notFound('Anket bulunamadı.');
    const t = await this.template(a.templateId);
    const attempts = await this.prisma.assessmentAttempt.findMany({ where: { assessmentId, status: { not: 'IN_PROGRESS' } }, include: { answers: true, enrollment: { select: { user: { select: { email: true } } } } } });
    const questions = t.questions.map((q) => {
      const ans = attempts.flatMap((x) => x.answers.filter((y) => y.questionId === q.id).map((y) => ({ ...y, email: a.isAnonymous ? null : x.enrollment.user.email })));
      if (q.type === 'RATING' || q.type === 'LIKERT') {
        const vals = ans.flatMap((x) => (x.numberValue != null ? [x.numberValue] : []));
        const max = (q.config as { max?: number } | null)?.max ?? 5;
        return { id: q.id, prompt: q.prompt, type: q.type, responses: vals.length, average: vals.length ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100 : null, max, distribution: Array.from({ length: max }, (_, i) => vals.filter((v) => v === i + 1).length) };
      }
      if (q.type === 'SINGLE' || q.type === 'MULTI' || q.type === 'TRUE_FALSE') {
        return { id: q.id, prompt: q.prompt, type: q.type, responses: ans.length, options: q.options.map((o) => ({ label: o.label, count: ans.filter((x) => x.optionIds.includes(o.id)).length })) };
      }
      return { id: q.id, prompt: q.prompt, type: q.type, responses: ans.filter((x) => x.text?.trim()).length, comments: ans.flatMap((x) => (x.text?.trim() ? [{ text: x.text.trim(), email: x.email }] : [])) };
    });
    return { assessment: { id: a.id, title: a.title, isAnonymous: a.isAnonymous }, respondents: attempts.length, questions };
  }

  /* ───────────── helpers ───────────── */

  private finalFields(auto: number, manual: number, max: number, passScore: number | null) {
    const final = auto + manual;
    const pct = max > 0 ? Math.round((final / max) * 1000) / 10 : null;
    return { status: 'GRADED' as const, manualScore: manual, finalScore: final, scorePct: pct, passed: passScore !== null && pct !== null ? pct >= passScore : null };
  }

  /** Lesson quizzes complete their lesson when passed (or graded, without a pass mark); certificates re-checked. */
  private async afterGraded(attemptId: string) {
    const a = await this.prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { assessment: true } });
    if (a.assessment.purpose === 'LESSON_QUIZ' && a.assessment.lessonId && a.passed !== false) await this.learner.markCompleted(a.enrollmentId, a.assessment.lessonId);
    else await this.certificates.evaluate(a.enrollmentId);
  }

  private resultsVisible(a: { showResults: string; closesAt: Date | null }, now: Date) {
    return a.showResults === 'IMMEDIATE' || (a.showResults === 'AFTER_CLOSE' && Boolean(a.closesAt && a.closesAt <= now));
  }

  private expired(attempt: { startedAt: Date }, limitS: number | null, now: Date, grace = 0) {
    return Boolean(limitS && now.getTime() > attempt.startedAt.getTime() + (limitS + grace) * 1000);
  }

  private async learnerContext(user: AuthUser, assessmentId: string) {
    const assessment = await this.prisma.assessment.findUnique({ where: { id: assessmentId } });
    if (!assessment || !assessment.isPublished) throw AppException.notFound('Değerlendirme bulunamadı.');
    const enrollment = await this.access.enrollment(user.id, assessment.programId);
    if (!enrollment || (assessment.cohortId && assessment.cohortId !== enrollment.cohortId)) throw AppException.forbidden('Bu değerlendirmeye erişiminiz yok.');
    if (assessment.lessonId) {
      const view = await this.learner.lessonView(user, assessment.lessonId);
      if (view.locked) throw AppException.forbidden(view.reason ?? 'Bu ders henüz açık değil.');
    }
    return { assessment, enrollment };
  }

  private async ownAttempt(user: AuthUser, attemptId: string) {
    const a = await this.prisma.assessmentAttempt.findFirst({ where: { id: attemptId, enrollment: { userId: user.id } }, include: { assessment: true } });
    if (!a) throw AppException.notFound('Deneme bulunamadı.');
    return a;
  }

  /** Learner view: questions without answers while in progress; results only as configured. */
  async attemptView(attemptId: string, userId: string) {
    const a = await this.prisma.assessmentAttempt.findFirstOrThrow({ where: { id: attemptId, enrollment: { userId } }, include: { assessment: true, answers: true } });
    const t = await this.template(a.assessment.templateId);
    const now = new Date();
    const reveal = a.status === 'GRADED' && this.resultsVisible(a.assessment, now);
    return {
      id: a.id,
      status: a.status,
      attemptNo: a.attemptNo,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      deadline: a.assessment.timeLimitS ? new Date(a.startedAt.getTime() + a.assessment.timeLimitS * 1000) : null,
      assessment: { id: a.assessment.id, title: a.assessment.title, purpose: a.assessment.purpose, programId: a.assessment.programId, maxAttempts: a.assessment.maxAttempts, passScore: a.assessment.passScore },
      result: reveal ? { scorePct: a.scorePct, finalScore: a.finalScore, maxScore: a.maxScore, passed: a.passed } : null,
      questions: t.questions.map((q) => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        required: q.required,
        points: q.points,
        scale: q.type === 'RATING' || q.type === 'LIKERT' ? q.config : null,
        options: q.options.map((o) => ({ id: o.id, label: o.label, ...(reveal ? { isCorrect: o.isCorrect } : {}) })),
        answer: a.answers.find((x) => x.questionId === q.id) ? { ...a.answers.find((x) => x.questionId === q.id)!, score: reveal ? a.answers.find((x) => x.questionId === q.id)!.score : undefined } : null,
      })),
    };
  }

  private async questionsFor(templateId: string): Promise<ScoreQuestion[]> {
    return (await this.prisma.assessmentQuestion.findMany({ where: { templateId }, include: { options: true } })).map((q) => ({ id: q.id, type: q.type, points: q.points, required: q.required, config: q.config, options: q.options }));
  }

  private async lockedIds(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const rows = await this.prisma.assessment.findMany({ where: { templateId: { in: ids }, attempts: { some: {} } }, select: { templateId: true } });
    return new Set(rows.map((r) => r.templateId));
  }

  private questionRows(input: TemplateInput) {
    return input.questions.map((q, i) => ({
      position: i,
      type: q.type,
      prompt: q.prompt,
      required: q.required,
      points: q.points,
      config: (q.config ?? undefined) as Prisma.InputJsonValue | undefined,
      outcomeTag: q.outcomeTag,
      pairKey: q.pairKey,
      options: { create: q.options.map((o, j) => ({ position: j, label: o.label, isCorrect: o.isCorrect })) },
    }));
  }

  private toInput(t: TemplateFull): TemplateInput {
    return {
      title: t.title,
      description: t.description,
      questions: t.questions.map((q) => ({
        type: q.type,
        prompt: q.prompt,
        required: q.required,
        points: q.points,
        outcomeTag: q.outcomeTag,
        pairKey: q.pairKey,
        options: q.options.map((o) => ({ label: o.label, isCorrect: o.isCorrect })),
        config: (q.config as Record<string, unknown> | null) ?? null,
        scaleMax: undefined,
        acceptedAnswers: undefined,
      })),
    } as TemplateInput;
  }

  private async assertPlacement(programId: string, input: AssessmentInput) {
    const t = await this.prisma.assessmentTemplate.findUnique({ where: { id: input.templateId } });
    if (!t || t.archivedAt) throw AppException.badRequest('VALIDATION_FAILED', 'Şablon bulunamadı.');
    if (input.cohortId && !(await this.prisma.programCohort.count({ where: { id: input.cohortId, programId } }))) throw AppException.badRequest('VALIDATION_FAILED', 'Dönem bu programa ait değil.');
    if (input.lessonId && !(await this.prisma.lesson.count({ where: { id: input.lessonId, module: { programId } } }))) throw AppException.badRequest('VALIDATION_FAILED', 'Ders bu programa ait değil.');
  }
}
