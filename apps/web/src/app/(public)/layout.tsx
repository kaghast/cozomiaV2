import Link from 'next/link';
import { CartLink } from '@/components/commerce/cart-view';
import { AccountMenu } from '@/components/site/account-menu';
import { ConsentBanner, ConsentSettingsLink } from '@/components/site/consent-banner';
import { MobileNav } from '@/components/site/mobile-nav';
import { Wordmark } from '@/components/wordmark';
import { getPage, getSite } from '@/lib/cms';

/**
 * Public site shell. Navigation and footer come from the CMS (cached, revalidated on publish);
 * nothing here reads cookies, so pages below can be statically generated.
 */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [{ settings, navigation }, cookiePolicy, privacyNotice] = await Promise.all([
    getSite(),
    getPage('cerez-politikasi').catch(() => null),
    getPage('kvkk-aydinlatma-metni').catch(() => null),
  ]);
  const social = Object.entries(settings.social).filter(([, url]) => url);
  const socialLabels: Record<string, string> = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'X' };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="relative border-b border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
          <Wordmark />
          {navigation.HEADER.length ? (
            <nav aria-label="Ana menü" className="hidden md:block">
              <ul className="flex items-center gap-7 text-sm">
                {navigation.HEADER.map((l) => (
                  <li key={l.href + l.label}>
                    <Link
                      href={l.href}
                      target={l.openInNewTab ? '_blank' : undefined}
                      rel={l.external ? 'noopener noreferrer' : undefined}
                      className="text-muted transition-colors hover:text-ink"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <div className="flex items-center gap-2">
            <CartLink />
            <div className="hidden items-center gap-2 sm:flex">
              <AccountMenu />
            </div>
            <MobileNav links={navigation.HEADER} />
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mt-16 border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <Wordmark />
            {settings.tagline ? <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">{settings.tagline}</p> : null}
          </div>
          <address className="grid content-start gap-1.5 text-sm not-italic text-muted">
            {settings.contactEmail ? (
              <a href={`mailto:${settings.contactEmail}`} className="hover:text-ink">
                {settings.contactEmail}
              </a>
            ) : null}
            {settings.contactPhone ? (
              <a href={`tel:${settings.contactPhone.replace(/\s/g, '')}`} className="hover:text-ink">
                {settings.contactPhone}
              </a>
            ) : null}
            {settings.address ? <span className="whitespace-pre-line">{settings.address}</span> : null}
            {social.length ? (
              <span className="mt-2 flex flex-wrap gap-3">
                {social.map(([k, url]) => (
                  <a key={k} href={url} rel="noopener noreferrer" target="_blank" className="hover:text-ink">
                    {socialLabels[k]}
                  </a>
                ))}
              </span>
            ) : null}
          </address>
          <nav aria-label="Alt menü">
            <ul className="grid gap-1.5 text-sm text-muted">
              {navigation.FOOTER.map((l) => (
                <li key={l.href + l.label}>
                  <Link href={l.href} className="hover:text-ink">
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <ConsentSettingsLink />
              </li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-line">
          <p className="mx-auto max-w-6xl px-6 py-5 text-xs text-subtle">© {new Date().getFullYear()} {settings.siteName}</p>
        </div>
      </footer>
      {/* Policy links appear only once those pages are published (no dead links). */}
      <ConsentBanner cookiePolicyHref={cookiePolicy?.path ?? null} privacyNoticeHref={privacyNotice?.path ?? null} />
    </div>
  );
}
