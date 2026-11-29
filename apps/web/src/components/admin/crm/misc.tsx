'use client';

import { type PageMeta } from '@cozomia/shared';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Field, Input, Select, Spinner, Table, Td, Textarea, Th } from '@cozomia/ui';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter } from 'next-intl';
import { useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { formatMoney, fullName, LifecycleBadge, StaffSelect } from './shared';
import { DeleteButton, NotesPanel, type NoteDto, TaskRow } from './work-panels';
import { DigitsInput, formatPhone, PhoneInput } from '@/components/forms/masked-inputs';

/* ───────────── Companies ───────────── */

interface CompanyRow {
  id: string;
  name: string;
  sector: string | null;
  website: string | null;
  owner: { email: string } | null;
  _count: { contacts: number; leads: number };
}

export function CompaniesTable({ canCreate }: { canCreate: boolean }) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [f, setF] = useState({ q: '', page: 1 });
  const [name, setName] = useState('');
  const list = useQuery({
    queryKey: ['crm', 'companies', f],
    queryFn: () => api<{ data: CompanyRow[]; meta: PageMeta }>(`/crm/companies?page=${f.page}&pageSize=25${f.q ? `&q=${encodeURIComponent(f.q)}` : ''}`),
    placeholderData: keepPreviousData,
  });
  const create = useMutation({
    mutationFn: () => api('/crm/companies', { method: 'POST', body: { name } }),
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['crm', 'companies'] });
    },
  });
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-line p-4">
        <form
          role="search"
          className="min-w-56 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setF({ q: q.trim(), page: 1 });
          }}
        >
          <Input aria-label="Kurum ara" type="search" placeholder="Kurum adı" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        {canCreate ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }}
          >
            <Input aria-label="Yeni kurum adı" placeholder="Yeni kurum adı" value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="outline" loading={create.isPending}>
              Ekle
            </Button>
          </form>
        ) : null}
      </div>
      {create.error ? <Alert tone="danger" className="m-4">{errorMessage(create.error)}</Alert> : null}
      {list.isPending ? <Spinner className="m-6 size-6" /> : null}
      {list.data && !list.data.data.length ? <EmptyState title="Kurum yok" /> : null}
      {list.data?.data.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Kurum</Th>
                <Th>Sektör</Th>
                <Th>Kişi</Th>
                <Th>Fırsat</Th>
                <Th>Sorumlu</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((c) => (
                <tr key={c.id} className="hover:bg-sunken/60">
                  <Td>
                    <Link href={`/yonetim/kurumlar/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                      {c.name}
                    </Link>
                  </Td>
                  <Td className="text-muted">{c.sector ?? '—'}</Td>
                  <Td className="tabular-nums">{c._count.contacts}</Td>
                  <Td className="tabular-nums">{c._count.leads}</Td>
                  <Td className="text-muted">{c.owner?.email ?? '—'}</Td>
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

interface CompanyDetailDto {
  id: string;
  name: string;
  taxNumber: string | null;
  taxOffice: string | null;
  sector: string | null;
  size: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  ownerId: string | null;
  contacts: { id: string; firstName: string; lastName: string; email: string | null; jobTitle: string | null; lifecycle: string }[];
  leads: { id: string; title: string; value: number | null; stage: { name: string; category: string } }[];
  notes: NoteDto[];
}

export function CompanyDetail({ id, perms }: { id: string; perms: { update: boolean; delete: boolean } }) {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['crm', 'company', id], queryFn: () => api<{ data: CompanyDetailDto }>(`/crm/companies/${id}`).then((r) => r.data) });
  const [form, setForm] = useState<Record<string, string | null> | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => api(`/crm/companies/${id}`, { method: 'PUT', body: form }),
    onSuccess: () => {
      setErrors({});
      void qc.invalidateQueries({ queryKey: ['crm'] });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
    },
  });
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const c = q.data;
  const v = form ?? { name: c.name, taxNumber: c.taxNumber ?? '', taxOffice: c.taxOffice ?? '', sector: c.sector ?? '', size: c.size ?? '', website: c.website ?? '', email: c.email ?? '', phone: c.phone ?? '', address: c.address ?? '', ownerId: c.ownerId };
  const set = (k: string, val: string | null) => setForm({ ...v, [k]: val });
  const text = (k: string, label: string, type = 'text') => (
    <Field id={`co-${k}`} label={label} error={errors[k]}>
      <Input type={type} value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{c.name}</CardTitle>
          </CardHeader>
          <CardBody>
            <fieldset disabled={!perms.update} className="grid gap-4">
              {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
              {save.isSuccess && !form ? <Alert tone="success">Kaydedildi.</Alert> : null}
              <div className="grid gap-4 sm:grid-cols-2">
                {text('name', 'Kurum adı')}
                {text('sector', 'Sektör')}
                <Field id="co-taxNumber" label="Vergi numarası" error={errors.taxNumber}>
                  <DigitsInput maxLength={11} value={v.taxNumber ?? ''} onChange={(e) => set('taxNumber', e.target.value)} />
                </Field>
                {text('taxOffice', 'Vergi dairesi')}
                {text('website', 'Web sitesi', 'url')}
                {text('email', 'E-posta', 'email')}
                <Field id="co-phone" label="Telefon" error={errors.phone}>
                  <PhoneInput placeholder="0212 123 45 67" value={formatPhone(v.phone)} onChange={(e) => set('phone', e.target.value)} />
                </Field>
                {text('size', 'Çalışan sayısı')}
              </div>
              <Field id="co-address" label="Adres">
                <Textarea rows={2} value={v.address ?? ''} onChange={(e) => set('address', e.target.value)} />
              </Field>
              <div className="grid gap-1.5">
                <label htmlFor="co-owner" className="text-sm font-medium">
                  Sorumlu
                </label>
                <StaffSelect id="co-owner" value={v.ownerId} onChange={(val) => set('ownerId', val)} />
              </div>
              {perms.update ? (
                <div className="flex justify-between">
                  <Button loading={save.isPending} disabled={!form} onClick={() => save.mutate()}>
                    Kaydet
                  </Button>
                  {perms.delete ? (
                    <DeleteButton
                      label="Kurumu sil"
                      title="Kurum silinsin mi?"
                      description="Kişiler silinmez; kurum bağlantıları kaldırılır."
                      onConfirm={async () => {
                        await api(`/crm/companies/${id}`, { method: 'DELETE' });
                        void qc.invalidateQueries({ queryKey: ['crm'] });
                        router.push('/yonetim/kurumlar');
                      }}
                    />
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Notlar</CardTitle>
          </CardHeader>
          <CardBody>
            <NotesPanel target={{ companyId: id }} notes={c.notes} invalidate={[['crm', 'company', id]]} canEdit={perms.update} />
          </CardBody>
        </Card>
      </div>
      <aside className="grid content-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Kişiler</CardTitle>
          </CardHeader>
          <CardBody>
            <ul className="grid gap-2 text-sm">
              {c.contacts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2">
                  <Link href={`/yonetim/kisiler/${p.id}`} className="underline-offset-4 hover:underline">
                    {fullName(p)}
                    {p.jobTitle ? <span className="text-muted"> · {p.jobTitle}</span> : null}
                  </Link>
                  <LifecycleBadge value={p.lifecycle} />
                </li>
              ))}
              {!c.contacts.length ? <li className="text-muted">Kişi yok.</li> : null}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Fırsatlar</CardTitle>
          </CardHeader>
          <CardBody>
            <ul className="grid gap-2 text-sm">
              {c.leads.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <Link href={`/yonetim/firsatlar/${l.id}`} className="underline-offset-4 hover:underline">
                    {l.title}
                  </Link>
                  <span className="text-muted">{formatMoney(l.value)}</span>
                </li>
              ))}
              {!c.leads.length ? <li className="text-muted">Fırsat yok.</li> : null}
            </ul>
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}

/* ───────────── Tasks ───────────── */

export function TasksList() {
  const qc = useQueryClient();
  const [f, setF] = useState({ assignee: 'me', status: 'OPEN', due: '', page: 1 });
  const params = new URLSearchParams({ page: String(f.page), pageSize: '50' });
  if (f.assignee) params.set('assignee', f.assignee);
  if (f.status) params.set('status', f.status);
  if (f.due) params.set('due', f.due);
  const list = useQuery({ queryKey: ['crm', 'tasks', 'list', f], queryFn: () => api<{ data: Parameters<typeof TaskRow>[0]['t'][]; meta: PageMeta }>(`/crm/tasks?${params}`), placeholderData: keepPreviousData });
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-line p-4">
        <Select aria-label="Görevli" className="w-44" value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value, page: 1 })}>
          <option value="me">Bana atananlar</option>
          <option value="">Herkes</option>
        </Select>
        <Select aria-label="Durum" className="w-40" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}>
          <option value="OPEN">Açık</option>
          <option value="DONE">Tamamlanan</option>
          <option value="">Tümü</option>
        </Select>
        <Select aria-label="Tarih" className="w-44" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value, page: 1 })}>
          <option value="">Tüm tarihler</option>
          <option value="overdue">Gecikmiş</option>
          <option value="today">Bugün ve öncesi</option>
          <option value="week">7 gün içinde</option>
        </Select>
      </div>
      <CardBody>
        {list.isPending ? <Spinner className="size-6" /> : null}
        {list.data && !list.data.data.length ? <EmptyState title="Görev yok" /> : null}
        <ul className="divide-y divide-line">
          {list.data?.data.map((t) => <TaskRow key={t.id} t={t} showLinks onChanged={() => void qc.invalidateQueries({ queryKey: ['crm', 'tasks'] })} />)}
        </ul>
      </CardBody>
      {list.data ? <Pagination meta={list.data.meta} onPage={(page) => setF((x) => ({ ...x, page }))} /> : null}
    </Card>
  );
}

/* ───────────── Activity feed ───────────── */

interface FeedItem {
  id: string;
  type: string;
  label: string;
  channel: string;
  occurredAt: string;
  actor: string | null;
  metadata: Record<string, unknown> | null;
  contact: { id: string; firstName: string; lastName: string; email: string | null } | null;
}

const TYPE_FILTERS = [
  { value: '', label: 'Tümü' },
  { value: 'ACCOUNT_REGISTERED', label: 'Yeni hesaplar' },
  { value: 'FORM_SUBMITTED', label: 'Form gönderimleri' },
  { value: 'LEAD_CREATED,LEAD_STAGE_CHANGED', label: 'Fırsatlar' },
  { value: 'LOGIN,LOGOUT', label: 'Girişler' },
];

export function ActivityFeed() {
  const format = useFormatter();
  const [types, setTypes] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['crm', 'feed', types],
    queryFn: ({ pageParam }) => api<{ data: { items: FeedItem[]; nextBefore: string | null } }>(`/crm/activities?limit=50${types ? `&types=${types}` : ''}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`).then((r) => r.data),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Card>
      <div className="flex flex-wrap gap-1.5 border-b border-line p-4" role="group" aria-label="Tür filtresi">
        {TYPE_FILTERS.map((f) => (
          <button key={f.label} type="button" aria-pressed={types === f.value} onClick={() => setTypes(f.value)} className="rounded-full border border-line px-3 py-1 text-xs aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper">
            {f.label}
          </button>
        ))}
      </div>
      <CardBody>
        {q.isPending ? <Spinner className="size-6" /> : null}
        {!q.isPending && !items.length ? <EmptyState title="Etkinlik yok" /> : null}
        <Table>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <Td className="w-44 whitespace-nowrap text-muted">{format.dateTime(new Date(i.occurredAt), { dateStyle: 'short', timeStyle: 'short' })}</Td>
                <Td>
                  {i.contact ? (
                    <Link href={`/yonetim/kisiler/${i.contact.id}`} className="font-medium underline-offset-4 hover:underline">
                      {fullName(i.contact)}
                    </Link>
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  {i.label}
                  {i.metadata && 'title' in i.metadata ? <span className="text-muted"> · {String(i.metadata.title)}</span> : null}
                </Td>
                <Td>
                  <Badge>{i.channel}</Badge>
                </Td>
                <Td className="text-muted">{i.actor ?? ''}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {q.hasNextPage ? (
          <Button variant="outline" size="sm" className="mt-4" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            Daha eski
          </Button>
        ) : null}
      </CardBody>
    </Card>
  );
}
