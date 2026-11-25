'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type NavLink } from '@/lib/cms';

export function MobileNav({ links }: { links: NavLink[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  if (!links.length) return null;
  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? 'Menüyü kapat' : 'Menüyü aç'}
        onClick={() => setOpen((o) => !o)}
        className="grid size-9 place-items-center rounded-md hover:bg-sunken"
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {open ? (
        <nav id="mobile-nav" aria-label="Ana menü" className="absolute inset-x-0 top-16 z-30 border-b border-line bg-paper px-6 py-4 shadow-md">
          <ul className="grid gap-1">
            {links.map((l) => (
              <li key={l.href + l.label}>
                <Link
                  href={l.href}
                  target={l.openInNewTab ? '_blank' : undefined}
                  rel={l.external ? 'noopener noreferrer' : undefined}
                  className="block rounded-md px-2 py-2.5 text-lg"
                  aria-current={pathname === l.href ? 'page' : undefined}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
