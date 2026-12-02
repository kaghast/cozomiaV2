'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { consentChoice } from './consent-banner';
import { CONSENT_CHANGED_EVENT, CONVERSION_EVENT, type ConversionType, PURCHASE_EVENT, type PurchaseDetail } from './consent-events';

/*
 * Google Tag Manager (ADR-059), e.g. for Google Ads conversion tags. Same rule as GA4 and the
 * first-party tracker: nothing from Google loads until the visitor accepts analytics or marketing
 * cookies. Consent Mode v2 tells every tag in the container what was accepted: analytics_storage
 * follows the analytics choice, ad_storage / ad_user_data / ad_personalization the marketing one.
 *
 * dataLayer events for tags in the container:
 *   cz_page_view  every page (client-side navigation included): page_path, page_location, page_title
 *   generate_lead a form was sent;  sign_up  an account was created
 *   purchase      a paid order: ecommerce.transaction_id / value / currency / items
 */

const GTM_CONVERSIONS: Record<ConversionType, string> = { sign_up: 'sign_up', form_submit: 'generate_lead' };
const notMeasured = (path: string) => path.startsWith('/yonetim') || path.startsWith('/onizleme');

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

function consentState() {
  const choice = consentChoice();
  const g = (on: boolean | undefined) => (on ? 'granted' : 'denied');
  return {
    any: Boolean(choice?.analytics || choice?.marketing),
    params: { analytics_storage: g(choice?.analytics), ad_storage: g(choice?.marketing), ad_user_data: g(choice?.marketing), ad_personalization: g(choice?.marketing) },
  };
}

/** Consent commands must go in as `arguments` objects, exactly like gtag(). */
function gtagPush(..._args: unknown[]) {
  // eslint-disable-next-line prefer-rest-params
  (window.dataLayer = window.dataLayer ?? []).push(arguments);
}

let loadedId: string | null = null;

/** Loads gtm.js once, after consent. Returns false when the visitor accepted nothing. */
function ensureLoaded(id: string): boolean {
  const { any, params } = consentState();
  if (!any) return false;
  if (loadedId) return true;
  loadedId = id;
  gtagPush('consent', 'default', params);
  window.dataLayer!.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.append(s);
  return true;
}

function pageView() {
  window.dataLayer?.push({ event: 'cz_page_view', page_path: location.pathname, page_location: location.href, page_title: document.title });
}

export function GoogleTagManager({ containerId }: { containerId: string }) {
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    if (notMeasured(pathname)) return;
    const t = setTimeout(() => {
      if (ensureLoaded(containerId)) pageView();
    }, 50);
    return () => clearTimeout(t);
  }, [containerId, pathname, search]);

  useEffect(() => {
    const onConsent = () => {
      const wasLoaded = Boolean(loadedId);
      if (wasLoaded) gtagPush('consent', 'update', consentState().params);
      else if (!notMeasured(location.pathname) && ensureLoaded(containerId)) pageView();
    };
    const onConversion = (e: Event) => {
      if (!ensureLoaded(containerId)) return;
      const { type, label } = (e as CustomEvent<{ type: ConversionType; label?: string }>).detail;
      if (label === 'purchase') return; // sent as a full `purchase` event below
      window.dataLayer!.push({ event: GTM_CONVERSIONS[type], ...(label ? { form_name: label.slice(0, 100) } : {}) });
    };
    const onPurchase = (e: Event) => {
      if (!ensureLoaded(containerId)) return;
      const d = (e as CustomEvent<PurchaseDetail>).detail;
      window.dataLayer!.push({ ecommerce: null }); // clear the previous ecommerce object (GTM convention)
      window.dataLayer!.push({
        event: 'purchase',
        ecommerce: { transaction_id: d.transactionId, value: d.value, currency: d.currency, items: d.items.map((i) => ({ item_id: i.id, item_name: i.name, price: i.price, quantity: 1 })) },
      });
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    window.addEventListener(CONVERSION_EVENT, onConversion);
    window.addEventListener(PURCHASE_EVENT, onPurchase);
    return () => {
      window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent);
      window.removeEventListener(CONVERSION_EVENT, onConversion);
      window.removeEventListener(PURCHASE_EVENT, onPurchase);
    };
  }, [containerId]);

  return null;
}
