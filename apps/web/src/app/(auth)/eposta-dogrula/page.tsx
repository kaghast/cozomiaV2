import { Alert } from '@cozomia/ui';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { VerifyEmail } from '@/components/auth/verify-email';

export const metadata: Metadata = { title: 'E-posta doğrulama', robots: { index: false }, referrer: 'no-referrer' };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const t = await getTranslations('auth');
  const { token } = await searchParams;
  return (
    <>
      <AuthHeading icon="verify" title={t('verifyTitle')} />
      {token ? <VerifyEmail token={token} /> : <Alert tone="danger">{t('missingToken')}</Alert>}
    </>
  );
}
