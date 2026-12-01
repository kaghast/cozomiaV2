import { Alert } from '@cozomia/ui';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { GoogleButton, OrDivider } from '@/components/auth/google-button';
import { LoginForm } from '@/components/auth/login-form';
import { authProviders, GOOGLE_ERRORS } from '@/lib/auth-providers';

export const metadata: Metadata = { title: 'Giriş', robots: { index: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; hata?: string }>;
}) {
  const t = await getTranslations('auth');
  const { next, hata } = await searchParams;
  // Only same-site relative paths are accepted as redirect targets (no open redirect).
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  const { google } = await authProviders();
  const error = hata ? GOOGLE_ERRORS[hata] : undefined;
  return (
    <>
      <AuthHeading icon="login" title={t('loginTitle')} lead={t('loginLead')} />
      <div className="grid gap-5">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <LoginForm
          next={safeNext}
          alternative={
            google ? (
              <>
                <GoogleButton next={safeNext} label="Google ile giriş yap" />
                <OrDivider />
              </>
            ) : null
          }
        />
      </div>
    </>
  );
}
