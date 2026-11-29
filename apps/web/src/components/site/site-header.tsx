'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CartLink } from '@/components/commerce/cart-view';
import { AccountMenu } from '@/components/site/account-menu';
import { Icon } from '@/components/site/icon';
import { Logo } from '@/components/wordmark';
import { type NavLink } from '@/lib/cms';

/**
 * Active when the path is the link or below it ("/egitimler/x" keeps "Eğitimler" active); "/" only
 * on the home page. In-page section links ("/#iletisim") never mark a page as current.
 */
export function isActive(pathname: string, href: string) {
  if (/^https?:|^mailto:|^tel:|#/.test(href)) return false;
  const path = href.split('#')[0]!.split('?')[0]!;
  if (!path) return false;
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`);
}

function NavA({ link, className, onClick }: { link: NavLink; className?: string; onClick?: () => void }) {
  const pathname = usePathname();
  return (
    <Link
      href={link.href}
      target={link.openInNewTab ? '_blank' : undefined}
      rel={link.external ? 'noopener noreferrer' : undefined}
      aria-current={isActive(pathname, link.href) ? 'page' : undefined}
      className={className}
      onClick={onClick}
    >
      {link.label}
    </Link>
  );
}

/**
 * Primary navigation. Sticky (`position: sticky; top: 0`) so it never leaves the screen;
 * every link and button comes from the CMS menus (HEADER, HEADER_CTA; EDUCATION in the mobile menu).
 */
export function SiteHeader({ links, ctas, education }: { links: NavLink[]; ctas: NavLink[]; education: NavLink[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const menu = useRef<HTMLElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (!open) return;
    // The top bar scrolls away; start the menu right under the header wherever it is now.
    if (header.current && menu.current) menu.current.style.top = `${Math.round(header.current.getBoundingClientRect().bottom)}px`;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const extraEducation = education.filter((e) => !links.some((l) => l.href === e.href));

  return (
    <>
      <header ref={header} className={`cz-header${scrolled ? ' is-scrolled' : ''}`}>
        <div className="cz-container">
          <Link href="/" className="cz-logo" aria-label="Cozomia ana sayfa">
            <Logo />
          </Link>
          {links.length ? (
            <nav className="cz-nav" aria-label="Ana menü">
              {links.map((l) => (
                <NavA key={l.href + l.label} link={l} />
              ))}
            </nav>
          ) : null}
          <div className="cz-header-cta">
            <span className="hidden items-center gap-3 sm:flex">
              <CartLink />
              <AccountMenu compact />
            </span>
            {ctas.map((c, i) => (
              <NavA key={c.href + c.label} link={c} className={`cz-btn cz-btn--sm ${i === ctas.length - 1 ? 'cz-btn--red' : 'cz-btn--ghost'}`} />
            ))}
            <button
              ref={btn}
              type="button"
              className="cz-menu-btn"
              aria-expanded={open}
              aria-controls="cz-mobile-menu"
              aria-label={open ? 'Menüyü kapat' : 'Menüyü aç'}
              onClick={() => setOpen((o) => !o)}
            >
              <span />
            </button>
          </div>
        </div>
      </header>
      <nav ref={menu} id="cz-mobile-menu" className={`cz-mobile-menu${open ? ' is-open' : ''}`} aria-label="Mobil menü" aria-hidden={!open} inert={!open}>
        {links.map((l) => (
          <NavA key={l.href + l.label} link={l} onClick={() => setOpen(false)} />
        ))}
        {extraEducation.length ? (
          <>
            <p className="cz-label mt-8 mb-1 text-accent">Eğitimler</p>
            {extraEducation.map((l) => (
              <NavA key={l.href + l.label} link={l} onClick={() => setOpen(false)} />
            ))}
          </>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-4 sm:hidden">
          <CartLink />
          <AccountMenu compact />
        </div>
        {ctas.map((c, i) => (
          <NavA key={c.href + c.label} link={c} className={`cz-btn ${i === ctas.length - 1 ? 'cz-btn--red' : 'cz-btn--ghost'}`} onClick={() => setOpen(false)} />
        ))}
      </nav>
    </>
  );
}

/** Secondary (education) navigation: sticks right under the primary header. Hash links get scroll-spy. */
export function SubNav({ title, titleHref, links, cta, label = 'Eğitim menüsü' }: { title: string; titleHref?: string; links: { label: string; href: string }[]; cta?: { label: string; href: string } | null; label?: string }) {
  const pathname = usePathname();
  const [current, setCurrent] = useState<string | null>(null);
  const hashes = links.filter((l) => l.href.startsWith('#')).map((l) => l.href.slice(1));
  const key = hashes.join(',');

  useEffect(() => {
    if (!key) return;
    const els = key
      .split(',')
      .map((id) => document.getElementById(id))
      .filter((e): e is HTMLElement => Boolean(e));
    if (!els.length || !('IntersectionObserver' in window)) return;
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) visible.set(en.target.id, en.isIntersecting);
        setCurrent(els.find((e) => visible.get(e.id))?.id ?? null);
      },
      { rootMargin: '-140px 0px -55% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [key]);

  const titleEl = (
    <>
      <span className="cz-dot-red" />
      <span className="cz-label">{title}</span>
    </>
  );
  return (
    <nav className="cz-subnav" aria-label={label}>
      <div className="cz-container">
        {titleHref ? (
          <Link href={titleHref} className="cz-subnav__title">
            {titleEl}
          </Link>
        ) : (
          <span className="cz-subnav__title">{titleEl}</span>
        )}
        {links.length ? <span className="cz-subnav__sep" aria-hidden="true" /> : null}
        <div className="cz-subnav__list">
          {links.map((l) => {
            const active = l.href.startsWith('#') ? current === l.href.slice(1) : pathname === l.href;
            return (
              <Link key={l.href + l.label} href={l.href} className="cz-subnav__link" aria-current={active ? (l.href.startsWith('#') ? 'location' : 'page') : undefined}>
                {l.label}
              </Link>
            );
          })}
        </div>
        {cta ? (
          <Link href={cta.href} className="cz-btn cz-btn--red cz-btn--sm hidden md:inline-flex" style={{ ['--btn-h' as string]: '36px' }}>
            {cta.label} <Icon name="arrow" size="xs" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

/** Layout-level education subnav: shown on the programme index and on pages linked from the EDUCATION menu. */
export function EducationSubNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  if (pathname.startsWith('/egitimler/')) return null; // programme pages render their own section subnav
  const onEducationPage = pathname === '/egitimler' || links.some((l) => !l.external && l.href.split('#')[0] === pathname && pathname !== '/');
  if (!onEducationPage || !links.length) return null;
  return <SubNav title="Eğitimler" titleHref="/egitimler" links={links} />;
}

/** Scroll reveal + card pointer light, re-applied after each client navigation. */
export function SiteEffects() {
  const pathname = usePathname();
  useEffect(() => {
    const doc = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)'));
    // Anything already on screen is shown immediately (no flash), the rest animates in.
    const vh = window.innerHeight;
    for (const el of els) if (el.getBoundingClientRect().top < vh) el.classList.add('is-in');
    doc.classList.add('cz-js');
    let io: IntersectionObserver | null = null;
    if (!reduce && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(
        (entries) => {
          for (const en of entries)
            if (en.isIntersecting) {
              en.target.classList.add('is-in');
              io?.unobserve(en.target);
            }
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
      );
      els.filter((e) => !e.classList.contains('is-in')).forEach((e) => io!.observe(e));
    } else els.forEach((e) => e.classList.add('is-in'));
    // Content rendered later (client state, streamed sections) is never left hidden.
    const mo = new MutationObserver((muts) => {
      for (const m of muts)
        m.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          const found = n.matches('[data-reveal]') ? [n] : Array.from(n.querySelectorAll<HTMLElement>('[data-reveal]'));
          found.forEach((e) => (io ? io.observe(e) : e.classList.add('is-in')));
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const cards = fine && !reduce ? Array.from(document.querySelectorAll<HTMLElement>('.cz-card--hover')) : [];
    const move = (e: PointerEvent) => {
      const c = e.currentTarget as HTMLElement;
      const r = c.getBoundingClientRect();
      c.style.setProperty('--mx', `${e.clientX - r.left}px`);
      c.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    cards.forEach((c) => c.addEventListener('pointermove', move));
    return () => {
      io?.disconnect();
      mo.disconnect();
      cards.forEach((c) => c.removeEventListener('pointermove', move));
    };
  }, [pathname]);
  return null;
}
