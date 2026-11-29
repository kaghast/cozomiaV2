import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { LogoutButton } from '@/components/logout-button';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { Wordmark } from '@/components/wordmark';
import { getMe } from '@/lib/api/server';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/giris?next=/hesabim');
  const t = await getTranslations('common');
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <Wordmark />
          <nav aria-label="Hesap" className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/hesabim">Hesabım</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/hesabim/egitimlerim">Eğitimlerim</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/hesabim/takvim">Takvim</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/hesabim/siparisler">Siparişlerim</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/hesabim/guvenlik">Güvenlik</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/hesabim/gizlilik">Gizlilik</Link>
            </Button>
            {me.isStaff ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/yonetim">{t('admin')}</Link>
              </Button>
            ) : null}
            <NotificationBell />
            <span className="hidden whitespace-nowrap text-sm text-muted xl:inline">
              {me.firstName} {me.lastName}
            </span>
            <LogoutButton />
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-6 py-10">
        {children}
      </main>
    </div>
  );
}
