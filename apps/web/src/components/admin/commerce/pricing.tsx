'use client';

import { pricingRuleUpsertSchema } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, EmptyState, Field, Input, Spinner, Table, Td, Th } from '@cozomia/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarHeart } from 'lucide-react';
import { useState } from 'react';
import { useApiForm } from '@/components/auth/use-api-form';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { DeleteButton } from '../crm/work-panels';

interface RuleDto {
  id: string;
  name: string;
  percent: number;
  startsAt: string;
  endsAt: string;
  programIds: string[];
  isActive: boolean;
}

const dt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

/** National and notable days; a preset fills the name and the next occurrence (one full day). */
const SPECIAL_DAYS = [
  { name: 'Yılbaşı', month: 1, day: 1 },
  { name: '8 Mart Dünya Kadınlar Günü', month: 3, day: 8 },
  { name: '23 Nisan Ulusal Egemenlik ve Çocuk Bayramı', month: 4, day: 23 },
  { name: '19 Mayıs Gençlik ve Spor Bayramı', month: 5, day: 19 },
  { name: '30 Ağustos Zafer Bayramı', month: 8, day: 30 },
  { name: '29 Ekim Cumhuriyet Bayramı', month: 10, day: 29 },
  { name: '24 Kasım Öğretmenler Günü', month: 11, day: 24 },
];

