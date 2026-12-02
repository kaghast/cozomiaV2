'use client';

import { Bell, CalendarDays, GraduationCap, LayoutDashboard, LifeBuoy, Lock, Package, ShieldCheck, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { LogoutButton } from '@/components/logout-button';

const ITEMS = [
  { href: '/hesabim', label: 'Hesabım', Icon: UserRound, exact: true },
  { href: '/hesabim/egitimlerim', label: 'Eğitimlerim', Icon: GraduationCap },
  { href: '/hesabim/takvim', label: 'Takvim', Icon: CalendarDays },
  { href: '/hesabim/siparisler', label: 'Siparişlerim', Icon: Package },
  { href: '/hesabim/taleplerim', label: 'Taleplerim', Icon: LifeBuoy },
  { href: '/hesabim/bildirimler', label: 'Bildirimler', Icon: Bell },
  { href: '/hesabim/guvenlik', label: 'Güvenlik', Icon: ShieldCheck },
  { href: '/hesabim/gizlilik', label: 'Gizlilik', Icon: Lock },
];

/**
 * Learner portal navigation: a sticky left column on desktop, a horizontally scrolling row of
 * pills above the content on small screens.
 */
export function PortalSidebar({ name, adminLabel }: { name: string; adminLabel: string | null }) {
  const pathname = usePathname();
  const listRef = useRef<HTMLUListElement>(null);
  // Small screens: keep the current section visible in the scrolling row.
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    current.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [pathname]);
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  const linkClass = (active: boolean) =>
    `flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
      active ? 'bg-ink text-paper shadow-sm' : 'text-ink hover:bg-sunken'
    }`;
  return (
    <aside className="min-w-0 lg:sticky lg:top-[calc(var(--cz-header-h)+1.5rem)] lg:self-start">
      <p className="mb-3 hidden px-3 text-xs tracking-[0.14em] text-muted lg:block">{name}</p>
      <nav aria-label="Hesap menüsü">
        <ul ref={listRef} className="-mx-6 flex gap-1.5 overflow-x-auto scroll-px-6 px-6 pb-1 after:w-px after:flex-none after:content-[''] [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0">
          {ITEMS.map(({ href, label, Icon, exact }) => {
            const active = isActive(href, exact);
            return (
              <li key={href}>
                <Link href={href} aria-current={active ? 'page' : undefined} className={linkClass(active)}>
                  <Icon className="size-4 flex-none" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
          {adminLabel ? (
            <li className="lg:mt-3 lg:border-t lg:border-line lg:pt-3">
              <Link href="/yonetim" className={linkClass(false)}>
                <LayoutDashboard className="size-4 flex-none" aria-hidden />
                {adminLabel}
              </Link>
            </li>
          ) : null}
        </ul>
        <div className="mt-3 hidden border-t border-line pt-3 lg:block">
          <LogoutButton />
        </div>
      </nav>
    </aside>
  );
}
