import { type Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignupTracker } from '@/components/auth/signup-tracker';
import { getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Giriş', robots: { index: false } };

/** Landing after "Sign in with Google": the session cookies are set; pick where to go. */
export default async function AfterSocialLogin({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; yeni?: string }>;
}) {
  const { next, yeni } = await searchParams;
  const me = await getMe();
  if (!me) redirect('/giris?hata=google-failed');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  const dest = safeNext ?? (me.isStaff ? '/yonetim' : '/hesabim');
  if (!yeni) redirect(dest);
  // New account: count the sign-up (respects the visitor's consent), then continue.
  return <SignupTracker to={dest} />;
}
