'use client';

import { COOKIES, type MeDto } from '@cozomia/shared';
import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { api } from '@/lib/api/client';

/**
 * Login state is fetched in the browser so public pages stay statically cacheable.
 * Anonymous visitors (no CSRF cookie = never logged in here) cause no API call at all.
 */
export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const [me, setMe] = useState<MeDto | null | undefined>(undefined);

  useEffect(() => {
    const hasSession = document.cookie.split('; ').some((c) => c.startsWith(`${COOKIES.csrf}=`));
    if (!hasSession) {
      setMe(null);
      return;
    }
    api<{ data: MeDto }>('/me')
      .then((r) => setMe(r.data))
      .catch(() => setMe(null));
  }, []);

  if (compact) {
    // Public site header: a single quiet text link next to the CMS-managed buttons.
    if (me === undefined) return <span className="inline-block w-14" aria-hidden="true" />;
    const cls = 'whitespace-nowrap px-1 text-sm font-medium text-ink hover:text-accent';
    if (!me) return <Link href="/giris" className={cls}>Giriş yap</Link>;
    return (
      <>
        <NotificationBell tone="site" />
        {me.isStaff ? <Link href="/yonetim" className={cls}>Yönetim</Link> : null}
        <Link href="/hesabim" className={cls}>Hesabım</Link>
      </>
    );
  }
  if (me === undefined) return <div className="h-8 w-40" aria-hidden="true" />;
  if (!me) {
    return (
      <>
        <Button asChild variant="ghost" size="sm">
          <Link href="/giris">Giriş yap</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/kayit">Kayıt ol</Link>
        </Button>
      </>
    );
  }
  return (
    <>
      {me.isStaff ? (
        <Button asChild variant="ghost" size="sm">
          <Link href="/yonetim">Yönetim</Link>
        </Button>
      ) : null}
      <Button asChild variant="outline" size="sm">
        <Link href="/hesabim">Hesabım</Link>
      </Button>
    </>
  );
}
