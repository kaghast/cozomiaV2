'use client';

import { ArrowRight, CalendarDays, ChevronDown, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CartLink } from '@/components/commerce/cart-view';
import { HeaderAccount } from '@/components/site/account-menu';
import { Icon } from '@/components/site/icon';
import { Logo } from '@/components/wordmark';
import { type NavColumn, type NavLink, type NextProgram } from '@/lib/cms';
import { formatDate, formatTl } from '@/lib/commerce-types';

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
 * Primary navigation (ADR-038): logo left, CMS menu centred, cart icon + sign-in/sign-up group
 * right. HEADER items with columns open a content-sized mega menu that slides softly down under
 * the item (hover with a short delay, click, or keyboard; Escape closes). The header stays sticky.
 */
export function SiteHeader({ links, ctas, education, nextProgram = null }: { links: NavLink[]; ctas: NavLink[]; education: NavLink[]; nextProgram?: NextProgram | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mega, setMega] = useState<number | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const menu = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setOpen(false);
    setMega(null);
  }, [pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (mega === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        document.getElementById(`cz-mega-btn-${mega}`)?.focus();
        setMega(null);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (header.current && !header.current.contains(e.target as Node)) setMega(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [mega]);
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

  const hover = (i: number | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMega(i), i === null ? 180 : 90);
  };
  const flat = links.flatMap((l) => [l.href, ...(l.columns ?? []).flatMap((c) => c.items.map((x) => x.href))]);
  const extraEducation = education.filter((e) => !flat.includes(e.href));

  return (
    <>
      <header ref={header} className={`cz-header${scrolled || mega !== null ? ' is-scrolled' : ''}${mega !== null ? ' has-mega' : ''}`}>
        <div className="cz-container">
          <Link href="/" className="cz-logo" aria-label="Cozomia ana sayfa">
            <Logo />
          </Link>
          {links.length ? (
            <nav className="cz-nav" aria-label="Ana menü">
              {links.map((l, i) =>
                l.columns?.length ? (
                  <div key={l.label + i} className="cz-nav__item" onPointerEnter={(e) => e.pointerType === 'mouse' && hover(i)} onPointerLeave={(e) => e.pointerType === 'mouse' && hover(null)}>
                    <button
                      id={`cz-mega-btn-${i}`}
                      type="button"
                      className="cz-nav__trigger"
                      aria-expanded={mega === i}
                      aria-controls={`cz-mega-${i}`}
                      data-current={isActive(pathname, l.href) || l.columns.some((c) => c.items.some((x) => isActive(pathname, x.href))) ? 'true' : undefined}
                      onClick={() => setMega(mega === i ? null : i)}
                    >
                      {l.label}
                      <ChevronDown className="size-3.5" aria-hidden />
                    </button>
                    <MegaPanel id={`cz-mega-${i}`} item={l} open={mega === i} nextProgram={nextProgram} onNavigate={() => setMega(null)} />
                  </div>
                ) : (
                  <NavA key={l.href + l.label} link={l} />
                ),
              )}
            </nav>
          ) : null}
          <div className="cz-header-cta">
            <CartLink iconOnly />
            <HeaderAccount />
            {ctas.map((c, i) => (
              <NavA key={c.href + c.label} link={c} className={`cz-btn cz-btn--sm hidden 2xl:inline-flex ${i === ctas.length - 1 ? 'cz-btn--red' : 'cz-btn--ghost'}`} />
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
        {links.map((l, i) =>
          l.columns?.length ? (
            <details key={l.label + i} className="cz-mobile-group">
              <summary>
                {l.label}
                <ChevronDown className="size-5" aria-hidden />
              </summary>
              <div className="cz-mobile-group__body">
                {l.href ? <NavA link={{ ...l, label: overviewLabel(l) }} onClick={() => setOpen(false)} /> : null}
                {l.columns.map((c) => (
                  <div key={c.label} className="mt-4">
                    <p className="cz-label cz-muted mb-1">{c.label}</p>
                    <MegaColumnBody column={c} nextProgram={nextProgram} onNavigate={() => setOpen(false)} mobile />
                  </div>
                ))}
              </div>
            </details>
          ) : (
            <NavA key={l.href + l.label} link={l} onClick={() => setOpen(false)} />
          ),
        )}
        {extraEducation.length ? (
          <>
            <p className="cz-label mt-8 mb-1 text-accent">Eğitimler</p>
            {extraEducation.map((l) => (
              <NavA key={l.href + l.label} link={l} onClick={() => setOpen(false)} />
            ))}
          </>
        ) : null}
        <div className="mt-6 sm:hidden">
          <HeaderAccount block />
        </div>
        {ctas.map((c, i) => (
          <NavA key={c.href + c.label} link={c} className={`cz-btn ${i === ctas.length - 1 ? 'cz-btn--red' : 'cz-btn--ghost'}`} onClick={() => setOpen(false)} />
        ))}
      </nav>
    </>
  );
}

/** Link under a mega menu: “Tüm Labs projeleri” for the Labs menu (ADR-049), otherwise the item's overview. */
function overviewLabel(item: NavLink) {
  return item.columns?.some((c) => c.style === 'LABS_PRODUCT' || c.style === 'LABS_EDTECH') ? 'Tüm Labs projeleri' : `${item.label} — genel bakış`;
}

/** Mega menu panel: as wide as its columns, anchored under its menu item. */
function MegaPanel({ id, item, open, nextProgram, onNavigate }: { id: string; item: NavLink; open: boolean; nextProgram: NextProgram | null; onNavigate: () => void }) {
  return (
    <div id={id} className={`cz-mega${open ? ' is-open' : ''}`} inert={!open} aria-hidden={!open}>
      <div className="cz-mega__inner">
        <div className="cz-mega__grid">
          {item.columns!.map((c) => (
            <div key={c.label} className={`cz-mega__col cz-mega__col--${(c.style ?? 'LINKS').toLowerCase().replace('_', '-')}`}>
              {c.href ? (
                <Link href={c.href} className="cz-mega__heading" onClick={onNavigate}>
                  {c.label}
                </Link>
              ) : (
                <p className="cz-mega__heading">{c.label}</p>
              )}
              <MegaColumnBody column={c} nextProgram={nextProgram} onNavigate={onNavigate} />
            </div>
          ))}
        </div>
        {item.href ? (
          <div className="cz-mega__foot">
            <Link href={item.href} className="cz-mega__overview" onClick={onNavigate}>
              {overviewLabel(item)} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** One column's content by type: links, the soonest programme card, or buttons. */
function MegaColumnBody({ column: c, nextProgram, onNavigate, mobile = false }: { column: NavColumn; nextProgram: NextProgram | null; onNavigate: () => void; mobile?: boolean }) {
  const pathname = usePathname();
  const style = c.style ?? 'LINKS';
  const more = c.items.filter((x) => x.style === 'MUTED');
  const moreLinks = more.map((x) => (
    <Link key={x.href + x.label} href={x.href} className={mobile ? 'cz-mobile-muted' : 'cz-mega__more'} onClick={onNavigate}>
      {x.label} {mobile ? null : <ArrowRight className="size-3.5" aria-hidden />}
    </Link>
  ));

  if (style === 'NEXT_PROGRAM') {
    if (!nextProgram)
      return (
        <div className="grid gap-2">
          <p className="cz-mega__empty">Yeni dönem tarihleri yakında açıklanacak.</p>
          {moreLinks}
        </div>
      );
    const n = nextProgram;
    return (
      <div className="grid gap-2">
        <Link href={`/egitimler/${n.slug}`} className="cz-mega__feature" onClick={onNavigate}>
          <span className="cz-mega__feature-tag">
            {n.kindLabel} · {n.deliveryLabel}
          </span>
          <span className="cz-mega__feature-title">{n.title}</span>
          {n.summary && !mobile ? <span className="cz-mega__link-desc line-clamp-2">{n.summary}</span> : null}
          <span className="cz-mega__feature-meta">
            <span>
              <CalendarDays className="size-3.5" aria-hidden /> {formatDate(n.startsAt)}
            </span>
            {n.seatsLeft !== null ? (
              <span>
                <Users className="size-3.5" aria-hidden /> {n.seatsLeft > 0 ? `${n.seatsLeft} kontenjan` : 'Kontenjan dolu'}
              </span>
            ) : null}
          </span>
          <span className="cz-mega__feature-foot">
            {n.priceMinor !== null ? <strong className="tabular-nums">{formatTl(n.priceMinor)}</strong> : <span />}
            <span className="cz-mega__feature-cta">
              İncele <ArrowRight className="size-3.5" aria-hidden />
            </span>
          </span>
        </Link>
        {moreLinks}
      </div>
    );
  }

  if (style === 'CTA') {
    return (
      <div className="cz-mega__cta">
        {c.items[0]?.description ? <p className="cz-mega__link-desc">{c.items[0].description}</p> : null}
        {c.items.map((x, i) => (
          <Link key={x.href + x.label} href={x.href} className={`cz-btn cz-btn--sm ${i === 0 ? 'cz-btn--red' : 'cz-btn--ghost'}`} onClick={onNavigate}>
            {x.label} <ArrowRight className="size-4" aria-hidden />
          </Link>
        ))}
      </div>
    );
  }

  const main = c.items.filter((x) => x.style !== 'MUTED');
  if (mobile)
    return (
      <>
        {main.map((x) => (
          <Link key={x.href + x.label} href={x.href} onClick={onNavigate}>
            {x.label}
          </Link>
        ))}
        {moreLinks}
      </>
    );
  return (
    <ul>
      {main.map((x) => (
        <li key={x.href + x.label}>
          <Link
            href={x.href}
            target={x.openInNewTab ? '_blank' : undefined}
            rel={x.external ? 'noopener noreferrer' : undefined}
            aria-current={isActive(pathname, x.href) ? 'page' : undefined}
            className="cz-mega__link"
            onClick={onNavigate}
          >
            <span className="cz-mega__link-title">{x.label}</span>
            {x.description ? <span className="cz-mega__link-desc">{x.description}</span> : null}
          </Link>
        </li>
      ))}
      {moreLinks.length ? <li>{moreLinks}</li> : null}
    </ul>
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

/** Layout-level education subnav: shown on pages linked from the EDUCATION menu (not on /egitimler itself). */
export function EducationSubNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  if (pathname === '/egitimler' || pathname.startsWith('/egitimler/')) return null; // index has its own filters; programme pages their own subnav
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
    // Read every position first, then write: interleaving reads and class changes forced one
    // layout per element on long landing pages (Lighthouse “forced reflow”, Phase 6B).
    const vh = window.innerHeight;
    const onScreen = els.filter((el) => el.getBoundingClientRect().top < vh);
    for (const el of onScreen) el.classList.add('is-in');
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
