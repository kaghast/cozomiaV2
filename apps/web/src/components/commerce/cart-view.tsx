'use client';

import { Alert, Button, Field, Input, Spinner } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, GraduationCap, Lock, ShoppingBag, Ticket, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { CART_CHANGED_EVENT, type CartDto, formatDate, formatTl } from '@/lib/commerce-types';
import { type CartSuggestion, EmptyCart } from './empty-cart';

export function useCart() {
  return useQuery({ queryKey: ['cart'], queryFn: () => api<{ data: CartDto }>('/cart').then((r) => r.data) });
}

export function CartView({ suggestions = [] }: { suggestions?: CartSuggestion[] }) {
  const qc = useQueryClient();
  const cart = useCart();
  const [code, setCode] = useState('');
  const update = (data: CartDto) => {
    qc.setQueryData(['cart'], data);
    window.dispatchEvent(new Event(CART_CHANGED_EVENT));
  };
  const remove = useMutation({ mutationFn: (id: string) => api<{ data: CartDto }>(`/cart/items/${id}`, { method: 'DELETE' }).then((r) => update(r.data)) });
  const coupon = useMutation({
    mutationFn: (c: string | null) => api<{ data: CartDto }>('/cart/coupon', c ? { method: 'PUT', body: { code: c } } : { method: 'DELETE' }).then((r) => update(r.data)),
    onSuccess: () => setCode(''),
  });

  if (cart.isPending) return <Spinner className="size-6" />;
  if (cart.error) return <Alert tone="danger">{errorMessage(cart.error)}</Alert>;
  const c = cart.data;
  if (!c.items.length) return <EmptyCart suggestions={suggestions} />;
  const blocked = c.items.some((i) => i.issue);

  return (
    <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
      <section aria-labelledby="sepet-kalemleri">
        <h2 id="sepet-kalemleri" className="sr-only">
          Sepetteki eğitimler
        </h2>
        <ul className="divide-y divide-line border-y border-line">
          {c.items.map((i) => (
            <li key={i.itemId} className="flex gap-4 py-5">
              <span className="grid size-12 flex-none place-items-center rounded-lg bg-sunken text-accent" aria-hidden>
                <GraduationCap className="size-6" strokeWidth={1.6} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{i.programSlug ? <Link href={`/egitimler/${i.programSlug}`}>{i.name}</Link> : i.name}</p>
                {i.cohortName ? (
                  <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-muted">
                    <CalendarDays className="size-3.5" aria-hidden />
                    {i.cohortName}
                    {i.startsAt ? ` · ${formatDate(i.startsAt)}` : ''}
                  </p>
                ) : null}
                {i.issue ? (
                  <p className="mt-2 text-sm text-danger" role="alert">
                    {i.issue}
                  </p>
                ) : null}
              </div>
              <div className="text-right tabular-nums">
                {i.discountMinor ? <s className="block text-sm text-muted">{formatTl(i.subtotalMinor)}</s> : null}
                <span className="font-semibold">{formatTl(i.totalMinor)}</span>
              </div>
              <Button variant="ghost" size="sm" aria-label={`${i.name} kalemini sil`} onClick={() => remove.mutate(i.itemId)} disabled={remove.isPending}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        {remove.error ? <Alert tone="danger">{errorMessage(remove.error)}</Alert> : null}
      </section>

      <aside aria-label="Sipariş özeti" className="grid content-start gap-5 rounded-lg border border-line bg-surface p-6">
        {c.coupon ? (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span>
              Kupon <strong>{c.coupon.code}</strong>
              {!c.coupon.valid && c.coupon.reason ? <span className="block text-danger">{c.coupon.reason}</span> : null}
            </span>
            <Button variant="ghost" size="sm" onClick={() => coupon.mutate(null)}>
              Kaldır
            </Button>
          </div>
        ) : (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) coupon.mutate(code.trim());
            }}
          >
            <Field id="kupon" label={<span className="inline-flex items-center gap-1.5"><Ticket className="size-4 text-accent" aria-hidden />Kupon kodu</span>} className="flex-1">
              <Input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
            </Field>
            <Button type="submit" variant="outline" loading={coupon.isPending}>
              Uygula
            </Button>
          </form>
        )}
        {coupon.error ? <Alert tone="danger">{errorMessage(coupon.error)}</Alert> : null}
        <Totals totals={c.totals} />
        {blocked ? <Alert tone="warning">Devam etmek için uygun olmayan kalemleri sepetten çıkarın.</Alert> : null}
        <Button asChild size="lg" className={blocked ? 'pointer-events-none opacity-50' : undefined} aria-disabled={blocked}>
          <Link href="/odeme" data-track="cta" data-track-label="Ödemeye geç">
            Ödemeye geç <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
        <p className="inline-flex items-center gap-2 text-xs text-muted">
          <Lock className="size-3.5" aria-hidden /> Ödeme iyzico güvencesinde, 3D Secure ile alınır.
        </p>
      </aside>
    </div>
  );
}

export function Totals({ totals }: { totals: CartDto['totals'] }) {
  return (
    <dl className="grid gap-2 text-sm">
      <div className="flex justify-between">
        <dt className="text-muted">Ara toplam</dt>
        <dd className="tabular-nums">{formatTl(totals.subtotalMinor)}</dd>
      </div>
      {totals.discountMinor ? (
        <div className="flex justify-between">
          <dt className="text-muted">İndirim</dt>
          <dd className="tabular-nums">−{formatTl(totals.discountMinor)}</dd>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
        <dt>Toplam</dt>
        <dd className="tabular-nums">{formatTl(totals.totalMinor)}</dd>
      </div>
      <div className="flex justify-between text-xs text-muted">
        <dt>Dahil KDV</dt>
        <dd className="tabular-nums">{formatTl(totals.taxMinor)}</dd>
      </div>
    </dl>
  );
}

/**
 * Header link with the number of items (client-side so public pages stay static). Visitors who
 * never had a cart or session cause no API call (the cart cookie is HttpOnly, so we ask once
 * per page load only when the visitor is signed in or has touched the cart in this tab).
 */
export function CartLink({ iconOnly = false }: { iconOnly?: boolean }) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const load = () =>
      api<{ data: CartDto }>('/cart')
        .then((r) => {
          setCount(r.data.items.length);
          sessionStorage.setItem('cz_has_cart', r.data.items.length ? '1' : '');
        })
        .catch(() => setCount(null));
    const signedIn = document.cookie.split('; ').some((c) => c.startsWith('cz_csrf='));
    if (signedIn || sessionStorage.getItem('cz_has_cart')) void load();
    const onChange = () => void load();
    window.addEventListener(CART_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CART_CHANGED_EVENT, onChange);
  }, []);
  return (
    <Link
      href="/sepet"
      className={iconOnly ? 'cz-icon-btn relative' : 'relative inline-flex items-center gap-1.5 whitespace-nowrap px-1 py-1.5 text-sm font-medium text-ink hover:text-accent'}
      aria-label={count ? `Sepet, ${count} eğitim` : 'Sepet'}
      title="Sepet"
    >
      <ShoppingBag className="size-[18px]" strokeWidth={1.8} aria-hidden />
      {iconOnly ? null : <span className="hidden xl:inline">Sepet</span>}
      {count ? (
        <span className={iconOnly ? 'absolute -right-1 -top-1 min-w-[18px] rounded-full bg-accent px-1 text-center text-[11px] leading-[18px] text-accent-contrast tabular-nums' : 'rounded-full bg-accent px-1.5 text-xs leading-5 text-accent-contrast tabular-nums'}>
          {count}
        </span>
      ) : null}
    </Link>
  );
}
