import { z } from 'zod';
import { uuidSchema } from './common.js';
import { richTextSchema, safeHrefSchema } from './rich-text.js';

/** Phase 4B: assignments, assessment engine, certificates. */

const optDate = z
  .union([z.null(), z.literal(''), z.coerce.date()])
  .optional()
  .transform((v) => (v instanceof Date ? v : null));
const optInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max).optional().nullable().transform((v) => (v === undefined ? null : v));

/* ───────────── assignments ───────────── */

export const SUBMISSION_TYPES = ['TEXT', 'LINK', 'FILE'] as const;

export const assignmentUpsertSchema = z
  .object({
    lessonId: uuidSchema,
    title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
    instructions: richTextSchema.optional().nullable(),
    dueAt: optDate,
    dueAfterDays: optInt(0, 3650),
    maxScore: z.coerce.number().int().min(1).max(1000).default(100),
    passScore: optInt(0, 1000),
    allowLate: z.boolean().default(true),
    submissionTypes: z.array(z.enum(SUBMISSION_TYPES)).min(1, 'En az bir teslim türü seçin.').max(3).default(['TEXT']),
    maxAttempts: z.coerce.number().int().min(1).max(20).default(3),
  })
  .refine((a) => a.passScore === null || a.passScore <= a.maxScore, { path: ['passScore'], message: 'Geçme notu en yüksek puanı aşamaz.' });
export type AssignmentInput = z.output<typeof assignmentUpsertSchema>;

/** Text/link part of a submission (the file comes as multipart). */
export const submissionSchema = z.object({
  text: z.string().trim().max(20000).optional().transform((v) => v || null),
  link: z.union([z.literal(''), safeHrefSchema]).optional().transform((v) => v || null),
});

export const gradeSubmissionSchema = z.object({
  /** GRADED (final) or RETURNED (learner should resubmit). */
  status: z.enum(['GRADED', 'RETURNED']),
  score: z.coerce.number().int().min(0).max(1000).optional().nullable(),
  feedback: z.string().trim().max(5000).optional().nullable().transform((v) => v || null),
});

/* ───────────── templates ───────────── */

export const QUESTION_TYPES = ['SINGLE', 'MULTI', 'TRUE_FALSE', 'SHORT_TEXT', 'LONG_TEXT', 'RATING', 'LIKERT'] as const;
export const QUESTION_TYPE_LABELS: Record<(typeof QUESTION_TYPES)[number], string> = {
  SINGLE: 'Tek seçim',
  MULTI: 'Çoklu seçim',
  TRUE_FALSE: 'Doğru / yanlış',
  SHORT_TEXT: 'Kısa yanıt',
  LONG_TEXT: 'Uzun yanıt (elle notlanır)',
  RATING: 'Puanlama (1–5/1–10)',
  LIKERT: 'Katılım ölçeği',
};
export const LIKERT_LABELS = ['Kesinlikle katılmıyorum', 'Katılmıyorum', 'Kararsızım', 'Katılıyorum', 'Kesinlikle katılıyorum'];

const questionSchema = z
  .object({
    id: uuidSchema.optional(),
    type: z.enum(QUESTION_TYPES),
    prompt: z.string().trim().min(1, 'Soru metni gerekli.').max(2000),
    required: z.boolean().default(true),
    points: z.coerce.number().int().min(0).max(100).default(1),
    outcomeTag: z.string().trim().max(80).optional().nullable().transform((v) => v || null),
    pairKey: z.string().trim().max(80).optional().nullable().transform((v) => v || null),
    options: z.array(z.object({ label: z.string().trim().min(1, 'Seçenek metni gerekli.').max(500), isCorrect: z.boolean().default(false) })).max(20).default([]),
    /** RATING: scale max (5 or 10). SHORT_TEXT: accepted answers. */
    scaleMax: z.coerce.number().int().min(2).max(10).optional(),
    acceptedAnswers: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  })
  .superRefine((q, ctx) => {
    const choice = q.type === 'SINGLE' || q.type === 'MULTI';
    if (choice && q.options.length < 2) ctx.addIssue({ code: 'custom', path: ['options'], message: 'En az iki seçenek ekleyin.' });
    if (choice && q.points > 0 && !q.options.some((o) => o.isCorrect)) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Doğru seçeneği işaretleyin.' });
    if (q.type === 'SINGLE' && q.options.filter((o) => o.isCorrect).length > 1) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Tek seçimli soruda yalnızca bir doğru seçenek olabilir.' });
    if (q.type === 'TRUE_FALSE' && q.points > 0 && q.options.filter((o) => o.isCorrect).length !== 1) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Doğru ya da Yanlış seçeneğini işaretleyin.' });
  })
  .transform((q) => {
    // Rating scales are never scored; true/false always has exactly the two options.
    const unscored = q.type === 'RATING' || q.type === 'LIKERT';
    const options =
      q.type === 'TRUE_FALSE'
        ? [
            { label: 'Doğru', isCorrect: q.options.find((o) => o.label === 'Doğru')?.isCorrect ?? q.options[0]?.isCorrect ?? false },
            { label: 'Yanlış', isCorrect: q.options.find((o) => o.label === 'Yanlış')?.isCorrect ?? q.options[1]?.isCorrect ?? false },
          ]
        : q.type === 'SINGLE' || q.type === 'MULTI'
          ? q.options
          : [];
    const config = q.type === 'RATING' ? { min: 1, max: q.scaleMax ?? 5 } : q.type === 'LIKERT' ? { min: 1, max: 5, labels: LIKERT_LABELS } : q.type === 'SHORT_TEXT' && q.acceptedAnswers?.length ? { acceptedAnswers: q.acceptedAnswers } : null;
    return { ...q, points: unscored ? 0 : q.points, options, config };
  });

