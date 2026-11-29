'use client';

import { type PageMeta } from '@cozomia/shared';
import {
  CATALOG_STATUSES,
  cohortUpsertSchema,
  DELIVERY_LABELS,
  PROGRAM_DELIVERIES,
  PROGRAM_KIND_LABELS,
  PROGRAM_KINDS,
  priceUpsertSchema,
  programUpsertSchema,
} from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, EmptyState, Field, Input, Label, Select, Spinner, Table, Td, Textarea, Th, type Tone } from '@cozomia/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { Pagination } from '@/components/admin/pagination';
import { MediaPicker } from '@/components/admin/cms/media-picker';
import { useApiForm } from '@/components/auth/use-api-form';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { formatTl } from '@/lib/commerce-types';
import { DeleteButton } from '../crm/work-panels';

export const STATUS_LABEL: Record<string, string> = { DRAFT: 'Taslak', PUBLISHED: 'Yayında', ARCHIVED: 'Arşivde' };
const STATUS_TONE: Record<string, Tone> = { DRAFT: 'neutral', PUBLISHED: 'success', ARCHIVED: 'warning' };
const COHORT_STATUS: Record<string, string> = { OPEN: 'Açık', CLOSED: 'Kapalı', CANCELLED: 'İptal' };

interface Cohort {
  id: string;
  name: string;
  capacity: number | null;
  status: 'OPEN' | 'CLOSED' | 'CANCELLED';
  enrollmentOpensAt: string | null;
  enrollmentClosesAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  seatsTaken: number;
}
interface Price {
  id: string;
  cohortId: string | null;
  amountMinor: number;
  label: string | null;
  validFrom: string | null;
  validTo: string | null;
  isActive: boolean;
}
interface ProgramDto {
  id: string;
  kind: (typeof PROGRAM_KINDS)[number];
  delivery: (typeof PROGRAM_DELIVERIES)[number];
  status: (typeof CATALOG_STATUSES)[number];
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  coverMediaId: string | null;
  cover: MediaDto | null;
  durationMinutes: number | null;
  level: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  landingPageId: string | null;
  giftProgramIds: string[];
  updatedAt: string;
  product: { id: string; sku: string; isActive: boolean; taxRateBp: number; prices: Price[] } | null;
  cohorts: Cohort[];
}

const dt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone: 'Europe/Istanbul' });
const fmt = (iso: string | null) => (iso ? dt.format(new Date(iso)) : '—');
/** ISO → value for <input type="datetime-local"> in the browser's zone. */
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const slugify = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c]!)
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);

