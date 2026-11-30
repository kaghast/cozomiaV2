import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { RegisterForm } from '@/components/auth/register-form';
import { ResendVerification } from '@/components/auth/resend-verification';

export const metadata: Metadata = { title: 'Kayıt ol', robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ dogrulama?: string }> }) {
  const t = await getTranslations('auth');
  const { dogrulama } = await searchParams;
  if (dogrulama) {
    return (
      <>
        <AuthHeading icon="verify" title={t('registerDoneTitle')} lead={t('notVerifiedHelp')} />
        <ResendVerification email={dogrulama} />
      </>
    );
  }
  return (
    <>
      <AuthHeading icon="register" title={t('registerTitle')} lead={t('registerLead')} />
      <RegisterForm />
    </>
  );
}
