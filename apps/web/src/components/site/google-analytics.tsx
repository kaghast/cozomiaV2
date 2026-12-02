'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { consentChoice } from './consent-banner';
import { CONSENT_CHANGED_EVENT, CONVERSION_EVENT, type ConversionType } from './consent-events';

/*
 * Google Analytics 4 (ADR-054). Same rule as the first-party tracker: nothing from Google is
 * loaded — no script, no cookie, no request — until the visitor accepts analytics cookies.
 * Advertising features (Google signals, ad personalisation) follow the marketing choice.
 * Staff screens (/yonetim) and previews are not measured.
 */

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA_CONVERSIONS: Record<ConversionType, string> = { sign_up: 'sign_up', form_submit: 'generate_lead' };
const notMeasured = (path: string) => path.startsWith('/yonetim') || path.startsWith('/onizleme');

function consentParams(marketing: boolean) {
  const ads = marketing ? 'granted' : 'denied';
  return { analytics_storage: 'granted', ad_storage: ads, ad_user_data: ads, ad_personalization: ads };
}

/** Loads gtag.js once, after consent. Returns false when analytics consent is missing. */
function ensureLoaded(id: string): boolean {
  const choice = consentChoice();
  if (!choice?.analytics) return false;
  if (window.gtag) return true;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js reads the `arguments` object itself, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = false;
  window.gtag('consent', 'default', consentParams(choice.marketing));
  window.gtag('js', new Date());
  window.gtag('config', id, {
    send_page_view: false, // sent on every route change below (client-side navigation)
    allow_google_signals: choice.marketing,
    allow_ad_personalization_signals: choice.marketing,
  });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(s);
  return true;
}

/** Consent withdrawn: stop sending and remove Google's cookies (on this host and parent domains). */
function shutDown(id: string) {
  (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = true;
  window.gtag?.('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  const names = document.cookie
    .split('; ')
    .map((c) => c.split('=')[0]!)
    .filter((n) => n === '_ga' || n.startsWith('_ga_') || n === '_gid' || n === '_gat');
  const parts = location.hostname.split('.');
  const domains = ['', ...parts.slice(0, -1).map((_, i) => `; Domain=.${parts.slice(i).join('.')}`)];
  for (const n of names) for (const d of domains) document.cookie = `${n}=; Path=/; Max-Age=0${d}`;
}

function pageView() {
  window.gtag?.('event', 'page_view', { page_location: location.href, page_title: document.title });
}

export function GoogleAnalytics({ measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  const search = useSearchParams();

  // Page views on every navigation (the title is set by Next after navigation; wait a tick).
  useEffect(() => {
    if (notMeasured(pathname)) return;
    const t = setTimeout(() => {
      if (ensureLoaded(measurementId)) pageView();
    }, 50);
    return () => clearTimeout(t);
  }, [measurementId, pathname, search]);

  // Consent given or withdrawn on this page; conversions.
  useEffect(() => {
    const onConsent = () => {
      const choice = consentChoice();
      if (!choice?.analytics) return shutDown(measurementId);
      const wasLoaded = Boolean(window.gtag);
      (window as unknown as Record<string, boolean>)[`ga-disable-${measurementId}`] = false;
      if (!ensureLoaded(measurementId)) return;
      window.gtag!('consent', 'update', consentParams(choice.marketing));
      if (!wasLoaded && !notMeasured(location.pathname)) pageView();
    };
    const onConversion = (e: Event) => {
      if (!consentChoice()?.analytics || !window.gtag) return;
      const { type, label } = (e as CustomEvent<{ type: ConversionType; label?: string }>).detail;
      window.gtag('event', GA_CONVERSIONS[type], label ? { form_name: label.slice(0, 100) } : {});
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    window.addEventListener(CONVERSION_EVENT, onConversion);
    return () => {
      window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent);
      window.removeEventListener(CONVERSION_EVENT, onConversion);
    };
  }, [measurementId]);

  return null;
}