function nextOccurrence(month: number, day: number, now = new Date()) {
  let start = new Date(now.getFullYear(), month - 1, day);
  if (new Date(start.getTime() + 86_400_000) <= now) start = new Date(now.getFullYear() + 1, month - 1, day);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

function ruleState(r: RuleDto, now = Date.now()): { label: string; tone: 'success' | 'info' | 'neutral' } {
  if (!r.isActive) return { label: 'Pasif', tone: 'neutral' };
  if (new Date(r.endsAt).getTime() <= now) return { label: 'Bitti', tone: 'neutral' };
  if (new Date(r.startsAt).getTime() > now) return { label: 'Planlandı', tone: 'info' };
  return { label: 'Şu an geçerli', tone: 'success' };
}

export function PricingAdmin({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<RuleDto | 'new' | { preset: (typeof SPECIAL_DAYS)[number] } | null>(null);
  const rules = useQuery({ queryKey: ['catalog', 'pricing-rules'], queryFn: () => api<{ data: RuleDto[] }>('/admin/pricing-rules').then((r) => r.data) });
  const programs = useQuery({
    queryKey: ['catalog', 'programs', 'all-for-rules'],
    queryFn: () => api<{ data: { id: string; title: string; status: string }[] }>('/admin/programs?pageSize=100').then((r) => r.data),
  });
  const programTitle = (id: string) => programs.data?.find((p) => p.id === id)?.title ?? '—';
  const done = () => {
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ['catalog', 'pricing-rules'] });
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Fiyat nasıl belirlenir?</CardTitle>
        </CardHeader>
        <CardBody className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-md border border-line p-4">
            <p className="font-medium">1 · Erken kayıt kademeleri</p>
            <p className="mt-1 text-muted">Programlar → Fiyatlar: normal fiyat tarihi ve “N gün kala” fiyatları. Kademe fiyatına özel gün indirimi eklenmez.</p>
          </div>
          <div className="rounded-md border border-line p-4">
            <p className="font-medium">2 · Özel gün indirimi</p>
            <p className="mt-1 text-muted">Bu sayfadaki kurallar, geçerli oldukları sürece normal fiyatı yüzde olarak düşürür. Aynı anda birden fazla kural varsa en yüksek oran uygulanır.</p>
          </div>
          <div className="rounded-md border border-line p-4">
            <p className="font-medium">3 · Kupon</p>
            <p className="mt-1 text-muted">Kuponlar sepette, bulunan fiyatın üzerine ayrıca uygulanır. Ödenmiş siparişlerin fiyatı hiçbir kuraldan etkilenmez.</p>
          </div>
        </CardBody>
      </Card>

      {canManage && !editing ? (
        <Card>
          <CardBody className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CalendarHeart className="size-4 text-accent" aria-hidden /> Hazır özel günler
              </p>
              <Button onClick={() => setEditing('new')}>Yeni kural</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {SPECIAL_DAYS.map((d) => (
                <Button key={d.name} size="sm" variant="outline" onClick={() => setEditing({ preset: d })}>
                  {d.name.split(' ').slice(0, 2).join(' ')}
                </Button>
              ))}
            </div>
          </CardBody>
        </Card>
      ) : null}

      {editing ? (
        <Card>
          <CardBody>
            <RuleForm
              key={editing === 'new' ? 'new' : 'preset' in editing ? editing.preset.name : editing.id}
              rule={editing !== 'new' && !('preset' in editing) ? editing : undefined}
              preset={editing !== 'new' && 'preset' in editing ? editing.preset : undefined}
              programs={programs.data ?? []}
              onDone={done}
            />
          </CardBody>
        </Card>
      ) : null}

      <Card>
        {rules.isPending ? <Spinner className="m-6 size-6" /> : null}
        {rules.error ? <Alert tone="danger">{errorMessage(rules.error)}</Alert> : null}
        {rules.data && !rules.data.length ? <EmptyState title="Özel gün kuralı yok">Yukarıdaki hazır günlerden biriyle başlayabilirsiniz.</EmptyState> : null}
        {rules.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Kural</Th>
                <Th className="text-right">İndirim</Th>
                <Th>Geçerlilik</Th>
                <Th>Kapsam</Th>
                <Th>Durum</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rules.data.map((r) => {
                const state = ruleState(r);
                return (
                  <tr key={r.id} className={state.tone === 'neutral' ? 'opacity-70' : undefined}>
                    <Td className="font-medium">{r.name}</Td>
                    <Td className="text-right tabular-nums">%{r.percent}</Td>
                    <Td className="text-sm text-muted">
                      {dt.format(new Date(r.startsAt))} – {dt.format(new Date(r.endsAt))}
                    </Td>
                    <Td className="text-sm">{r.programIds.length ? r.programIds.map(programTitle).join(', ') : 'Tüm eğitimler'}</Td>
                    <Td>
                      <Badge tone={state.tone}>{state.label}</Badge>
                    </Td>
                    <Td className="whitespace-nowrap text-right">
                      {canManage ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                            Düzenle
                          </Button>
                          <DeleteButton
                            label="Sil"
                            title={`“${r.name}” silinsin mi?`}
                            description="Kural hemen kalkar; daha önce bu indirimle verilmiş siparişler etkilenmez."
                            onConfirm={async () => {
                              await api(`/admin/pricing-rules/${r.id}`, { method: 'DELETE' });
                              done();
                            }}
                          />
                        </>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : null}
      </Card>
    </div>
  );
}

function RuleForm({ rule, preset, programs, onDone }: { rule?: RuleDto; preset?: (typeof SPECIAL_DAYS)[number]; programs: { id: string; title: string; status: string }[]; onDone: () => void }) {
  const win = preset ? nextOccurrence(preset.month, preset.day) : null;
  const { form, formError, handle } = useApiForm(pricingRuleUpsertSchema, {
    defaultValues: {
      name: rule?.name ?? preset?.name ?? '',
      percent: rule?.percent ?? (preset ? 20 : (undefined as never)),
      startsAt: (rule ? toLocal(rule.startsAt) : win ? toLocal(win.start.toISOString()) : '') as never,
      endsAt: (rule ? toLocal(rule.endsAt) : win ? toLocal(win.end.toISOString()) : '') as never,
      programIds: rule?.programIds ?? [],
      isActive: rule?.isActive ?? true,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const selected = form.watch('programIds') ?? [];
  const [scope, setScope] = useState<'all' | 'some'>(rule?.programIds.length ? 'some' : 'all');
  const onSubmit = handle(async (v) => {
    const body = { ...v, programIds: scope === 'all' ? [] : v.programIds, startsAt: new Date(v.startsAt).toISOString(), endsAt: new Date(v.endsAt).toISOString() };
    await api(rule ? `/admin/pricing-rules/${rule.id}` : '/admin/pricing-rules', { method: rule ? 'PUT' : 'POST', body });
    onDone();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)]">
        <Field id="pr-name" label="Kural adı" error={errors.name?.message}>
          <Input placeholder="23 Nisan indirimi" {...form.register('name')} />
        </Field>
        <Field id="pr-percent" label="İndirim (%)" hint="1–90" error={errors.percent?.message}>
          <Input inputMode="numeric" {...form.register('percent', { setValueAs: (v: string) => (v === '' ? undefined : Number(v)) })} />
        </Field>
        <Field id="pr-start" label="Başlangıç" error={errors.startsAt?.message}>
          <Input type="datetime-local" {...form.register('startsAt')} />
        </Field>
        <Field id="pr-end" label="Bitiş" error={errors.endsAt?.message}>
          <Input type="datetime-local" {...form.register('endsAt')} />
        </Field>
      </div>
      <fieldset className="grid gap-3 rounded-md border border-line p-4">
        <legend className="px-1 text-sm font-medium">Kapsam</legend>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="pr-scope" checked={scope === 'all'} onChange={() => setScope('all')} /> Tüm eğitimler
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="pr-scope" checked={scope === 'some'} onChange={() => setScope('some')} /> Seçilen eğitimler
          </label>
        </div>
        {scope === 'some' ? (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {programs.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={selected.includes(p.id)}
                  onChange={(e) => form.setValue('programIds', e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id), { shouldDirty: true })}
                />
                <span>
                  {p.title}
                  {p.status !== 'PUBLISHED' ? <span className="text-muted"> (taslak)</span> : null}
                </span>
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>
      <label className="flex items-center gap-3 text-sm">
        <Checkbox {...form.register('isActive')} />
        <span>Aktif</span>
      </label>
      <div className="flex gap-2">
        <Button type="submit" loading={isSubmitting}>
          {rule ? 'Kaydet' : 'Kural oluştur'}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
