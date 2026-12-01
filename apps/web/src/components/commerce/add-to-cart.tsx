'use client';

import { Alert } from '@cozomia/ui';
import { Gift } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { CART_CHANGED_EVENT, formatDate, formatTl, type PublicProgram } from '@/lib/commerce-types';

/** Cohort choice + price + "add to cart". Availability is re-checked by the API on every step. */
export function AddToCart({ program }: { program: PublicProgram }) {
  const router = useRouter();
  const options = program.cohorts;
  const [cohortId, setCohortId] = useState<string | null>(options.find((c) => c.purchasable)?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = options.find((c) => c.id === cohortId) ?? null;
  const price = options.length ? selected?.price : program.price;
  const canBuy = Boolean(program.productId) && (options.length ? Boolean(selected?.purchasable) : program.purchasable);

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/cart/items', { method: 'POST', body: { productId: program.productId, cohortId, quantity: 1 } });
      window.dispatchEvent(new Event(CART_CHANGED_EVENT));
      router.push('/sepet');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5">
      {options.length ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Dönem seçin</legend>
          {options.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-start gap-3 rounded-[14px] border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
              <input type="radio" name="cohort" value={c.id} checked={cohortId === c.id} disabled={!c.purchasable} onChange={() => setCohortId(c.id)} className="mt-1 accent-[var(--cz-accent)]" />
              <span className="grid gap-0.5 text-sm">
                <span className="font-medium">{c.name}</span>
                <span className="text-muted">
                  {c.startsAt ? formatDate(c.startsAt) : 'Tarih yakında'}
                  {c.seatsLeft !== null ? ` · ${c.seatsLeft ? `${c.seatsLeft} kontenjan` : 'Kontenjan doldu'}` : ''}
                </span>
                {!c.purchasable && c.seatsLeft !== 0 ? <span className="text-muted">Kayıtlar kapalı</span> : null}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {price ? (
        <p className="cz-price">
          <span className="cz-num">{formatTl(price.amountMinor)}</span>
          {typeof price.regularMinor === 'number' ? <s className="text-muted tabular-nums">{formatTl(price.regularMinor)}</s> : null}
          {price.label ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs">{price.label}</span> : null}
        </p>
      ) : (
        <p className="text-muted">Fiyat bilgisi yakında.</p>
      )}
      <p className="-mt-3 text-xs text-muted">
        KDV dahil.
        {price?.validTo && price.regularMinor ? ` Bu fiyat ${formatDate(new Date(Date.parse(price.validTo) - 1).toISOString())} sonuna kadar geçerli.` : ''}
      </p>
      {program.gifts?.length ? (
        <p className="-mt-1 flex items-start gap-2 rounded-[12px] bg-accent-soft/60 px-3 py-2 text-sm">
          <Gift className="mt-0.5 size-4 flex-none text-accent" aria-hidden />
          <span>
            Hediye:{' '}
            {program.gifts.map((g, i) => (
              <span key={g.slug}>
                {i ? ', ' : ''}
                <Link href={`/egitimler/${g.slug}`} className="font-semibold underline-offset-4 hover:underline">
                  {g.title}
                </Link>
              </span>
            ))}{' '}
            — ömür boyu erişim, kayıtla birlikte hesabınıza tanımlanır.
          </span>
        </p>
      ) : null}

      {error ? <Alert tone="danger">{error}</Alert> : null}
      <button type="button" className="cz-btn cz-btn--red cz-btn--block disabled:cursor-not-allowed disabled:opacity-50" onClick={add} disabled={!canBuy || busy} aria-busy={busy} data-track="cta" data-track-label="Sepete ekle">
        {busy ? 'Ekleniyor…' : canBuy ? 'Sepete ekle' : 'Şu anda kayıt alınmıyor'}
      </button>
    </div>
  );
}

/**
 * One-click purchase for listing cards (lifelong courses, ADR-047): adds the first purchasable
 * option to the cart and opens it. Falls back to the programme page when it cannot be bought.
 */
export function BuyNowButton({ program, className = 'cz-btn cz-btn--red cz-btn--sm' }: { program: PublicProgram; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cohort = program.cohorts.find((c) => c.purchasable) ?? null;
  const canBuy = Boolean(program.productId) && program.purchasable;
  if (!canBuy)
    return (
      <Link href={`/egitimler/${program.slug}`} className="cz-btn cz-btn--ghost cz-btn--sm">
        İncele<span className="sr-only">: {program.title}</span>
      </Link>
    );
  const buy = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/cart/items', { method: 'POST', body: { productId: program.productId, cohortId: cohort?.id ?? null, quantity: 1 } });
      window.dispatchEvent(new Event(CART_CHANGED_EVENT));
      router.push('/sepet');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <span className="grid justify-items-start gap-1.5">
      <button type="button" className={className} onClick={buy} disabled={busy} aria-busy={busy} data-track="cta" data-track-label="Satın al">
        {busy ? 'Ekleniyor…' : 'Satın al'}
        <span className="sr-only">: {program.title}</span>
      </button>
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}
