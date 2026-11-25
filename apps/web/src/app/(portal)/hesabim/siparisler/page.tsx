import { Badge, Card, CardBody, EmptyState, type Tone } from '@cozomia/ui';
import { ORDER_STATUS_LABELS } from '@cozomia/validation';
import { type Metadata } from 'next';
import Link from 'next/link';
import { serverApi } from '@/lib/api/server';
import { type BuyerOrder, formatTl } from '@/lib/commerce-types';

export const metadata: Metadata = { title: 'Siparişlerim', robots: { index: false } };

const TONE: Record<BuyerOrder['status'], Tone> = { AWAITING_PAYMENT: 'warning', PAID: 'success', PARTIALLY_REFUNDED: 'info', REFUNDED: 'neutral', CANCELLED: 'neutral', EXPIRED: 'neutral' };
const dateFmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export default async function OrdersPage() {
  const orders = (await serverApi<{ data: BuyerOrder[] }>('/me/orders'))?.data ?? [];
  return (
    <div className="grid gap-8">
      <h1 className="font-display text-4xl font-medium">Siparişlerim</h1>
      {orders.length ? (
        <ul className="grid gap-4">
          {orders.map((o) => (
            <li key={o.id}>
              <Card>
                <CardBody className="grid gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-semibold">
                      {o.number} <span className="ml-2 text-sm font-normal text-muted">{dateFmt.format(new Date(o.placedAt))}</span>
                    </p>
                    <Badge tone={TONE[o.status]}>{ORDER_STATUS_LABELS[o.status]}</Badge>
                  </div>
                  <ul className="grid gap-1 text-sm">
                    {o.items.map((i) => (
                      <li key={i.id} className="flex justify-between gap-4">
                        <span>{i.name}</span>
                        <span className="tabular-nums">
                          {formatTl(i.totalMinor)}
                          {i.refundedMinor ? <span className="ml-2 text-muted">(iade {formatTl(i.refundedMinor)})</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center justify-between border-t border-line pt-3 text-sm">
                    <span className="font-semibold tabular-nums">Toplam {formatTl(o.totalMinor)}</span>
                    {o.status === 'AWAITING_PAYMENT' ? <Link href={`/odeme/sonuc?siparis=${o.id}`}>Ödemeyi tamamla</Link> : null}
                  </div>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Henüz siparişiniz yok">
          <Link href="/egitimler">Eğitimlerimize göz atın</Link>
        </EmptyState>
      )}
    </div>
  );
}
