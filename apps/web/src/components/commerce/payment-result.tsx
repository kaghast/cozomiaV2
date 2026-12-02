'use client';

import { Alert, Button, Spinner } from '@cozomia/ui';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { trackConversion, trackPurchase } from '@/components/site/consent-events';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type BuyerOrder, CART_CHANGED_EVENT, formatTl } from '@/lib/commerce-types';
import { goToPayment } from './checkout-form';

const PENDING_ATTEMPT = new Set(['CREATED', 'REDIRECTED', 'PROCESSING']);

/**
 * Shows the server's view of the order after the provider redirect — never the redirect itself.
 * Polls briefly while the payment is still being verified.
 */
export function PaymentResult() {
  const orderId = useSearchParams().get('siparis');
  const [started] = useState(() => Date.now());
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const q = useQuery({
    queryKey: ['me', 'order', orderId],
    enabled: Boolean(orderId),
    queryFn: () => api<{ data: BuyerOrder }>(`/me/orders/${orderId}`).then((r) => r.data),
    refetchInterval: (query) => {
      const o = query.state.data;
      const waiting = o?.status === 'AWAITING_PAYMENT' && o.lastAttempt && PENDING_ATTEMPT.has(o.lastAttempt.status);
      return waiting && Date.now() - started < 60_000 ? 2_000 : false;
    },
  });
  // Back from the provider: that attempt is over, so a retry must use a fresh Idempotency-Key.
  useEffect(() => {
    if (orderId) sessionStorage.removeItem(`cz_pay_${orderId}`);
  }, [orderId]);
  const paid = q.data && ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(q.data.status);
  useEffect(() => {
    if (paid) window.dispatchEvent(new Event(CART_CHANGED_EVENT));
  }, [paid]);
  useEffect(() => {
    if (paid && q.data && !sessionStorage.getItem(`cz_conv_${q.data.id}`)) {
      sessionStorage.setItem(`cz_conv_${q.data.id}`, '1');
      trackConversion('form_submit', 'purchase');
      trackPurchase({
        transactionId: q.data.number,
        value: q.data.totalMinor / 100,
        currency: 'TRY',
        items: q.data.items.map((i) => ({ id: i.id, name: i.name, price: i.totalMinor / 100 })),
      });
    }
  }, [paid, q.data]);

  if (!orderId) return <Alert tone="info">Sipariş bulunamadı. <Link href="/hesabim/siparisler">Siparişlerinize</Link> bakın.</Alert>;
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const o = q.data;
  const attempt = o.lastAttempt;
  const verifying = o.status === 'AWAITING_PAYMENT' && attempt && PENDING_ATTEMPT.has(attempt.status);

  const retry = async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      await goToPayment(o.id);
    } catch (err) {
      setRetryError(errorMessage(err));
      setRetrying(false);
    }
  };

  return (
    <div className="grid max-w-2xl gap-8">
      <div role="status" className="flex items-start gap-4">
        {paid ? (
          <CheckCircle2 className="size-10 shrink-0 text-success" aria-hidden />
        ) : verifying ? (
          <Clock className="size-10 shrink-0 text-warning" aria-hidden />
        ) : (
          <XCircle className="size-10 shrink-0 text-danger" aria-hidden />
        )}
        <div>
          <h1 className="font-display text-2xl sm:text-3xl">{paid ? 'Ödemeniz alındı' : verifying ? 'Ödemeniz doğrulanıyor' : o.status === 'EXPIRED' ? 'Sipariş süresi doldu' : 'Ödeme tamamlanmadı'}</h1>
          <p className="mt-3 text-lg text-muted">
            {paid
              ? `Sipariş ${o.number} onaylandı. Kaydınız oluşturuldu; onay e-postası gönderildi.`
              : verifying
                ? 'Bankanızdan gelen sonucu kontrol ediyoruz. Bu sayfa kendiliğinden güncellenir; birkaç dakika sürerse siparişlerinizden takip edebilirsiniz.'
                : o.status === 'EXPIRED'
                  ? 'Ödeme süresi içinde tamamlanmadı ve ayrılan kontenjan serbest bırakıldı. Sepetinizden yeniden sipariş oluşturabilirsiniz.'
                  : attempt?.failureMessage
                    ? `Bankanızın yanıtı: ${attempt.failureMessage}. Kartınızdan çekim yapılmadı; tekrar deneyebilirsiniz.`
                    : 'Ödeme sayfasından ayrıldınız. Tekrar deneyebilirsiniz.'}
          </p>
        </div>
      </div>

      <dl className="grid gap-2 rounded-lg border border-line bg-surface p-6 text-sm">
        {o.items.map((i) => (
          <div key={i.id} className="flex justify-between gap-4">
            <dt>{i.name}</dt>
            <dd className="tabular-nums">{formatTl(i.totalMinor)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-line pt-2 font-semibold">
          <dt>Toplam</dt>
          <dd className="tabular-nums">{formatTl(o.totalMinor)}</dd>
        </div>
      </dl>

      {retryError ? <Alert tone="danger">{retryError}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        {paid ? (
          <Button asChild>
            <Link href="/hesabim/siparisler">Siparişlerim</Link>
          </Button>
        ) : o.payable && !verifying ? (
          <Button onClick={retry} loading={retrying}>
            Tekrar dene
          </Button>
        ) : o.status === 'EXPIRED' ? (
          <Button asChild>
            <Link href="/sepet">Sepete dön</Link>
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href="/egitimler">Eğitimler</Link>
        </Button>
      </div>
    </div>
  );
}
