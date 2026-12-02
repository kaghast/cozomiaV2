'use client';

import { useEffect, useState } from 'react';

function parts(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return { gün: Math.floor(m / 1440), saat: Math.floor((m % 1440) / 60), dakika: m % 60 };
}

/**
 * Time left until a campaign ends (ADR-056). Renders nothing on the server and until mounted, so
 * the cached page never shows a stale count; it updates every 20 seconds.
 */
export function PromoCountdown({ endsAt }: { endsAt: string }) {
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const end = new Date(endsAt).getTime();
    const tick = () => setLeft(end - Date.now());
    tick();
    const t = setInterval(tick, 20_000);
    return () => clearInterval(t);
  }, [endsAt]);

  if (left === null || left <= 0) return null;
  const p = parts(left);
  const label = `Kampanyanın bitmesine ${p.gün} gün ${p.saat} saat ${p.dakika} dakika`;
  return (
    <p className="cz-promo__countdown" aria-label={label}>
      {(Object.keys(p) as (keyof typeof p)[]).map((k) => (
        <span key={k} aria-hidden="true">
          <strong>{String(p[k]).padStart(2, '0')}</strong>
          {k}
        </span>
      ))}
    </p>
  );
}
