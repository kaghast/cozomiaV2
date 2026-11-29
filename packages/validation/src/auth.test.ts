import { describe, expect, it } from 'vitest';
import { loginSchema, passwordSchema, registerSchema } from './auth.js';

describe('auth schemas', () => {
  it('normalizes email to lowercase and trims', () => {
    const r = loginSchema.parse({ email: '  Ayse@Example.COM ', password: 'x' });
    expect(r.email).toBe('ayse@example.com');
  });

  it('rejects weak passwords', () => {
    expect(passwordSchema.safeParse('short1').success).toBe(false);
    expect(passwordSchema.safeParse('onlyletterslong').success).toBe(false);
    expect(passwordSchema.safeParse('1234567890').success).toBe(false);
    expect(passwordSchema.safeParse('güçlüŞifre2026').success).toBe(true);
  });

  it('requires privacy notice acceptance and defaults marketing consent to false', () => {
    const base = { firstName: 'Ayşe', lastName: 'Yılmaz', email: 'a@b.co', password: 'parola12345', phone: '0532 682 07 17' };
    expect(registerSchema.safeParse({ ...base, acceptPrivacyNotice: false }).success).toBe(false);
    const ok = registerSchema.parse({ ...base, acceptPrivacyNotice: true });
    expect(ok.marketingEmailConsent).toBe(false);
  });
});
