'use client';

import { type PageMeta } from '@cozomia/shared';
import { ATTEMPT_STATUS_LABELS, ORDER_STATUS_LABELS, ORDER_STATUSES, RECOVERY_STATUS_LABELS, RECOVERY_STATUSES } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Field, Input, Select, Spinner, Table, Td, Textarea, Th, type Tone } from '@cozomia/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { formatTl } from '@/lib/commerce-types';

const STATUS_TONE: Record<string, Tone> = { AWAITING_PAYMENT: 'warning', PAID: 'success', PARTIALLY_REFUNDED: 'info', REFUNDED: 'neutral', CANCELLED: 'neutral', EXPIRED: 'neutral' };
const ATTEMPT_TONE: Record<string, Tone> = { SUCCEEDED: 'success', FAILED: 'danger', ABANDONED: 'warning', REDIRECTED: 'info', PROCESSING: 'info', CREATED: 'neutral', CANCELLED: 'neutral' };
const INVOICE_LABEL: Record<string, string> = { NOT_REQUIRED: 'Gerekmez', PENDING: 'Kesilecek', ISSUED: 'Kesildi', FAILED: 'Hata' };
const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const when = (iso: string | null | undefined) => (iso ? dtf.format(new Date(iso)) : '—');

interface OrderRow {
  id: string;
  number: string;
  status: string;
  totalMinor: number;
  placedAt: string;
  paidAt: string | null;
  attentionReason: string | null;
  invoiceStatus: string;
  user: { email: string };
  contact: { id: string; firstName: string; lastName: string } | null;
  _count: { items: number };
}

export function OrdersTable() {
  const [q, setQ] = useState('');
  const [f, setF] = useState({ q: '', status: '', attention: false, page: 1 });
  const params = new URLSearchParams({ page: String(f.page), pageSize: '25' });
  if (f.q) params.set('q', f.q);
  if (f.status) params.set('status', f.status);
  if (f.attention) params.set('attention', 'true');
  const list = useQuery({ queryKey: ['orders', f], queryFn: () => api<{ data: OrderRow[]; meta: PageMeta }>(`/admin/orders?${params}`), placeholderData: keepPreviousData });
  return (
    <Card>
      <form
        role="search"
        className="flex flex-wrap items-center gap-2 border-b border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setF((x) => ({ ...x, q: q.trim(), page: 1 }));
        }}
      >
        <Input aria-label="Ara" type="search" placeholder="Sipariş no, e-posta, ad" className="min-w-56 flex-1" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Durum" className="w-44" value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value, page: 1 }))}>
          <option value="">Tüm durumlar</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.attention} onChange={(e) => setF((x) => ({ ...x, attention: e.target.checked, page: 1 }))} />
          Yalnızca ilgi bekleyenler
        </label>
      </form>
      {list.isPending ? <Spinner className="m-6 size-6" /> : null}
      {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
      {list.data && !list.data.data.length ? <EmptyState title="Sipariş yok" /> : null}
      {list.data?.data.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Sipariş</Th>
                <Th>Müşteri</Th>
                <Th>Durum</Th>
                <Th>Fatura</Th>
                <Th className="text-right">Tutar</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((o) => (
                <tr key={o.id}>
                  <Td>
                    <Link href={`/yonetim/siparisler/${o.id}`} className="font-mono font-medium">
                      {o.number}
                    </Link>
                    <div className="text-xs text-muted">{when(o.placedAt)}</div>
                  </Td>
                  <Td>
                    {o.contact ? `${o.contact.firstName} ${o.contact.lastName}`.trim() : '—'}
                    <div className="text-xs text-muted">{o.user.email}</div>
                  </Td>
                  <Td>
                    <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS_LABELS[o.status as keyof typeof ORDER_STATUS_LABELS]}</Badge>
                    {o.attentionReason ? (
                      <Badge tone="danger" className="ml-1">
                        İlgi bekliyor
                      </Badge>
                    ) : null}
                  </Td>
                  <Td className="text-sm">{INVOICE_LABEL[o.invoiceStatus]}</Td>
                  <Td className="text-right tabular-nums">{formatTl(o.totalMinor)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={list.data.meta} onPage={(page) => setF((x) => ({ ...x, page }))} />
        </>
      ) : null}
    </Card>
  );
}

