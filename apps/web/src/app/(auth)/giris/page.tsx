import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = { title: 'Giriş', robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const t = await getTranslations('auth');
  const { next } = await searchParams;
  // Only same-site relative paths are accepted as redirect targets (no open redirect).
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  return (
    <>
      <AuthHeading icon="login" title={t('loginTitle')} lead={t('loginLead')} />
      <LoginForm next={safeNext} />
    </>
  );
}
