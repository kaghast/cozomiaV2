import { z } from 'zod';
import { uuidSchema } from './common.js';
import { parseVideoUrl } from './blocks.js';
import { richTextSchema, safeHrefSchema } from './rich-text.js';

/** LMS (Phase 4A): curriculum, materials, live sessions, announcements, manual enrollment. */

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
/** Empty/null first: `z.coerce.date()` would turn null into 1970. */
const optDate = z
  .union([z.null(), z.literal(''), z.coerce.date()])
  .optional()
  .transform((v) => (v instanceof Date ? v : null));
const optDays = z.coerce.number().int().min(0).max(3650).optional().nullable().transform((v) => (v === undefined ? null : v));

export const LESSON_TYPES = ['VIDEO', 'READING', 'LIVE', 'ASSIGNMENT', 'QUIZ', 'EXTERNAL'] as const;
export const LESSON_TYPE_LABELS: Record<(typeof LESSON_TYPES)[number], string> = {
  VIDEO: 'Video',
  READING: 'Okuma',
  LIVE: 'Canlı ders',
  ASSIGNMENT: 'Ödev',
  QUIZ: 'Test',
  EXTERNAL: 'Dış kaynak',
};

export const moduleUpsertSchema = z.object({
  title: z.string().trim().min(1, 'Modül adı gerekli.').max(200),
  summary: optText(1000),
  availableFrom: optDate,
  availableAfterDays: optDays,
});
export type ModuleUpsertInput = z.output<typeof moduleUpsertSchema>;

export const lessonUpsertSchema = z.object({
  moduleId: uuidSchema,
  title: z.string().trim().min(1, 'Ders adı gerekli.').max(200),
  type: z.enum(LESSON_TYPES).default('READING'),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
  body: richTextSchema.optional().nullable(),
  durationMinutes: z.coerce.number().int().min(1).max(100_000).optional().nullable(),
  access: z.enum(['ENROLLED', 'PREVIEW']).default('ENROLLED'),
  isRequired: z.boolean().default(true),
  availableFrom: optDate,
  availableAfterDays: optDays,
  prerequisiteIds: z.array(uuidSchema).max(50).default([]),
});
export type LessonUpsertInput = z.output<typeof lessonUpsertSchema>;

/** New order of modules, and of lessons inside each module (lessons may move between modules). */
export const curriculumOrderSchema = z.object({
  modules: z
    .array(z.object({ id: uuidSchema, lessonIds: z.array(uuidSchema).max(500) }))
    .max(200),
});

export const materialLinkSchema = z
  .object({
    kind: z.enum(['VIDEO', 'LINK']),
    title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
    url: safeHrefSchema,
  })
  .refine((m) => m.kind !== 'VIDEO' || parseVideoUrl(m.url) !== null, { path: ['url'], message: 'YouTube veya Vimeo bağlantısı girin.' });

export const materialUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  isDownloadable: z.boolean().default(true),
});

export const liveSessionUpsertSchema = z
  .object({
    cohortId: uuidSchema,
    lessonId: uuidSchema.optional().nullable(),
    instructorId: uuidSchema.optional().nullable(),
    title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
    startsAt: z.coerce.date({ error: 'Başlangıç gerekli.' }),
    endsAt: z.coerce.date({ error: 'Bitiş gerekli.' }),
    joinUrl: z.union([z.literal(''), z.null(), z.url({ protocol: /^https$/, error: 'https:// ile başlayan bir toplantı bağlantısı girin.' })]).optional().transform((v) => v || null),
    location: optText(200),
    notes: optText(2000),
    recordingUrl: z.union([z.literal(''), z.null(), z.url({ protocol: /^https$/, error: 'https:// bağlantısı girin.' })]).optional().transform((v) => v || null),
  })
  .refine((s) => s.endsAt > s.startsAt, { path: ['endsAt'], message: 'Bitiş başlangıçtan sonra olmalı.' });
export type LiveSessionInput = z.output<typeof liveSessionUpsertSchema>;

export const liveSessionCancelSchema = z.object({ reason: z.string().trim().min(3, 'İptal nedeni gerekli.').max(300) });

export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as const;
export const ATTENDANCE_LABELS: Record<(typeof ATTENDANCE_STATUSES)[number], string> = { PRESENT: 'Katıldı', LATE: 'Geç kaldı', ABSENT: 'Katılmadı', EXCUSED: 'Mazeretli' };
export const attendanceSchema = z.object({
  records: z.array(z.object({ enrollmentId: uuidSchema, status: z.enum(ATTENDANCE_STATUSES) })).min(1).max(1000),
});

export const announcementSchema = z.object({
  cohortId: uuidSchema.optional().nullable(),
  title: z.string().trim().min(1, 'Başlık gerekli.').max(200),
  body: z.string().trim().min(1, 'Duyuru metni gerekli.').max(5000),
  /** Also e-mail enrolled learners. */
  notify: z.boolean().default(false),
});

export const manualEnrollSchema = z.object({
  email: z.email('Geçerli bir e-posta girin.').transform((v) => v.trim().toLowerCase()),
  cohortId: uuidSchema.optional().nullable(),
  accessExpiresAt: optDate,
});

export const instructorAssignSchema = z.object({ userId: uuidSchema, role: z.enum(['LEAD', 'ASSISTANT']).default('LEAD') });

export const progressUpdateSchema = z.object({
  completed: z.boolean().optional(),
  /** Video position in seconds (resume). */
  positionS: z.coerce.number().int().min(0).max(24 * 3600).optional(),
});
