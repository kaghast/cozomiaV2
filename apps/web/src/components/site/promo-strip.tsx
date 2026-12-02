'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { type Promotion, promoDeadline } from '@/lib/promotions';

const DISMISS_KEY = 'cz:promo-dismissed';

/**
 * Announcement strip under the header for the strongest live discount (ADR-055). Sticky with the
 * header; it hides itself once the campaign ends (pages can be cached for a minute) and can be
 * closed for the rest of the visit.
 */
export function PromoStrip({ promo }: { promo: Promotion | null }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!promo) return;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === promo.id;
    } catch {
      /* storage unavailable */
    }
    const left = new Date(promo.endsAt).getTime() - Date.now();
    if (dismissed || left <= 0) return setHidden(true);
    const t = setTimeout(() => setHidden(true), Math.min(left, 2_147_483_000));
    return () => clearTimeout(t);
  }, [promo]);

  if (!promo || hidden) return null;
  const scope = promo.allPrograms ? 'Tüm eğitimlerde' : promo.programs.length === 1 ? promo.programs[0]!.title : 'Seçili eğitimlerde';
  const href = promo.programs.length === 1 ? `/egitimler/${promo.programs[0]!.slug}` : '/egitimler#kampanya';
  return (
    <div className="cz-promo-strip" role="region" aria-label="Kampanya duyurusu">
      <div className="cz-container">
        <p>
          <span className="cz-promo-strip__badge">%{promo.percent} indirim</span>
          <span className="cz-promo-strip__text">
            <strong>{promo.name}</strong> · {scope} · Son gün {promoDeadline(promo.endsAt)}
          </span>
          <Link href={href} className="cz-promo-strip__link" data-track="cta" data-track-label={`Kampanya şeridi · ${promo.name}`}>
            İndirimli eğitimler <span aria-hidden="true">→</span>
          </Link>
        </p>
        <button
          type="button"
          className="cz-promo-strip__close"
          aria-label="Duyuruyu kapat"
          onClick={() => {
            try {
              sessionStorage.setItem(DISMISS_KEY, promo.id);
            } catch {
              /* storage unavailable */
            }
            setHidden(true);
          }}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
