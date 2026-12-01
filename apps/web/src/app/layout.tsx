import '@/app/globals.css';
import { type Metadata, type Viewport } from 'next';
import { Catamaran, Inter, JetBrains_Mono } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Providers } from '@/components/providers';
import { Tracker } from '@/components/site/tracker';
import { SITE_URL } from '@/lib/env';

// Brand typefaces from the design files (self-hosted by next/font at build time — CSP font-src 'self').
const sans = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-sans', display: 'swap', weight: ['400', '500', '600'] });
// Headings: Catamaran — sans-serif with full Turkish (latin-ext) coverage (ADR-039).
const display = Catamaran({ subsets: ['latin', 'latin-ext'], variable: '--font-display', display: 'swap', weight: ['400', '500', '600', '700'] });
const mono = JetBrains_Mono({ subsets: ['latin', 'latin-ext'], variable: '--font-mono', display: 'swap', weight: ['400', '500'] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return {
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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  const t = await getTranslations('common');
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
            </Suspense>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
