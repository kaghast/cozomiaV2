import { z } from 'zod';

/** 6-digit authenticator code; spaces are tolerated ("123 456"). */
export const totpCodeSchema = z
  .string({ error: 'Doğrulama kodu gerekli.' })
  .transform((v) => v.replace(/\s+/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'Uygulamadaki 6 haneli kodu girin.'));

/** Recovery code, e.g. "k7qm-2x9d" — case and dashes are ignored. */
export const recoveryCodeSchema = z
  .string()
  .transform((v) => v.toLowerCase().replace(/[^a-z0-9]/g, ''))
  .pipe(z.string().regex(/^[a-z0-9]{10}$/, 'Kurtarma kodu geçersiz.'));

export const mfaLoginSchema = z
  .object({
    challengeToken: z.string().min(32).max(128),
    code: totpCodeSchema.optional(),
    recoveryCode: recoveryCodeSchema.optional(),
  })
  .refine((v) => Boolean(v.code) !== Boolean(v.recoveryCode), { message: 'Doğrulama kodu veya kurtarma kodu girin.', path: ['code'] });
export type MfaLoginInput = z.input<typeof mfaLoginSchema>;

export const mfaEnableSchema = z.object({ code: totpCodeSchema });

export const mfaDisableSchema = z.object({
  password: z.string({ error: 'Şifre gerekli.' }).min(1, 'Şifre gerekli.').max(128),
  code: totpCodeSchema,
});

export const mfaCodeSchema = z.object({ code: totpCodeSchema });

export const DATA_REQUEST_TYPES = ['EXPORT', 'ERASURE', 'CORRECTION', 'OTHER'] as const;
export const DATA_REQUEST_STATUSES = ['RECEIVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'] as const;
export type DataRequestType = (typeof DATA_REQUEST_TYPES)[number];
export type DataRequestStatus = (typeof DATA_REQUEST_STATUSES)[number];

/** Requests that are answered within 30 days (KVKK Art. 13/2). */
export const DATA_REQUEST_DAYS = 30;

export const dataRequestCreateSchema = z
  .object({
    type: z.enum(DATA_REQUEST_TYPES),
    details: z.string().trim().max(2000).optional(),
    /** Erasure must be confirmed with the account password. */
    password: z.string().max(128).optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.type === 'CORRECTION' || v.type === 'OTHER') && !v.details)
      ctx.addIssue({ code: 'custom', path: ['details'], message: 'Talebinizi kısaca açıklayın.' });
    if (v.type === 'ERASURE' && !v.password)
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Onay için şifrenizi girin.' });
  });
export type DataRequestCreateInput = z.input<typeof dataRequestCreateSchema>;

export const dataRequestListQuerySchema = z.object({
  status: z.enum(DATA_REQUEST_STATUSES).optional(),
  type: z.enum(DATA_REQUEST_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const dataRequestUpdateSchema = z
  .object({
    status: z.enum(['IN_PROGRESS', 'COMPLETED', 'REJECTED']),
    resolution: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.status === 'IN_PROGRESS' || Boolean(v.resolution), {
    message: 'Kişiye iletilecek yanıtı yazın.',
    path: ['resolution'],
  });

/** Staff executes an erasure request: the account is anonymized (financial records stay, KVKK Art. 7 / VUK 253). */
export const dataRequestEraseSchema = z.object({
  confirm: z.literal('ANONIMLESTIR', { error: 'Onaylamak için ANONIMLESTIR yazın.' }),
  resolution: z.string().trim().max(2000).optional(),
});

/** Staff records a request received outside the portal (e-mail, letter, KEP). */
export const dataRequestAdminCreateSchema = z.object({
  email: z.email('Geçerli bir e-posta adresi girin.').max(254),
  type: z.enum(DATA_REQUEST_TYPES),
  details: z.string().trim().max(2000).optional(),
});
