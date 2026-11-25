import { PASSWORD_MIN_LENGTH } from '@cozomia/shared';
import { z } from 'zod';

/**
 * Auth schemas — shared by web forms (React Hook Form resolver) and API request validation.
 * Messages are Turkish because they are shown to end users.
 */

export const emailSchema = z
  .string({ error: 'E-posta adresi gerekli.' })
  .trim()
  .toLowerCase()
  .max(254, 'E-posta adresi çok uzun.')
  .pipe(z.email({ error: 'Geçerli bir e-posta adresi girin.' }));

export const passwordSchema = z
  .string({ error: 'Şifre gerekli.' })
  .min(PASSWORD_MIN_LENGTH, `Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı.`)
  .max(128, 'Şifre en fazla 128 karakter olabilir.')
  .refine((v) => /[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(v) && /\d/.test(v), {
    message: 'Şifre en az bir harf ve bir rakam içermeli.',
  });

const nameSchema = (label: string) =>
  z
    .string({ error: `${label} gerekli.` })
    .trim()
    .min(1, `${label} gerekli.`)
    .max(80, `${label} en fazla 80 karakter olabilir.`);

export const registerSchema = z.object({
  firstName: nameSchema('Ad'),
  lastName: nameSchema('Soyad'),
  email: emailSchema,
  password: passwordSchema,
  /** KVKK: the user confirms reading the privacy notice (aydınlatma metni). Not marketing consent. */
  acceptPrivacyNotice: z.literal(true, { error: 'Aydınlatma metnini onaylamanız gerekiyor.' }),
  /** Optional, separate explicit consent for marketing e-mails. Never pre-ticked. */
  marketingEmailConsent: z.boolean().default(false),
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: 'Şifre gerekli.' }).min(1, 'Şifre gerekli.').max(128),
});
export type LoginInput = z.input<typeof loginSchema>;

export const refreshSchema = z.object({
  /** Only used by native clients; web sends the refresh token as an HttpOnly cookie. */
  refreshToken: z.string().min(32).max(512).optional(),
});
export type RefreshInput = z.input<typeof refreshSchema>;

export const verifyEmailSchema = z.object({ token: z.string().min(32).max(512) });
export type VerifyEmailInput = z.input<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({ email: emailSchema });

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.input<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(32).max(512),
  password: passwordSchema,
});
export type ResetPasswordInput = z.input<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Mevcut şifre gerekli.').max(128),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  firstName: nameSchema('Ad').optional(),
  lastName: nameSchema('Soyad').optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, 'Telefon numarasını uluslararası biçimde girin (ör. +905551112233).')
    .nullable()
    .optional(),
});
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;