interface OrderDetailDto {
  id: string;
  number: string;
  status: string;
  placedAt: string;
  paidAt: string | null;
  expiresAt: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  couponCode: string | null;
  attentionReason: string | null;
  invoiceStatus: string;
  invoiceNumber: string | null;
  consents: { preInfoVersion: string; distanceSalesVersion: string; acceptedAt: string };
  billing: { type: string; fullName: string; email: string; phone: string; identityNumberMasked: string | null; companyName: string | null; taxOffice: string | null; taxNumber: string | null; address: string; city: string; district: string | null; country: string };
  user: { id: string; email: string };
  contact: { id: string; firstName: string; lastName: string } | null;
  items: { id: string; nameSnapshot: string; quantity: number; unitPriceMinor: number; discountMinor: number; totalMinor: number; refundedMinor: number; taxRateBp: number }[];
  payment: {
    provider: string;
    status: string;
    capturedMinor: number;
    refundedMinor: number;
    attempts: { id: string; attemptNo: number; status: string; createdAt: string; resolvedAt: string | null; failureMessage: string | null; cardFamily: string | null; cardLastFour: string | null; installment: number | null; providerPaymentId: string | null }[];
    refunds: { id: string; status: string; amountMinor: number; reason: string; createdAt: string; failureMessage: string | null }[];
  } | null;
  events: { id: string; type: string; fromStatus: string | null; toStatus: string | null; signatureValid: boolean | null; createdAt: string; attemptId: string | null }[];
  recoveries: { id: string; status: string; note: string | null; createdAt: string }[];
}

