import { z } from 'zod';

/** Customer requests (Hesabım → Taleplerim, ADR-057): a form type with a thread and a rating. */
export const REQUEST_FORM_KEY = 'support-request';

export const REQUEST_STATUSES = ['AWAITING_REPLY', 'ANSWERED', 'RESOLVED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  AWAITING_REPLY: 'Cevap bekliyor',
  ANSWERED: 'Cevaplandı',
  RESOLVED: 'Çözüldü',
};

export const requestCreateSchema = z.object({
  subject: z.string().trim().min(3, 'Konu en az 3 karakter olmalı.').max(200),
  message: z.string().trim().min(10, 'Talebiniz en az 10 karakter olmalı.').max(5000),
});
export type RequestCreateInput = z.input<typeof requestCreateSchema>;

/** A message in the thread (customer follow-up or staff reply). */
export const requestReplySchema = z.object({
  body: z.string().trim().min(1, 'Mesajınızı yazın.').max(5000),
});

/** The customer closes the request and rates the answer. */
export const requestResolveSchema = z.object({
  rating: z.coerce
    .number()
    .int()
    .min(1, 'Yanıtı 1–5 arasında puanlayın.')
    .max(5, 'Yanıtı 1–5 arasında puanlayın.'),
  comment: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

/** Staff: mark answered (e.g. answered by phone) or back to awaiting a reply. */
export const requestStatusSchema = z.object({ status: z.enum(['AWAITING_REPLY', 'ANSWERED']) });
