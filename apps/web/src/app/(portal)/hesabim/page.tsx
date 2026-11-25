import { Alert } from '@cozomia/ui';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PasswordCard, ProfileCard, SessionsCard } from '@/components/account/account-cards';
import { getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Hesabım', robots: { index: false } };

/**
 * Phase 0 account page: profile, password and sessions. Courses, calendar, payments etc.
 * appear here as their modules ship (no placeholder widgets).
 */
export default async function AccountPage() {
  const [t, me] = await Promise.all([getTranslations('account'), getMe()]);
  if (!me) return null;
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="font-display text-4xl font-medium">{t('title')}</h1>
        <p className="mt-2 text-muted">{t('lead')}</p>
      </div>
      {!me.emailVerified ? <Alert tone="warning">{t('emailUnverified')}</Alert> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileCard me={me} />
        <PasswordCard />
      </div>
      <SessionsCard />
    </div>
  );
}
