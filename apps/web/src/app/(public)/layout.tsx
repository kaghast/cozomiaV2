import '@/styles/site.css';
import '@/styles/footer.css';
import { Suspense } from 'react';
import { ChatWidget } from '@/components/site/chat-widget';
import { CONSENT_PRECHECK_SCRIPT, ConsentBanner } from '@/components/site/consent-banner';
import { EducationSubNav, SiteEffects, SiteHeader } from '@/components/site/site-header';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteStructuredData } from '@/components/site/structured-data';
import { PromoStrip } from '@/components/site/promo-strip';
import { TopBar } from '@/components/site/top-bar';
import { getPromotions } from '@/lib/commerce';
import { getSiteChrome } from '@/lib/site-chrome';

/**
 * Public site shell (design: `_html/`). Every menu comes from the CMS (Yönetim → Menüler), see
 * getSiteChrome: HEADER = primary navigation (sticky), HEADER_CTA = header buttons,
 * EDUCATION = secondary education navigation, FOOTER.
 * Nothing here reads cookies, so pages below can be statically generated.
 */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [{ settings, navigation, education, nextProgram, cookiePolicy, privacyNotice }, promos] = await Promise.all([getSiteChrome(), getPromotions()]);

  return (
    <div className="cz-site flex min-h-dvh flex-col">
      <TopBar text={settings.topBarText} email={settings.contactEmail} phone={settings.contactPhone} />
      <SiteHeader links={navigation.HEADER} ctas={navigation.HEADER_CTA ?? []} education={education} nextProgram={nextProgram} />
      {/* Strongest live discount (ADR-055), sticky under the header. */}
      <PromoStrip promo={promos[0] ?? null} />
      <EducationSubNav links={education} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter
        settings={settings}
        footerLinks={navigation.FOOTER}
        education={education}
        privacyNoticeHref={privacyNotice?.path ?? null}
        cookiePolicyHref={cookiePolicy?.path ?? null}
      />
      <SiteEffects />
      <SiteStructuredData settings={settings} />
      <Suspense fallback={null}>
        <ChatWidget privacyHref={privacyNotice?.path ?? null} />
      </Suspense>
      {/* Policy links appear only once those pages are published (no dead links). */}
      <script dangerouslySetInnerHTML={{ __html: CONSENT_PRECHECK_SCRIPT }} />
      <ConsentBanner cookiePolicyHref={cookiePolicy?.path ?? null} privacyNoticeHref={privacyNotice?.path ?? null} />
    </div>
  );
}
