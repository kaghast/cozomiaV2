'use client';

import { type PageMeta } from '@cozomia/shared';
import { couponUpsertSchema } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, Checkbox, EmptyState, Field, Input, Select, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { useApiForm } from '@/components/auth/use-api-form';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { formatTl } from '@/lib/commerce-types';

interface CouponDto {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  maxRedemptions: number | null;
  perUserLimit: number | null;
  validFrom: string | null;
  validTo: string | null;
  productIds: string[];
  isActive: boolean;
  redemptions: number;
}

const dt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone: 'Europe/Istanbul' });
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

export function CouponsAdmin({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<CouponDto | 'new' | null>(null);
  const list = useQuery({ queryKey: ['catalog', 'coupons', page], queryFn: () => api<{ data: CouponDto[]; meta: PageMeta }>(`/admin/coupons?page=${page}&pageSize=25`), placeholderData: keepPreviousData });
  return (
    <div className="grid gap-4">
      {canManage && !editing ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditing('new')}>Yeni kupon</Button>
        </div>
      ) : null}
      {editing ? (
        <Card>
          <CardBody>
            <CouponForm
              coupon={editing === 'new' ? undefined : editing}
              onDone={() => {
                setEditing(null);
                void qc.invalidateQueries({ queryKey: ['catalog', 'coupons'] });
              }}
            />
          </CardBody>
        </Card>
      ) : null}
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
        {list.data && !list.data.data.length ? <EmptyState title="Kupon yok" /> : null}
        {list.data?.data.length ? (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Kod</Th>
                  <Th>İndirim</Th>
                  <Th className="text-right">Kullanım</Th>
                  <Th>Geçerlilik</Th>
                  <Th>Durum</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((c) => (
                  <tr key={c.id}>
                    <Td className="font-mono font-medium">{c.code}</Td>
                    <Td>{c.type === 'PERCENT' ? `%${c.value}` : formatTl(c.value)}{c.productIds.length ? <span className="text-muted"> · {c.productIds.length} ürün</span> : null}</Td>
                    <Td className="text-right tabular-nums">
                      {c.redemptions}
                      {c.maxRedemptions ? ` / ${c.maxRedemptions}` : ''}
                    </Td>
                    <Td className="text-sm text-muted">{c.validFrom || c.validTo ? `${c.validFrom ? dt.format(new Date(c.validFrom)) : '…'} – ${c.validTo ? dt.format(new Date(c.validTo)) : '…'}` : 'Süresiz'}</Td>
                    <Td>{c.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Pasif</Badge>}</Td>
                    <Td className="text-right">
                      {canManage ? (
                        <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                          Düzenle
                        </Button>
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination meta={list.data.meta} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </div>
  );
}

function CouponForm({ coupon, onDone }: { coupon?: CouponDto; onDone: () => void }) {
  const { form, formError, handle } = useApiForm(couponUpsertSchema, {
    defaultValues: {
      code: coupon?.code ?? '',
      type: coupon?.type ?? 'PERCENT',
      value: coupon ? (coupon.type === 'FIXED' ? coupon.value / 100 : coupon.value) : (undefined as never),
      maxRedemptions: coupon?.maxRedemptions ?? undefined,
      perUserLimit: coupon?.perUserLimit ?? 1,
      validFrom: toLocal(coupon?.validFrom ?? null) as never,
      validTo: toLocal(coupon?.validTo ?? null) as never,
      productIds: coupon?.productIds ?? [],
      isActive: coupon?.isActive ?? true,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const type = form.watch('type');
  const toIso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
  const onSubmit = handle(async (v) => {
    // The schema already converted FIXED values to kuruş; the API expects lira again.
    const body = { ...v, value: v.type === 'FIXED' ? v.value / 100 : v.value, validFrom: toIso(v.validFrom), validTo: toIso(v.validTo) };
    await api(coupon ? `/admin/coupons/${coupon.id}` : '/admin/coupons', { method: coupon ? 'PUT' : 'POST', body });
    onDone();
  });
  const num = { setValueAs: (v: string) => (v === '' || v === null ? null : Number(String(v).replace(',', '.'))) };
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="cp-code" label="Kod" error={errors.code?.message}>
          <Input className="font-mono uppercase" autoComplete="off" {...form.register('code')} />
        </Field>
        <Field id="cp-type" label="Tür">
          <Select {...form.register('type')}>
            <option value="PERCENT">Yüzde</option>
            <option value="FIXED">Sabit tutar</option>
          </Select>
        </Field>
        <Field id="cp-value" label={type === 'PERCENT' ? 'Yüzde (1–100)' : 'Tutar (TL)'} error={errors.value?.message}>
          <Input inputMode="decimal" {...form.register('value', num)} />
        </Field>
        <label className="flex items-end gap-3 pb-2 text-sm">
          <Checkbox {...form.register('isActive')} />
          <span>Aktif</span>
        </label>
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="cp-max" label="Toplam kullanım limiti" hint="Boş = sınırsız" error={errors.maxRedemptions?.message}>
          <Input type="number" min={1} {...form.register('maxRedemptions', num)} />
        </Field>
        <Field id="cp-per-user" label="Kişi başı limit" error={errors.perUserLimit?.message}>
          <Input type="number" min={1} {...form.register('perUserLimit', num)} />
        </Field>
        <Field id="cp-from" label="Başlangıç" error={errors.validFrom?.message}>
          <Input type="datetime-local" {...form.register('validFrom')} />
        </Field>
        <Field id="cp-to" label="Bitiş" error={errors.validTo?.message}>
          <Input type="datetime-local" {...form.register('validTo')} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" loading={isSubmitting}>
          {coupon ? 'Kaydet' : 'Kupon oluştur'}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
