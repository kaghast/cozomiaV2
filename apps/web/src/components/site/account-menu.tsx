'use client';

import { COOKIES, type MeDto } from '@cozomia/shared';
import { Button } from '@cozomia/ui';
import { CircleUserRound, GraduationCap, LayoutDashboard, LogIn, UserPlus } from 'lucide-react';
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
    // Icon + label; the label hides on narrower desktops so the CMS buttons always fit.
    const cls = 'inline-flex items-center gap-1.5 whitespace-nowrap px-1 py-1.5 text-sm font-medium text-ink hover:text-accent';
    const label = 'hidden xl:inline';
    if (!me)
      return (
        <Link href="/giris" className={cls} title="Giriş yap">
          <LogIn className="size-[18px]" strokeWidth={1.8} aria-hidden />
          <span className={label}>Giriş yap</span>
        </Link>
      );
    return (
      <>
        <NotificationBell tone="site" />
        {me.isStaff ? (
          <Link href="/yonetim" className={cls} title="Yönetim" aria-label="Yönetim">
            <LayoutDashboard className="size-[18px]" strokeWidth={1.8} aria-hidden />
            <span className={label}>Yönetim</span>
          </Link>
        ) : null}
        <Link href="/hesabim" className={cls} title="Hesabım" aria-label="Hesabım">
          <CircleUserRound className="size-[18px]" strokeWidth={1.8} aria-hidden />
          <span className={label}>Hesabım</span>
        </Link>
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

function useMe() {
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
  return me;
}

/**
 * Header button group (ADR-038): "Giriş yap | Kayıt ol" for visitors; for signed-in users the
 * bell plus "Hesabım | Yönetim" (staff) or "Hesabım | Eğitimlerim" (learners).
 */
export function HeaderAccount({ block = false }: { block?: boolean }) {
  const me = useMe();
  if (me === undefined) return <span className="cz-btn-group is-loading" aria-hidden="true" />;
  const group = `cz-btn-group${block ? ' is-block' : ''}`;
  if (!me)
    return (
      <div className={group} role="group" aria-label="Hesap">
        <Link href="/giris" className="cz-btn-group__item">
          <LogIn className="size-4" aria-hidden />
          Giriş yap
        </Link>
        <Link href="/kayit" className="cz-btn-group__item is-primary">
          <UserPlus className="size-4" aria-hidden />
          Kayıt ol
        </Link>
      </div>
    );
  return (
    <>
      {block ? null : <NotificationBell tone="site" />}
      <div className={group} role="group" aria-label="Hesap">
        <Link href="/hesabim" className="cz-btn-group__item">
          <CircleUserRound className="size-4" aria-hidden />
          Hesabım
        </Link>
        {me.isStaff ? (
          <Link href="/yonetim" className="cz-btn-group__item is-primary">
            <LayoutDashboard className="size-4" aria-hidden />
            Yönetim
          </Link>
        ) : (
          <Link href="/hesabim/egitimlerim" className="cz-btn-group__item is-primary">
            <GraduationCap className="size-4" aria-hidden />
            Eğitimlerim
          </Link>
        )}
      </div>
    </>
  );
}
