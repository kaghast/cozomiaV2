import '@/styles/site.css';
import '@/styles/footer.css';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { LogoutButton } from '@/components/logout-button';
import { PortalSidebar } from '@/components/portal/portal-sidebar';
import { CONSENT_PRECHECK_SCRIPT, ConsentBanner } from '@/components/site/consent-banner';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteHeader } from '@/components/site/site-header';
import { getMe } from '@/lib/api/server';
import { getSiteChrome } from '@/lib/site-chrome';

/** Learner portal: the site's primary navigation and footer, with the account menu in a left sidebar. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/giris?next=/hesabim');
  const [t, { settings, navigation, education, nextProgram, cookiePolicy, privacyNotice }] = await Promise.all([getTranslations('common'), getSiteChrome()]);
  const name = `${me.firstName} ${me.lastName}`.trim();
  return (
    <div className="cz-site flex min-h-dvh flex-col">
      <SiteHeader links={navigation.HEADER} ctas={navigation.HEADER_CTA ?? []} education={education} nextProgram={nextProgram} />
      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-[minmax(0,1fr)] content-start gap-6 px-6 py-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 lg:py-10">
        <PortalSidebar name={name} adminLabel={me.isStaff ? t('admin') : null} />
        <main id="main" className="min-w-0">
          {children}
          <div className="mt-10 border-t border-line pt-6 lg:hidden">
            <LogoutButton variant="outline" />
          </div>
        </main>
      </div>
      <SiteFooter
        settings={settings}
        footerLinks={navigation.FOOTER}
        education={education}
        privacyNoticeHref={privacyNotice?.path ?? null}
        cookiePolicyHref={cookiePolicy?.path ?? null}
      />
      <script dangerouslySetInnerHTML={{ __html: CONSENT_PRECHECK_SCRIPT }} />
      <ConsentBanner cookiePolicyHref={cookiePolicy?.path ?? null} privacyNoticeHref={privacyNotice?.path ?? null} />
    </div>
  );
}
