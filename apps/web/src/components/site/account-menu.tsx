'use client';

import { COOKIES, type MeDto } from '@cozomia/shared';
import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';

/**
 * Login state is fetched in the browser so public pages stay statically cacheable.
 * Anonymous visitors (no CSRF cookie = never logged in here) cause no API call at all.
 */
export function AccountMenu() {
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
