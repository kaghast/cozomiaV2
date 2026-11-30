import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { ForgotPasswordForm } from '@/components/auth/password-forms';

export const metadata: Metadata = { title: 'Şifremi unuttum', robots: { index: false } };

export default async function ForgotPasswordPage() {
  const t = await getTranslations('auth');
  return (
    <>
      <AuthHeading icon="forgot" title={t('forgotTitle')} lead={t('forgotLead')} />
      <ForgotPasswordForm />
    </>
  );
}