export function OrderDetail({ id, perms }: { id: string; perms: { refund: boolean; payments: boolean } }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders', 'detail', id], queryFn: () => api<{ data: OrderDetailDto }>(`/admin/orders/${id}`).then((r) => r.data) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['orders'] });
  const verify = useMutation({ mutationFn: (attemptId: string) => api(`/admin/payment-attempts/${attemptId}/verify`, { method: 'POST' }), onSuccess: refresh });
  const clear = useMutation({ mutationFn: () => api(`/admin/orders/${id}/attention`, { method: 'DELETE' }), onSuccess: refresh });
  const [tckn, setTckn] = useState<string | null>(null);

  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const o = q.data;
  const b = o.billing;
  const paid = ['PAID', 'PARTIALLY_REFUNDED'].includes(o.status);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-3xl font-medium">{o.number}</h1>
        <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS_LABELS[o.status as keyof typeof ORDER_STATUS_LABELS]}</Badge>
        <span className="text-sm text-muted">
          {when(o.placedAt)}
          {o.paidAt ? ` · ödendi ${when(o.paidAt)}` : ''}
        </span>
      </div>
      {o.attentionReason ? (
        <Alert tone="danger">
          <strong>İlgi bekliyor:</strong> {o.attentionReason}
          {perms.refund ? (
            <Button size="sm" variant="outline" className="ml-3" onClick={() => clear.mutate()} loading={clear.isPending}>
              Çözüldü olarak işaretle
            </Button>
          ) : null}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Kalemler</CardTitle>
          </CardHeader>
          <Table>
            <thead>
              <tr>
                <Th>Ürün</Th>
                <Th className="text-right">Birim</Th>
                <Th className="text-right">İndirim</Th>
                <Th className="text-right">Toplam</Th>
                <Th className="text-right">İade</Th>
              </tr>
            </thead>
            <tbody>
              {o.items.map((i) => (
                <tr key={i.id}>
                  <Td>
                    {i.nameSnapshot}
                    <div className="text-xs text-muted">KDV %{i.taxRateBp / 100}</div>
                  </Td>
                  <Td className="text-right tabular-nums">{formatTl(i.unitPriceMinor)}</Td>
                  <Td className="text-right tabular-nums">{i.discountMinor ? `−${formatTl(i.discountMinor)}` : '—'}</Td>
                  <Td className="text-right tabular-nums">{formatTl(i.totalMinor)}</Td>
                  <Td className="text-right tabular-nums">{i.refundedMinor ? formatTl(i.refundedMinor) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <CardBody>
            <dl className="ml-auto grid max-w-xs gap-1 text-sm">
              <Row k="Ara toplam" v={formatTl(o.subtotalMinor)} />
              {o.discountMinor ? <Row k={`İndirim${o.couponCode ? ` (${o.couponCode})` : ''}`} v={`−${formatTl(o.discountMinor)}`} /> : null}
              <Row k="Toplam" v={formatTl(o.totalMinor)} strong />
              <Row k="Dahil KDV" v={formatTl(o.taxMinor)} />
              {o.payment?.refundedMinor ? <Row k="İade edilen" v={formatTl(o.payment.refundedMinor)} /> : null}
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Fatura bilgileri</CardTitle>
          </CardHeader>
          <CardBody className="grid gap-1 text-sm">
            <p className="font-medium">{b.type === 'CORPORATE' ? b.companyName : b.fullName}</p>
            {b.type === 'CORPORATE' ? (
              <p>
                {b.taxOffice} V.D. · {b.taxNumber}
              </p>
            ) : (
              <p>
                T.C. {tckn ?? b.identityNumberMasked ?? '—'}
                {perms.refund && b.identityNumberMasked && !tckn ? (
                  <button
                    type="button"
                    className="ml-2 text-xs underline"
                    onClick={async () => setTckn((await api<{ data: { identityNumber: string | null } }>(`/admin/orders/${id}/identity`)).data.identityNumber)}
                  >
                    Göster (kayıt altına alınır)
                  </button>
                ) : null}
              </p>
            )}
            <p>
              {b.address}, {b.district ? `${b.district}/` : ''}
              {b.city}, {b.country}
            </p>
            <p>
              {b.email} · {b.phone}
            </p>
            <p className="mt-2 text-muted">
              Müşteri: {o.contact ? <Link href={`/yonetim/kisiler/${o.contact.id}`}>{`${o.contact.firstName} ${o.contact.lastName}`.trim()}</Link> : o.user.email}
            </p>
            <p className="text-xs text-muted">
              Sözleşmeler: ön bilgilendirme {o.consents.preInfoVersion}, mesafeli satış {o.consents.distanceSalesVersion} — {when(o.consents.acceptedAt)}
            </p>
          </CardBody>
          {perms.refund && paid ? <InvoiceBox order={o} onSaved={refresh} /> : <CardBody className="text-sm">Fatura: {INVOICE_LABEL[o.invoiceStatus]}</CardBody>}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ödeme denemeleri</CardTitle>
        </CardHeader>
        {verify.error ? <Alert tone="danger">{errorMessage(verify.error)}</Alert> : null}
        {o.payment?.attempts.length ? (
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>Durum</Th>
                <Th>Başlangıç</Th>
                <Th>Sonuç</Th>
                <Th>Kart</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {o.payment.attempts.map((a) => (
                <tr key={a.id}>
                  <Td className="tabular-nums">{a.attemptNo}</Td>
                  <Td>
                    <Badge tone={ATTEMPT_TONE[a.status]}>{ATTEMPT_STATUS_LABELS[a.status] ?? a.status}</Badge>
                    {a.failureMessage ? <div className="mt-1 text-xs text-danger">{a.failureMessage}</div> : null}
                  </Td>
                  <Td className="text-sm">{when(a.createdAt)}</Td>
                  <Td className="text-sm">{when(a.resolvedAt)}</Td>
                  <Td className="text-sm">{a.cardLastFour ? `${a.cardFamily ?? ''} •••• ${a.cardLastFour}${a.installment && a.installment > 1 ? ` · ${a.installment} taksit` : ''}` : '—'}</Td>
                  <Td className="text-right">
                    {perms.payments && a.status !== 'SUCCEEDED' && a.status !== 'CREATED' ? (
                      <Button size="sm" variant="ghost" onClick={() => verify.mutate(a.id)} loading={verify.isPending && verify.variables === a.id}>
                        Sağlayıcıdan doğrula
                      </Button>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Ödeme denemesi yok" />
        )}
      </Card>

      {perms.refund && paid && o.payment ? <RefundBox order={o} onDone={refresh} /> : null}

      {o.payment?.refunds.length ? (
        <Card>
          <CardHeader>
            <CardTitle>İadeler</CardTitle>
          </CardHeader>
          <Table>
            <tbody>
              {o.payment.refunds.map((r) => (
                <tr key={r.id}>
                  <Td className="text-sm">{when(r.createdAt)}</Td>
                  <Td>
                    <Badge tone={r.status === 'SUCCEEDED' ? 'success' : r.status === 'FAILED' ? 'danger' : 'info'}>{r.status === 'SUCCEEDED' ? 'Başarılı' : r.status === 'FAILED' ? 'Başarısız' : 'İşleniyor'}</Badge>
                  </Td>
                  <Td>
                    {r.reason}
                    {r.failureMessage ? <div className="text-xs text-danger">{r.failureMessage}</div> : null}
                  </Td>
                  <Td className="text-right tabular-nums">{formatTl(r.amountMinor)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Ödeme olay günlüğü</CardTitle>
        </CardHeader>
        <CardBody>
          <ol className="grid gap-1.5 font-mono text-xs">
            {o.events.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-3">
                <span className="text-muted">{when(e.createdAt)}</span>
                <span className="font-semibold">{e.type}</span>
                {e.fromStatus || e.toStatus ? (
                  <span>
                    {e.fromStatus ?? '∅'} → {e.toStatus}
                  </span>
                ) : null}
                {e.signatureValid === false ? <span className="text-danger">imza geçersiz</span> : null}
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'border-t border-line pt-1 font-semibold' : ''}`}>
      <dt className={strong ? undefined : 'text-muted'}>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}

function InvoiceBox({ order, onSaved }: { order: OrderDetailDto; onSaved: () => void }) {
  const [status, setStatus] = useState(order.invoiceStatus === 'NOT_REQUIRED' ? 'PENDING' : order.invoiceStatus);
  const [no, setNo] = useState(order.invoiceNumber ?? '');
  const save = useMutation({ mutationFn: () => api(`/admin/orders/${order.id}/invoice`, { method: 'PUT', body: { status, invoiceNumber: no || null } }), onSuccess: onSaved });
  return (
    <CardBody className="grid gap-3 border-t border-line">
      <p className="text-sm font-medium">Fatura (e-Arşiv sağlayıcısı seçilene kadar elle)</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field id="inv-status" label="Durum">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="PENDING">Kesilecek</option>
            <option value="ISSUED">Kesildi</option>
            <option value="FAILED">Hata</option>
          </Select>
        </Field>
        <Field id="inv-no" label="Fatura no">
          <Input value={no} onChange={(e) => setNo(e.target.value)} />
        </Field>
        <Button size="sm" onClick={() => save.mutate()} loading={save.isPending}>
          Kaydet
        </Button>
      </div>
      {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
      {save.isSuccess ? <p className="text-sm text-success">Kaydedildi.</p> : null}
    </CardBody>
  );
}

function RefundBox({ order, onDone }: { order: OrderDetailDto; onDone: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const items = order.items.filter((i) => i.totalMinor - i.refundedMinor > 0);
  const run = useMutation({
    mutationFn: () =>
      api('/admin/orders/' + order.id + '/refunds', {
        method: 'POST',
        body: {
          reason,
          items: Object.entries(amounts)
            .filter(([, v]) => v && Number(v.replace(',', '.')) > 0)
            .map(([orderItemId, v]) => ({ orderItemId, amount: Number(v.replace(',', '.')) })),
        },
      }),
    onSuccess: () => {
      setAmounts({});
      setReason('');
      onDone();
    },
  });
  if (!items.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>İade</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        <p className="text-sm text-muted">Kalem başına tam veya kısmi iade. Tamamen iade edilen kalemin eğitim kaydı iptal edilir. İade, kartın bağlı olduğu bankaya göre birkaç günde yansır.</p>
        {items.map((i) => {
          const left = i.totalMinor - i.refundedMinor;
          return (
            <div key={i.id} className="flex flex-wrap items-end gap-3">
              <Field id={`rf-${i.id}`} label={`${i.nameSnapshot} (en fazla ${formatTl(left)})`} className="min-w-72 flex-1">
                <Input inputMode="decimal" placeholder="0,00" value={amounts[i.id] ?? ''} onChange={(e) => setAmounts((a) => ({ ...a, [i.id]: e.target.value }))} />
              </Field>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAmounts((a) => ({ ...a, [i.id]: (left / 100).toFixed(2).replace('.', ',') }))}>
                Tamamı
              </Button>
            </div>
          );
        })}
        <Field id="rf-reason" label="İade nedeni">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {run.error ? <Alert tone="danger">{errorMessage(run.error)}</Alert> : null}
        <div>
          <Button variant="danger" onClick={() => run.mutate()} loading={run.isPending} disabled={!reason.trim() || !Object.values(amounts).some((v) => v)}>
            İadeyi başlat
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

/* ───────────── abandoned checkouts ───────────── */

interface AbandonedRow {
  id: string;
  number: string;
  placedAt: string;
  status: string;
  totalMinor: number;
  email: string;
  contact: { id: string; name: string } | null;
  recoveryStatus: string;
  recoveryNote: string | null;
  lastAttempt: { status: string; failureMessage: string | null; at: string } | null;
}

export function AbandonedCheckouts({ canUpdate }: { canUpdate: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ status: '', page: 1 });
  const params = new URLSearchParams({ page: String(f.page), pageSize: '25' });
  if (f.status) params.set('status', f.status);
  const list = useQuery({ queryKey: ['orders', 'abandoned', f], queryFn: () => api<{ data: AbandonedRow[]; meta: PageMeta }>(`/admin/abandoned-checkouts?${params}`), placeholderData: keepPreviousData });
  const act = useMutation({
    mutationFn: (v: { id: string; status: string; note: string }) => api(`/admin/orders/${v.id}/recovery`, { method: 'POST', body: { status: v.status, note: v.note || null } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders', 'abandoned'] }),
  });
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-line p-4">
        <Select aria-label="Takip durumu" className="w-48" value={f.status} onChange={(e) => setF({ status: e.target.value, page: 1 })}>
          <option value="">Tüm takip durumları</option>
          {RECOVERY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {RECOVERY_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </div>
      {list.isPending ? <Spinner className="m-6 size-6" /> : null}
      {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
      {act.error ? <Alert tone="danger">{errorMessage(act.error)}</Alert> : null}
      {list.data && !list.data.data.length ? <EmptyState title="Yarım kalan ödeme yok" /> : null}
      {list.data?.data.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Sipariş</Th>
                <Th>Müşteri</Th>
                <Th>Son deneme</Th>
                <Th className="text-right">Tutar</Th>
                <Th>Takip</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((r) => (
                <AbandonedRowView key={r.id} r={r} canUpdate={canUpdate} onAct={(status, note) => act.mutate({ id: r.id, status, note })} />
              ))}
            </tbody>
          </Table>
          <Pagination meta={list.data.meta} onPage={(page) => setF((x) => ({ ...x, page }))} />
        </>
      ) : null}
    </Card>
  );
}

function AbandonedRowView({ r, canUpdate, onAct }: { r: AbandonedRow; canUpdate: boolean; onAct: (status: string, note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <tr>
      <Td>
        <Link href={`/yonetim/siparisler/${r.id}`} className="font-mono font-medium">
          {r.number}
        </Link>
        <div className="text-xs text-muted">{when(r.placedAt)}</div>
      </Td>
      <Td>
        {r.contact ? <Link href={`/yonetim/kisiler/${r.contact.id}`}>{r.contact.name || r.email}</Link> : r.email}
        <div className="text-xs text-muted">{r.email}</div>
      </Td>
      <Td>
        {r.lastAttempt ? <Badge tone={ATTEMPT_TONE[r.lastAttempt.status]}>{ATTEMPT_STATUS_LABELS[r.lastAttempt.status] ?? r.lastAttempt.status}</Badge> : '—'}
        {r.lastAttempt?.failureMessage ? <div className="mt-1 text-xs text-danger">{r.lastAttempt.failureMessage}</div> : null}
      </Td>
      <Td className="text-right tabular-nums">{formatTl(r.totalMinor)}</Td>
      <Td className="min-w-64">
        {canUpdate ? (
          <div className="grid gap-1.5">
            <Select aria-label={`${r.number} takip durumu`} value={r.recoveryStatus} onChange={(e) => onAct(e.target.value, note)}>
              {RECOVERY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {RECOVERY_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Input aria-label={`${r.number} not`} placeholder={r.recoveryNote ?? 'Not (durum değişince kaydedilir)'} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        ) : (
          RECOVERY_STATUS_LABELS[r.recoveryStatus as keyof typeof RECOVERY_STATUS_LABELS]
        )}
      </Td>
    </tr>
  );
}
