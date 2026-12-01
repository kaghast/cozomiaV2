import 'server-only';
import { API_INTERNAL_URL } from './env';

/** Social sign-in providers the API has credentials for (cached briefly; off on any error). */
export async function authProviders(): Promise<{ google: boolean }> {
  try {
    const res = await fetch(`${API_INTERNAL_URL}/api/v1/auth/oauth/providers`, {
      headers: { accept: 'application/json' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { google: false };
    const body = (await res.json()) as { data?: { google?: boolean } };
    return { google: body.data?.google === true };
  } catch {
    return { google: false };
  }
}

/** Messages for `/giris?hata=google-<reason>` (set by the API's Google callback). */
export const GOOGLE_ERRORS: Record<string, string> = {
  'google-cancelled': 'Google ile giriş iptal edildi.',
  'google-expired': 'Google ile giriş yarıda kaldı veya süresi doldu. Lütfen tekrar deneyin.',
  'google-failed':
    'Google ile giriş şu anda tamamlanamadı. Lütfen tekrar deneyin ya da e-posta ve şifrenizle giriş yapın.',
  'google-unverified': 'Google hesabınızın e-posta adresi doğrulanmamış. Lütfen e-posta ve şifreyle kayıt olun.',
  'google-suspended': 'Hesabınız askıya alınmış. Lütfen bizimle iletişime geçin.',
  'google-unavailable': 'Google ile giriş şu anda kullanılamıyor. Lütfen e-posta ve şifrenizle devam edin.',
};
