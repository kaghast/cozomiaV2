import { Alert } from '@cozomia/ui';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { ResetPasswordForm } from '@/components/auth/password-forms';

export const metadata: Metadata = { title: 'Şifre sıfırlama', robots: { index: false }, referrer: 'no-referrer' };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const t = await getTranslations('auth');
  const { token } = await searchParams;
  return (
    <>
      <AuthHeading icon="reset" title={t('resetTitle')} />
      {token ? <ResetPasswordForm token={token} /> : <Alert tone="danger">{t('missingToken')}</Alert>}
    </>
  );
}
