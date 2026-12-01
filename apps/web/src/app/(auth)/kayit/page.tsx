import { type Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { GoogleButton, OrDivider } from '@/components/auth/google-button';
import { RegisterForm } from '@/components/auth/register-form';
import { ResendVerification } from '@/components/auth/resend-verification';
import { authProviders } from '@/lib/auth-providers';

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
  const { google } = await authProviders();
  return (
    <>
      <AuthHeading icon="register" title={t('registerTitle')} lead={t('registerLead')} />
      <div className="grid gap-5">
        {google ? (
          <>
            <div className="grid gap-2">
              <GoogleButton label="Google ile kayıt ol" />
              {/* On this path, continuing with Google is the privacy-notice acknowledgement (ADR-053). */}
              <p className="text-center text-xs leading-relaxed text-muted">
                Google ile devam ederek{' '}
                <Link href="/kvkk-aydinlatma-metni" target="_blank" className="underline underline-offset-4">
                  Aydınlatma Metni
                </Link>
                ’ni okuduğunuzu ve kişisel verilerinizin hesabınızın oluşturulması amacıyla işleneceğini anladığınızı
                onaylamış olursunuz.
              </p>
            </div>
            <OrDivider />
          </>
        ) : null}
        <RegisterForm />
      </div>
    </>
  );
}