export function ProgramsTable() {
  const [q, setQ] = useState('');
  const [f, setF] = useState({ q: '', status: '', page: 1 });
  const params = new URLSearchParams({ page: String(f.page), pageSize: '25' });
  if (f.q) params.set('q', f.q);
  if (f.status) params.set('status', f.status);
  const list = useQuery({ queryKey: ['catalog', 'programs', f], queryFn: () => api<{ data: ProgramDto[]; meta: PageMeta }>(`/admin/programs?${params}`), placeholderData: keepPreviousData });
  return (
    <Card>
      <form
        role="search"
        className="flex flex-wrap gap-2 border-b border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setF((x) => ({ ...x, q: q.trim(), page: 1 }));
        }}
      >
        <Input aria-label="Ara" type="search" placeholder="Başlık veya SKU" className="min-w-56 flex-1" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Durum" className="w-36" value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value, page: 1 }))}>
          <option value="">Tüm durumlar</option>
          {CATALOG_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
      </form>
      {list.isPending ? <Spinner className="m-6 size-6" /> : null}
      {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
      {list.data && !list.data.data.length ? <EmptyState title="Program yok" /> : null}
      {list.data?.data.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Program</Th>
                <Th>Tür</Th>
                <Th>Durum</Th>
                <Th>Dönemler</Th>
                <Th className="text-right">Fiyat</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((p) => {
                const prices = p.product?.prices.filter((x) => x.isActive) ?? [];
                const min = prices.length ? Math.min(...prices.map((x) => x.amountMinor)) : null;
                return (
                  <tr key={p.id}>
                    <Td>
                      <Link href={`/yonetim/programlar/${p.id}`} className="font-medium">
                        {p.title}
                      </Link>
                      <div className="font-mono text-xs text-muted">{p.product?.sku}</div>
                    </Td>
                    <Td>{PROGRAM_KIND_LABELS[p.kind]}</Td>
                    <Td>
                      <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                    </Td>
                    <Td className="text-sm">
                      {p.cohorts.length
                        ? p.cohorts.map((c) => (
                            <div key={c.id}>
                              {c.name} <span className="text-muted tabular-nums">({c.seatsTaken}{c.capacity ? `/${c.capacity}` : ''})</span>
                            </div>
                          ))
                        : '—'}
                    </Td>
                    <Td className="text-right tabular-nums">{min !== null ? formatTl(min) : '—'}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination meta={list.data.meta} onPage={(page) => setF((x) => ({ ...x, page }))} />
        </>
      ) : null}
    </Card>
  );
}

export function ProgramEditor({ id, canManage }: { id?: string; canManage: boolean }) {
  const q = useQuery({ queryKey: ['catalog', 'program', id], enabled: Boolean(id), queryFn: () => api<{ data: ProgramDto }>(`/admin/programs/${id}`).then((r) => r.data) });
  if (id && q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  return (
    <div className="grid gap-6">
      <ProgramForm program={q.data} canManage={canManage} />
      {q.data ? (
        <>
          <CohortsPanel program={q.data} canManage={canManage} />
          <PricesPanel program={q.data} canManage={canManage} />
        </>
      ) : null}
    </div>
  );
}

function ProgramForm({ program, canManage }: { program?: ProgramDto; canManage: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [media, setMedia] = useState<Record<string, MediaDto>>(program?.cover ? { [program.cover.id]: program.cover } : {});
  const { form, formError, handle } = useApiForm(programUpsertSchema, {
    defaultValues: {
      kind: program?.kind ?? 'PROGRAM',
      delivery: program?.delivery ?? 'SYNC',
      status: program?.status ?? 'DRAFT',
      title: program?.title ?? '',
      slug: program?.slug ?? '',
      summary: program?.summary ?? '',
      description: program?.description ?? '',
      coverMediaId: program?.coverMediaId ?? null,
      durationMinutes: program?.durationMinutes ?? undefined,
      level: program?.level ?? '',
      seoTitle: program?.seoTitle ?? '',
      seoDescription: program?.seoDescription ?? '',
      landingPageId: program?.landingPageId ?? null,
      giftProgramIds: program?.giftProgramIds ?? [],
      sku: program?.product?.sku ?? '',
      isPurchasable: program?.product?.isActive ?? true,
      taxRateBp: program?.product?.taxRateBp ?? 2000,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const onSubmit = handle(async (values) => {
    setSaved(false);
    const r = await api<{ data: ProgramDto }>(program ? `/admin/programs/${program.id}` : '/admin/programs', { method: program ? 'PUT' : 'POST', body: values });
    await qc.invalidateQueries({ queryKey: ['catalog'] });
    if (!program) router.push(`/yonetim/programlar/${r.data.id}`);
    else setSaved(true);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Program bilgileri</CardTitle>
      </CardHeader>
      <CardBody>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          {saved ? <Alert tone="success">Kaydedildi.</Alert> : null}
          <fieldset disabled={!canManage} className="grid gap-5">
            <div className="grid gap-5 md:grid-cols-2">
              <Field id="p-title" label="Başlık" error={errors.title?.message}>
                <Input
                  {...form.register('title', {
                    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                      if (!program && !form.formState.dirtyFields.slug) form.setValue('slug', slugify(e.target.value));
                    },
                  })}
                />
              </Field>
              <Field id="p-slug" label="Kısa ad (URL)" error={errors.slug?.message} hint="/egitimler/…">
                <Input {...form.register('slug')} />
              </Field>
            </div>
            <div className="grid gap-5 md:grid-cols-4">
              <Field id="p-kind" label="Tür">
                <Select {...form.register('kind')}>
                  {PROGRAM_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {PROGRAM_KIND_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="p-delivery" label="Format">
                <Select {...form.register('delivery')}>
                  {PROGRAM_DELIVERIES.map((k) => (
                    <option key={k} value={k}>
                      {DELIVERY_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="p-status" label="Durum">
                <Select {...form.register('status')}>
                  {CATALOG_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="p-duration" label="Süre (dakika)" error={errors.durationMinutes?.message}>
                <Input type="number" min={1} {...form.register('durationMinutes', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })} />
              </Field>
            </div>
            <Field id="p-summary" label="Kısa açıklama" error={errors.summary?.message}>
              <Textarea rows={2} {...form.register('summary')} />
            </Field>
            <Field id="p-description" label="Açıklama" error={errors.description?.message} hint="Paragrafları boş satırla ayırın.">
              <Textarea rows={8} {...form.register('description')} />
            </Field>
            <Field id="p-cover" label="Kapak görseli">
              <Controller
                control={form.control}
                name="coverMediaId"
                render={({ field }) => (
                  <MediaPicker
                    id="p-cover"
                    value={field.value}
                    media={media}
                    onChange={(v, dto) => {
                      if (dto) setMedia((m) => ({ ...m, [dto.id]: dto }));
                      field.onChange(v);
                    }}
                  />
                )}
              />
            </Field>
            <div className="grid gap-5 md:grid-cols-3">
              <Field id="p-sku" label="Ürün kodu (SKU)" error={errors.sku?.message}>
                <Input className="font-mono uppercase" {...form.register('sku', { setValueAs: (v: string) => v.toUpperCase() })} />
              </Field>
              <Field id="p-tax" label="KDV oranı" error={errors.taxRateBp?.message}>
                <Select {...form.register('taxRateBp', { valueAsNumber: true })}>
                  <option value={2000}>%20</option>
                  <option value={1000}>%10</option>
                  <option value={100}>%1</option>
                  <option value={0}>%0</option>
                </Select>
              </Field>
              <Field id="p-level" label="Seviye" error={errors.level?.message}>
                <Input placeholder="Başlangıç" {...form.register('level')} />
              </Field>
            </div>
            <label className="flex gap-3 text-sm">
              <Checkbox {...form.register('isPurchasable')} />
              <span>Satışa açık (kapalıyken sayfa yayında kalır ama sepete eklenemez)</span>
            </label>
            <div className="grid gap-5 md:grid-cols-2">
              <Field id="p-seo-title" label="SEO başlığı" error={errors.seoTitle?.message}>
                <Input {...form.register('seoTitle')} />
              </Field>
              <Field id="p-seo-desc" label="SEO açıklaması" error={errors.seoDescription?.message}>
                <Input {...form.register('seoDescription')} />
              </Field>
            </div>
            <LandingPageField value={form.watch('landingPageId') ?? null} onChange={(v) => form.setValue('landingPageId', v, { shouldDirty: true })} />
            <GiftProgramsField selfId={program?.id ?? null} value={form.watch('giftProgramIds') ?? []} onChange={(v) => form.setValue('giftProgramIds', v, { shouldDirty: true })} />
          </fieldset>
          {canManage ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={isSubmitting}>
                {program ? 'Kaydet' : 'Programı oluştur'}
              </Button>
              {program?.status === 'PUBLISHED' ? (
                <Link href={`/egitimler/${program.slug}`} target="_blank" className="text-sm">
                  Sitede görüntüle
                </Link>
              ) : null}
              {program ? (
                <span className="ml-auto">
                  <DeleteButton
                    label="Sil / arşivle"
                    title="Program silinsin mi?"
                    description="Satışı yapılmış programlar silinmez, arşive alınır; siparişler etkilenmez."
                    onConfirm={async () => {
                      await api(`/admin/programs/${program.id}`, { method: 'DELETE' });
                      router.push('/yonetim/programlar');
                    }}
                  />
                </span>
              ) : null}
            </div>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}

function CohortsPanel({ program, canManage }: { program: ProgramDto; canManage: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Cohort | 'new' | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['catalog', 'program', program.id] });
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Dönemler</CardTitle>
        {canManage && !editing ? (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            Dönem ekle
          </Button>
        ) : null}
      </CardHeader>
      {editing ? (
        <CardBody className="border-b border-line">
          <CohortForm programId={program.id} cohort={editing === 'new' ? undefined : editing} onDone={() => { setEditing(null); void refresh(); }} />
        </CardBody>
      ) : null}
      {program.cohorts.length ? (
        <Table>
          <thead>
            <tr>
              <Th>Dönem</Th>
              <Th>Tarihler</Th>
              <Th>Kayıt penceresi</Th>
              <Th className="text-right">Kontenjan</Th>
              <Th>Durum</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {program.cohorts.map((c) => (
              <tr key={c.id}>
                <Td className="font-medium">{c.name}</Td>
                <Td className="text-sm">
                  {fmt(c.startsAt)} – {fmt(c.endsAt)}
                </Td>
                <Td className="text-sm text-muted">
                  {c.enrollmentOpensAt || c.enrollmentClosesAt ? `${fmt(c.enrollmentOpensAt)} – ${fmt(c.enrollmentClosesAt)}` : 'Her zaman'}
                </Td>
                <Td className="text-right tabular-nums">
                  {c.seatsTaken}
                  {c.capacity ? ` / ${c.capacity}` : ' / ∞'}
                </Td>
                <Td>{COHORT_STATUS[c.status]}</Td>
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
      ) : (
        <EmptyState title="Dönem yok">Dönemi olmayan programlar dönem seçmeden satılır (ör. kendi hızında eğitimler).</EmptyState>
      )}
    </Card>
  );
}

function CohortForm({ programId, cohort, onDone }: { programId: string; cohort?: Cohort; onDone: () => void }) {
  const { form, formError, handle } = useApiForm(cohortUpsertSchema, {
    defaultValues: {
      name: cohort?.name ?? '',
      capacity: cohort?.capacity ?? undefined,
      status: cohort?.status ?? 'OPEN',
      enrollmentOpensAt: toLocal(cohort?.enrollmentOpensAt ?? null) as never,
      enrollmentClosesAt: toLocal(cohort?.enrollmentClosesAt ?? null) as never,
      startsAt: toLocal(cohort?.startsAt ?? null) as never,
      endsAt: toLocal(cohort?.endsAt ?? null) as never,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const toIso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
  const onSubmit = handle(async (v) => {
    const body = { ...v, enrollmentOpensAt: toIso(v.enrollmentOpensAt), enrollmentClosesAt: toIso(v.enrollmentClosesAt), startsAt: toIso(v.startsAt), endsAt: toIso(v.endsAt) };
    await api(cohort ? `/admin/cohorts/${cohort.id}` : `/admin/programs/${programId}/cohorts`, { method: cohort ? 'PUT' : 'POST', body });
    onDone();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="c-name" label="Dönem adı" error={errors.name?.message}>
          <Input placeholder="Ocak 2027" {...form.register('name')} />
        </Field>
        <Field id="c-capacity" label="Kontenjan" hint="Boş = sınırsız" error={errors.capacity?.message}>
          <Input type="number" min={1} {...form.register('capacity', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })} />
        </Field>
        <Field id="c-status" label="Durum">
          <Select {...form.register('status')}>
            {Object.entries(COHORT_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="c-start" label="Başlangıç" error={errors.startsAt?.message}>
          <Input type="datetime-local" {...form.register('startsAt')} />
        </Field>
        <Field id="c-end" label="Bitiş" error={errors.endsAt?.message}>
          <Input type="datetime-local" {...form.register('endsAt')} />
        </Field>
        <Field id="c-open" label="Kayıt açılışı" error={errors.enrollmentOpensAt?.message}>
          <Input type="datetime-local" {...form.register('enrollmentOpensAt')} />
        </Field>
        <Field id="c-close" label="Kayıt kapanışı" error={errors.enrollmentClosesAt?.message}>
          <Input type="datetime-local" {...form.register('enrollmentClosesAt')} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={isSubmitting}>
          {cohort ? 'Kaydet' : 'Dönem ekle'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Vazgeç
        </Button>
        {cohort ? (
          <span className="ml-auto">
            <DeleteButton
              label="Dönemi sil"
              title="Dönem silinsin mi?"
              description="Siparişi veya kaydı olan dönemler silinemez; kapatın ya da iptal edin."
              onConfirm={async () => {
                await api(`/admin/cohorts/${cohort.id}`, { method: 'DELETE' });
                onDone();
              }}
            />
          </span>
        ) : null}
      </div>
    </form>
  );
}

function PricesPanel({ program, canManage }: { program: ProgramDto; canManage: boolean }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['catalog', 'program', program.id] });
  const toggle = useMutation({
    mutationFn: (p: Price) => api(`/admin/prices/${p.id}`, { method: 'PATCH', body: { isActive: !p.isActive } }),
    onSuccess: refresh,
  });
  const prices = program.product?.prices ?? [];
  const cohortName = (id: string | null) => (id ? (program.cohorts.find((c) => c.id === id)?.name ?? '—') : 'Tüm dönemler');
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Fiyatlar</CardTitle>
        {canManage && !adding ? (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            Fiyat ekle
          </Button>
        ) : null}
      </CardHeader>
      {adding ? (
        <CardBody className="border-b border-line">
          <PriceForm program={program} onDone={() => { setAdding(false); void refresh(); }} />
        </CardBody>
      ) : null}
      <CardBody className="text-sm text-muted">KDV dahil fiyatlar. Geçerli birden fazla fiyat varsa dönem fiyatı önce gelir, sonra en düşük fiyat uygulanır (ör. erken kayıt). Satılmış fiyatlar değiştirilmez; yenisini ekleyip eskisini pasifleştirin.</CardBody>
      {toggle.error ? <Alert tone="danger">{errorMessage(toggle.error)}</Alert> : null}
      {prices.length ? (
        <Table>
          <thead>
            <tr>
              <Th className="text-right">Tutar</Th>
              <Th>Etiket</Th>
              <Th>Dönem</Th>
              <Th>Geçerlilik</Th>
              <Th>Durum</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {prices.map((p) => (
              <tr key={p.id} className={p.isActive ? undefined : 'opacity-60'}>
                <Td className="text-right font-medium tabular-nums">{formatTl(p.amountMinor)}</Td>
                <Td>{p.label ?? '—'}</Td>
                <Td>{cohortName(p.cohortId)}</Td>
                <Td className="text-sm text-muted">{p.validFrom || p.validTo ? `${fmt(p.validFrom)} – ${fmt(p.validTo)}` : 'Süresiz'}</Td>
                <Td>{p.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Pasif</Badge>}</Td>
                <Td className="text-right">
                  {canManage ? (
                    <Button size="sm" variant="ghost" onClick={() => toggle.mutate(p)} disabled={toggle.isPending}>
                      {p.isActive ? 'Pasifleştir' : 'Etkinleştir'}
                    </Button>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState title="Fiyat yok">Fiyatı olmayan program satın alınamaz.</EmptyState>
      )}
    </Card>
  );
}

function PriceForm({ program, onDone }: { program: ProgramDto; onDone: () => void }) {
  const { form, formError, handle } = useApiForm(priceUpsertSchema, { defaultValues: { amount: undefined as never, cohortId: null, label: '', validFrom: '' as never, validTo: '' as never, isActive: true } });
  const { errors, isSubmitting } = form.formState;
  const toIso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
  const onSubmit = handle(async (v) => {
    await api(`/admin/programs/${program.id}/prices`, { method: 'POST', body: { ...v, amount: v.amount / 100, validFrom: toIso(v.validFrom), validTo: toIso(v.validTo) } });
    onDone();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-5">
        <Field id="pr-amount" label="Tutar (TL, KDV dahil)" error={errors.amount?.message}>
          <Input inputMode="decimal" placeholder="2499,90" {...form.register('amount', { setValueAs: (v: string) => (v === '' ? undefined : Number(String(v).replace(/\./g, '').replace(',', '.'))) })} />
        </Field>
        <Field id="pr-label" label="Etiket" error={errors.label?.message}>
          <Input placeholder="Erken kayıt" {...form.register('label')} />
        </Field>
        <Field id="pr-cohort" label="Dönem">
          <Select {...form.register('cohortId', { setValueAs: (v) => v || null })}>
            <option value="">Tüm dönemler</option>
            {program.cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="pr-from" label="Başlangıç" error={errors.validFrom?.message}>
          <Input type="datetime-local" {...form.register('validFrom')} />
        </Field>
        <Field id="pr-to" label="Bitiş" error={errors.validTo?.message}>
          <Input type="datetime-local" {...form.register('validTo')} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={isSubmitting}>
          Fiyat ekle
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}

/**
 * Landing page (ADR-040): a CMS page whose sections (hero, cards, agenda, modules, enrolment, FAQ…)
 * replace the built-in programme layout at /egitimler/{slug}. Edited in Yönetim → Sayfalar.
 */
function LandingPageField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const pages = useQuery({
    queryKey: ['admin', 'pages', 'all-for-landing'],
    queryFn: () => api<{ data: { id: string; title: string; status: string; isHome?: boolean }[] }>('/cms/pages?pageSize=100').then((r) => r.data),
  });
  return (
    <div className="grid gap-1.5 rounded-md border border-line p-4">
      <Label htmlFor="p-landing">Landing sayfası</Label>
      <div className="flex flex-wrap items-center gap-3">
        <Select id="p-landing" className="max-w-md" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Yok — standart program sayfası</option>
          {pages.data
            ?.filter((p) => !p.isHome)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} {p.status !== 'PUBLISHED' ? '(taslak)' : ''}
              </option>
            ))}
        </Select>
        {value ? (
          <Link href={`/yonetim/sayfalar/${value}`} className="text-sm">
            Bölümleri düzenle
          </Link>
        ) : null}
      </div>
      <p className="text-xs text-muted">
        Seçilen sayfanın bölümleri program sayfasında gösterilir (sayfa yayında olmalı). Metinlerde {'{{baslangic}}'}, {'{{kontenjan}}'}, {'{{fiyat}}'}, {'{{sure}}'} ve {'{{donem}}'} güncel bilgilerle değiştirilir; “Kayıt ve bilgi formu” bölümü fiyatı ve sepete ekle düğmesini programdan alır.
      </p>
    </div>
  );
}

/** Gift programmes (ADR-041): every buyer also gets these, with lifetime access; a full refund takes them back. */
function GiftProgramsField({ selfId, value, onChange }: { selfId: string | null; value: string[]; onChange: (v: string[]) => void }) {
  const programs = useQuery({
    queryKey: ['catalog', 'programs', 'all-for-gifts'],
    queryFn: () => api<{ data: { id: string; title: string; status: string; kind: string }[] }>('/admin/programs?pageSize=100').then((r) => r.data),
  });
  const options = (programs.data ?? []).filter((p) => p.id !== selfId);
  return (
    <fieldset className="grid gap-2 rounded-md border border-line p-4">
      <legend className="px-1 text-sm font-medium">Hediye programlar</legend>
      <p className="text-xs text-muted">Bu programı satın alan herkes seçilen programlara da ömür boyu erişimle kaydedilir. Zaten kayıtlı olanlara ikinci kayıt açılmaz; satın alma tamamen iade edilirse hediye de kapanır.</p>
      {programs.isPending ? <Spinner className="size-4" /> : null}
      <div className="grid gap-1.5 sm:grid-cols-2">
        {options.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm">
            <Checkbox checked={value.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((x) => x !== p.id))} />
            <span>
              {p.title}
              {p.status !== 'PUBLISHED' ? <span className="text-muted"> (taslak)</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
