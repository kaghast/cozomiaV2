import { z } from 'zod';

export const uuidSchema = z.uuid({ error: 'Geçersiz kimlik.' });

/** Offset pagination for admin tables. */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(200).optional(),
  sort: z
    .string()
    .regex(/^-?[a-zA-Z]+$/)
    .optional(),
});
export type PageQuery = z.output<typeof pageQuerySchema>;