export const templateUpsertSchema = z.object({
  title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
  description: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
  questions: z.array(questionSchema).min(1, 'En az bir soru ekleyin.').max(200),
});
export type TemplateInput = z.output<typeof templateUpsertSchema>;

/* ───────────── assessments ───────────── */

export const ASSESSMENT_PURPOSES = ['PRE_TEST', 'LESSON_QUIZ', 'POST_TEST', 'SATISFACTION'] as const;
export const PURPOSE_LABELS: Record<(typeof ASSESSMENT_PURPOSES)[number], string> = {
  PRE_TEST: 'Ön test',
  LESSON_QUIZ: 'Ders testi',
  POST_TEST: 'Son test',
  SATISFACTION: 'Memnuniyet anketi',
};

export const assessmentUpsertSchema = z
  .object({
    templateId: uuidSchema,
    purpose: z.enum(ASSESSMENT_PURPOSES),
    title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
    cohortId: uuidSchema.optional().nullable(),
    lessonId: uuidSchema.optional().nullable(),
    opensAt: optDate,
    closesAt: optDate,
    isRequired: z.boolean().default(true),
    maxAttempts: z.coerce.number().int().min(1).max(20).default(1),
    timeLimitMinutes: optInt(1, 600),
    passScore: optInt(0, 100),
    showResults: z.enum(['IMMEDIATE', 'AFTER_CLOSE', 'NEVER']).default('IMMEDIATE'),
    isAnonymous: z.boolean().default(false),
    isPublished: z.boolean().default(false),
  })
  .refine((a) => !a.opensAt || !a.closesAt || a.closesAt > a.opensAt, { path: ['closesAt'], message: 'Kapanış açılıştan sonra olmalı.' })
  .refine((a) => a.purpose !== 'LESSON_QUIZ' || a.lessonId, { path: ['lessonId'], message: 'Ders testi için bir ders seçin.' })
  // Satisfaction never feeds learning scores; anonymity only makes sense there.
  .transform((a) => ({ ...a, isAnonymous: a.purpose === 'SATISFACTION' ? a.isAnonymous : false, passScore: a.purpose === 'SATISFACTION' ? null : a.passScore }));
export type AssessmentInput = z.output<typeof assessmentUpsertSchema>;

export const answerSaveSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: uuidSchema,
        optionIds: z.array(uuidSchema).max(20).default([]),
        text: z.string().max(10000).optional().nullable(),
        numberValue: z.coerce.number().int().min(0).max(10).optional().nullable(),
      }),
    )
    .max(200),
});

export const gradeAnswersSchema = z.object({
  grades: z.array(z.object({ questionId: uuidSchema, score: z.coerce.number().min(0).max(100) })).min(1).max(200),
});

/* ───────────── certificates ───────────── */

export const certificateSettingsSchema = z.object({
  certificateEnabled: z.boolean(),
  minProgressPct: z.coerce.number().int().min(0).max(100).default(100),
  minPostTestPct: optInt(0, 100),
  minAttendancePct: optInt(0, 100),
  certificateHours: optInt(1, 10000),
});

export const certificateRevokeSchema = z.object({ reason: z.string().trim().min(3, 'Neden gerekli.').max(300) });

export const certificateSerialSchema = z.string().regex(/^CZ-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
