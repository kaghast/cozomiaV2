'use client';

import { cn } from '@cozomia/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface NavItem {
  href: string;
  label: string;
  group: string | null;
  show: boolean;
}

export function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const groups = new Map<string | null, NavItem[]>();
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);

  return (
    <nav aria-label="Yönetim" className="grid gap-6 px-3 pb-6">
      {[...groups].map(([group, list]) => (
        <div key={group ?? 'root'}>
          {group ? <p className="px-2 pb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">{group}</p> : null}
          <ul className="grid gap-0.5">
            {list.map((item) => {
              const active = item.href === '/yonetim' ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'block rounded-md px-2 py-1.5 text-sm transition-colors',
                      active ? 'bg-sunken font-medium text-ink' : 'text-muted hover:bg-sunken hover:text-ink',
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
