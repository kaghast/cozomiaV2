'use client';

import { COOKIE_CONSENT_VERSION } from '@cozomia/validation';
import { Button, Checkbox } from '@cozomia/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { API_PUBLIC_URL } from '@/lib/env';
import { CONSENT_CHANGED_EVENT, clearAnalyticsIdentifiers } from './consent-events';

const COOKIE = 'cz_consent';
export const OPEN_CONSENT_EVENT = 'cz:open-consent';
/** Set on <html> before first paint when a consent cookie exists (see CONSENT_PRECHECK_SCRIPT). */
const HAS_CONSENT_CLASS = 'cz-has-consent';

/**
 * Inline script rendered before the banner: hides the server-rendered banner for visitors who
 * already chose, so it never flashes before hydration. The banner is in the initial HTML (not
 * mounted after hydration) so first-time visitors see it at first paint — it is often the
 * largest element on mobile and used to push LCP behind the JavaScript bundle (Phase 6B).
 */
export const CONSENT_PRECHECK_SCRIPT = `if(/(^|; )${COOKIE}=/.test(document.cookie))document.documentElement.classList.add('${HAS_CONSENT_CLASS}')`;

interface Consent {
  v: string;
  id: string;
  a: boolean;
  m: boolean;
}

function readConsent(): Consent | null {
  const raw = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  try {
    const c = JSON.parse(decodeURIComponent(raw.slice(COOKIE.length + 1))) as Consent;
    return c.v === COOKIE_CONSENT_VERSION ? c : null;
  } catch {
    return null;
  }
}

/** The visitor's current cookie choice, or null before they chose (or after a policy change). */
export function consentChoice(): { analytics: boolean; marketing: boolean } | null {
  if (typeof document === 'undefined') return null;
  const c = readConsent();
  return c ? { analytics: c.a === true, marketing: c.m === true } : null;
}

/** Current analytics consent (later phases load trackers only when this is true). */
export function hasAnalyticsConsent(): boolean {
  return typeof document !== 'undefined' && readConsent()?.a === true;
}

/**
 * KVKK-aligned cookie banner: accept and reject are equally prominent, nothing optional is
 * pre-selected, and no non-essential script exists until consent is given. The choice is
 * stored in a first-party cookie and recorded server-side as evidence (consent_records).
 */
export function ConsentBanner({ cookiePolicyHref, privacyNoticeHref }: { cookiePolicyHref: string | null; privacyNoticeHref: string | null }) {
  // Open on the server render; hidden by CSS until hydration when a consent cookie exists.
  const [open, setOpen] = useState(true);
  const [details, setDetails] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const current = readConsent();
    if (current) setOpen(false);
    // A cookie from an older policy version does not count: show the banner again.
    else document.documentElement.classList.remove(HAS_CONSENT_CLASS);
    const reopen = () => {
      document.documentElement.classList.remove(HAS_CONSENT_CLASS);
      const c = readConsent();
      setAnalytics(c?.a ?? false);
      setMarketing(c?.m ?? false);
      setDetails(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  const save = (a: boolean, m: boolean) => {
    const consent: Consent = { v: COOKIE_CONSENT_VERSION, id: readConsent()?.id ?? crypto.randomUUID(), a, m };
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(consent))}; Path=/; Max-Age=${180 * 86400}; SameSite=Lax${secure}`;
    void fetch(`${API_PUBLIC_URL}/api/v1/public/consents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ consentId: consent.id, analytics: a, marketing: m, policyVersion: COOKIE_CONSENT_VERSION }),
      keepalive: true,
    }).catch(() => undefined);
    if (!a) clearAnalyticsIdentifiers();
    window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
    setOpen(false);
  };

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="consent-title" className="cz-consent fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-lg border border-line bg-surface p-5 shadow-md md:inset-x-6 md:bottom-6 md:p-6">
      <h2 id="consent-title" className="font-semibold">
        Çerez tercihleri
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Sitenin çalışması için zorunlu çerezleri kullanıyoruz. Ziyaretleri ölçmek (analitik) ve size uygun içerik sunmak (pazarlama) için
        çerezleri yalnızca onay vermeniz halinde kullanırız.
        {cookiePolicyHref || privacyNoticeHref ? ' Ayrıntılar: ' : null}
        {cookiePolicyHref ? (
          <Link href={cookiePolicyHref} className="underline underline-offset-4">
            çerez politikası
          </Link>
        ) : null}
        {cookiePolicyHref && privacyNoticeHref ? ', ' : null}
        {privacyNoticeHref ? (
          <Link href={privacyNoticeHref} className="underline underline-offset-4">
            aydınlatma metni
          </Link>
        ) : null}
        {cookiePolicyHref || privacyNoticeHref ? '.' : null}
      </p>
      {details ? (
        <fieldset className="mt-4 grid gap-3 text-sm">
          <legend className="sr-only">Çerez kategorileri</legend>
          <label className="flex gap-3">
            <Checkbox checked disabled />
            <span>
              <span className="font-medium">Zorunlu</span> — oturum, güvenlik ve bu tercihin saklanması. Kapatılamaz.
            </span>
          </label>
          <label className="flex gap-3">
            <Checkbox checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
            <span>
              <span className="font-medium">Analitik</span> — hangi sayfaların ziyaret edildiğini anonim istatistiklerle ölçmek.
            </span>
          </label>
          <label className="flex gap-3">
            <Checkbox checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
            <span>
              <span className="font-medium">Pazarlama</span> — ilgi alanınıza uygun eğitim duyuruları göstermek.
            </span>
          </label>
        </fieldset>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => save(false, false)}>
          Reddet
        </Button>
        <Button size="sm" variant="outline" onClick={() => save(true, true)}>
          Tümünü kabul et
        </Button>
        {details ? (
          <Button size="sm" onClick={() => save(analytics, marketing)}>
            Seçimimi kaydet
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setDetails(true)}>
            Tercihleri yönet
          </Button>
        )}
      </div>
    </div>
  );
}

export function ConsentSettingsLink() {
  return (
    <button type="button" className="underline-offset-4 hover:underline" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}>
      Çerez tercihleri
    </button>
  );
}
