import '@/styles/site.css';
import { Mail, MapPin, Phone } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChatWidget } from '@/components/site/chat-widget';
import { ConsentBanner, ConsentSettingsLink } from '@/components/site/consent-banner';
import { EducationSubNav, SiteEffects, SiteHeader } from '@/components/site/site-header';
import { TopBar } from '@/components/site/top-bar';
import { Wordmark } from '@/components/wordmark';
import { getPage, getSite, type NavLink, type NextProgram } from '@/lib/cms';
import { getPrograms } from '@/lib/commerce';
import { DELIVERY_LABEL, KIND_LABEL } from '@/lib/commerce-types';

/**
 * Public site shell (design: `_html/`). Every menu comes from the CMS (Yönetim → Menüler):
 * HEADER = primary navigation (sticky, always visible), HEADER_CTA = header buttons,
 * EDUCATION = secondary education navigation (falls back to the published programmes), FOOTER.
 * Nothing here reads cookies, so pages below can be statically generated.
 */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [{ settings, navigation }, cookiePolicy, privacyNotice, programs] = await Promise.all([
    getSite(),
    getPage('cerez-politikasi').catch(() => null),
    getPage('kvkk-aydinlatma-metni').catch(() => null),
    getPrograms().catch(() => []),
  ]);
  const education: NavLink[] = navigation.EDUCATION?.length
    ? navigation.EDUCATION
    : programs.map((p) => ({ label: p.title, href: `/egitimler/${p.slug}`, external: false, openInNewTab: false }));
  // Soonest upcoming cohort of a published programme (open for enrolment first) — Eğitimler mega menu.
  const now = Date.now();
  const upcoming = programs
    .flatMap((p) => p.cohorts.filter((c) => c.startsAt && new Date(c.startsAt).getTime() > now).map((c) => ({ p, c })))
    .sort((a, b) => Number(b.c.purchasable) - Number(a.c.purchasable) || new Date(a.c.startsAt!).getTime() - new Date(b.c.startsAt!).getTime())[0];
  const nextProgram: NextProgram | null = upcoming
    ? {
        title: upcoming.p.title,
        slug: upcoming.p.slug,
        summary: upcoming.p.summary,
        kindLabel: KIND_LABEL[upcoming.p.kind],
        deliveryLabel: DELIVERY_LABEL[upcoming.p.delivery],
        startsAt: upcoming.c.startsAt!,
        cohortName: upcoming.c.name,
        seatsLeft: upcoming.c.seatsLeft,
        priceMinor: upcoming.c.price?.amountMinor ?? upcoming.p.fromMinor,
      }
    : null;
  const social = Object.entries(settings.social).filter(([, url]) => url);
  const socialLabels: Record<string, string> = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'X' };

  return (
    <div className="cz-site flex min-h-dvh flex-col">
      <TopBar text={settings.topBarText} email={settings.contactEmail} phone={settings.contactPhone} />
      <SiteHeader links={navigation.HEADER} ctas={navigation.HEADER_CTA ?? []} education={education} nextProgram={nextProgram} />
      <EducationSubNav links={education} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="cz-footer">
        <div className="cz-container">
          <div className="grid grid-cols-12 gap-[var(--cz-gap)] gap-y-10">
            <div className="col-span-12 flex flex-col gap-5 lg:col-span-5">
              <Wordmark className="h-[30px] w-auto" />
              {settings.tagline ? <p className="cz-h3 cz-muted max-w-[18em]" style={{ fontWeight: 500 }}>{settings.tagline}</p> : null}
            </div>
            {navigation.FOOTER.length ? (
              <nav aria-label="Alt menü" className="col-span-6 md:col-span-4 lg:col-span-2 lg:col-start-7">
                <p className="cz-label cz-muted mb-4">Kurumsal</p>
                <ul className="cz-footer-links">
                  {navigation.FOOTER.map((l) => (
                    <li key={l.href + l.label}>
                      <Link href={l.href} target={l.openInNewTab ? '_blank' : undefined} rel={l.external ? 'noopener noreferrer' : undefined}>
                        {l.label}
                      </Link>
                    </li>
                  ))}
                  <li>
                    <ConsentSettingsLink />
                  </li>
                </ul>
              </nav>
            ) : null}
            {education.length ? (
              <nav aria-label="Eğitimler" className={`col-span-6 md:col-span-4 lg:col-span-2 ${navigation.FOOTER.length ? '' : 'lg:col-start-7'}`}>
                <p className="cz-label cz-muted mb-4">Eğitimler</p>
                <ul className="cz-footer-links">
                  {education.slice(0, 8).map((l) => (
                    <li key={l.href + l.label}>
                      <Link href={l.href}>{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            {settings.contactEmail || settings.contactPhone || settings.address || social.length || !navigation.FOOTER.length ? (
            <address className="col-span-12 not-italic md:col-span-4 lg:col-span-2">
              <p className="cz-label cz-muted mb-4">İletişim</p>
              <ul className="cz-footer-links">
                {settings.contactEmail ? (
                  <li>
                    <a href={`mailto:${settings.contactEmail}`} className="inline-flex items-center gap-2">
                      <Mail className="size-4 flex-none opacity-70" aria-hidden />
                      {settings.contactEmail}
                    </a>
                  </li>
                ) : null}
                {settings.contactPhone ? (
                  <li>
                    <a href={`tel:${settings.contactPhone.replace(/\s/g, '')}`} className="inline-flex items-center gap-2">
                      <Phone className="size-4 flex-none opacity-70" aria-hidden />
                      {settings.contactPhone}
                    </a>
                  </li>
                ) : null}
                {settings.address ? (
                  <li className="flex gap-2 whitespace-pre-line text-[0.9375rem]">
                    <MapPin className="mt-1 size-4 flex-none opacity-70" aria-hidden />
                    <span>{settings.address}</span>
                  </li>
                ) : null}
                {social.map(([k, url]) => (
                  <li key={k}>
                    <a href={url} rel="noopener noreferrer" target="_blank">
                      {socialLabels[k]}
                    </a>
                  </li>
                ))}
                {!navigation.FOOTER.length ? (
                  <li>
                    <ConsentSettingsLink />
                  </li>
                ) : null}
              </ul>
            </address>
            ) : null}
          </div>
          <div className="cz-footer-bottom">
            <span>
              © {new Date().getFullYear()} {settings.siteName}. Tüm hakları saklıdır.
            </span>
          </div>
        </div>
      </footer>
      <SiteEffects />
      <Suspense fallback={null}>
        <ChatWidget privacyHref={privacyNotice?.path ?? null} />
      </Suspense>
      {/* Policy links appear only once those pages are published (no dead links). */}
      <ConsentBanner cookiePolicyHref={cookiePolicy?.path ?? null} privacyNoticeHref={privacyNotice?.path ?? null} />
    </div>
  );
}
