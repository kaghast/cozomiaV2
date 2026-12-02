import '@/app/globals.css';
import { type Metadata, type Viewport } from 'next';
import { Catamaran, Inter, JetBrains_Mono } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Providers } from '@/components/providers';
import { GoogleAnalytics } from '@/components/site/google-analytics';
import { GoogleTagManager } from '@/components/site/google-tag-manager';
import { Tracker } from '@/components/site/tracker';
import { getSite } from '@/lib/cms';
import { SITE_URL } from '@/lib/env';

// Brand typefaces from the design files (self-hosted by next/font at build time — CSP font-src 'self').
const sans = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-sans', display: 'swap', weight: ['400', '500', '600'] });
// Headings: Catamaran — sans-serif with full Turkish (latin-ext) coverage (ADR-039).
const display = Catamaran({ subsets: ['latin', 'latin-ext'], variable: '--font-display', display: 'swap', weight: ['400', '500', '600', '700'] });
const mono = JetBrains_Mono({ subsets: ['latin', 'latin-ext'], variable: '--font-mono', display: 'swap', weight: ['400', '500'] });

export async function generateMetadata(): Promise<Metadata> {
  const [t, site] = await Promise.all([getTranslations('common'), getSite()]);
  const google = site.settings.googleSiteVerification;
  return {
    // Google Search Console ownership (Site ayarları → Google, ADR-058).
    ...(google ? { verification: { google } } : {}),
    metadataBase: new URL(SITE_URL),
    title: { default: t('brand'), template: `%s · ${t('brand')}` },
    description: t('tagline'),
    applicationName: t('brand'),
    appleWebApp: { capable: true, title: t('brand'), statusBarStyle: 'default' },
  };
}

export const viewport: Viewport = {
  themeColor: '#f9f9f9',
  width: 'device-width',
  initialScale: 1,
};

/** GA4 web stream id (G-…), build time like the other NEXT_PUBLIC_ values; empty = GA off (ADR-054). */
const GA_MEASUREMENT_ID = /^G-[A-Z0-9]{4,20}$/.test(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? '') ? process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID! : null;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [messages, t, site] = await Promise.all([getMessages(), getTranslations('common'), getSite()]);
  const gtmId = site.settings.googleTagManagerId;
  return (
    <html lang="tr" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
        >
          {t('skipToContent')}
        </a>
        <NextIntlClientProvider messages={messages}>
          <Providers>
            {children}
            {/* Consent-gated; inert until the visitor accepts analytics. */}
            <Suspense fallback={null}>
              <Tracker />
              {GA_MEASUREMENT_ID ? <GoogleAnalytics measurementId={GA_MEASUREMENT_ID} /> : null}
              {/^GTM-[A-Z0-9]{4,12}$/.test(gtmId ?? '') ? <GoogleTagManager containerId={gtmId} /> : null}
            </Suspense>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
