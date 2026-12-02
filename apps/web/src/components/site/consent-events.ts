/** Shared between the consent banner and the tracker (avoids a circular import). */
export const CONSENT_CHANGED_EVENT = 'cz:consent-changed';
export const VISITOR_COOKIE = 'cz_vid';
export const SESSION_KEY = 'cz_sid';

/** Drops the analytics identifiers when analytics consent is withdrawn. */
export function clearAnalyticsIdentifiers() {
  document.cookie = `${VISITOR_COOKIE}=; Path=/; Max-Age=0`;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable */
  }
}

export const CONVERSION_EVENT = 'cz:conversion';
export type ConversionType = 'form_submit' | 'sign_up';

/** Marks a completed conversion for the (consent-gated) tracker; a no-op without consent. */
export function trackConversion(type: ConversionType, label?: string) {
  window.dispatchEvent(new CustomEvent(CONVERSION_EVENT, { detail: { type, label } }));
}

export const PURCHASE_EVENT = 'cz:purchase';
export interface PurchaseDetail {
  transactionId: string;
  value: number;
  currency: string;
  items: { id: string; name: string; price: number }[];
}

/** A paid order on the result page (ADR-059), for Google Tag Manager's purchase / Ads conversion. */
export function trackPurchase(detail: PurchaseDetail) {
  window.dispatchEvent(new CustomEvent(PURCHASE_EVENT, { detail }));
}
