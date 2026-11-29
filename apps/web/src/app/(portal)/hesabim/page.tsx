import { Alert, Button } from '@cozomia/ui';
import Link from 'next/link';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProfileCard } from '@/components/account/account-cards';
import { getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Hesabım', robots: { index: false } };

/**
 * Account overview: profile; password, 2FA and sessions live on /hesabim/guvenlik. Courses, calendar, payments etc.
 * appear here as their modules ship (no placeholder widgets).
 */
export default async function AccountPage() {
  const [t, me] = await Promise.all([getTranslations('account'), getMe()]);
  if (!me) return null;
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 text-muted">{t('lead')}</p>
      </div>
      {!me.emailVerified ? <Alert tone="warning">{t('emailUnverified')}</Alert> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileCard me={me} />
        <div className="grid content-start gap-3 rounded-lg border border-line bg-surface p-6">
          <h2 className="text-lg font-medium">Güvenlik ve gizlilik</h2>
          <p className="text-sm text-muted">
            İki adımlı doğrulama {me.mfaEnabled ? 'açık' : 'kapalı'}. Şifrenizi, açık oturumlarınızı ve kişisel veri taleplerinizi yönetin.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/hesabim/guvenlik">Güvenlik</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/hesabim/gizlilik">Kişisel verilerim</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
