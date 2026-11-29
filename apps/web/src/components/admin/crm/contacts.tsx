'use client';

import { type PageMeta } from '@cozomia/shared';
import { CONTACT_LIFECYCLES, LIFECYCLE_LABELS } from '@cozomia/validation';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Checkbox,
  EmptyState,
  Field,
  Input,
  Select,
  Spinner,
  Table,
  Td,
  Th,
  type Tone,
} from '@cozomia/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter } from 'next-intl';
import { useEffect, useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { DownloadButton, formatMoney, fullName, LifecycleBadge, StaffSelect, Timeline } from './shared';
import { DeleteButton, NotesPanel, type NoteDto, TasksPanel } from './work-panels';
import { formatPhone, PhoneInput } from '@/components/forms/masked-inputs';

interface TagDto {
  id: string;
  name: string;
  color: string;
}

interface ContactRow {
  id: string;
  type: 'INDIVIDUAL' | 'CORPORATE';
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  lifecycle: string;
  lastActivityAt: string | null;
  createdAt: string;
  userId: string | null;
  company: { id: string; name: string } | null;
  owner: { id: string; email: string } | null;
  tags: TagDto[];
}

export function useTags() {
  return useQuery({ queryKey: ['crm', 'tags'], queryFn: () => api<{ data: (TagDto & { _count: { contacts: number } })[] }>('/crm/tags').then((r) => r.data) });
}

export function ContactsTable({ canExport }: { canExport: boolean }) {
  const format = useFormatter();
  const tags = useTags();
  const [q, setQ] = useState('');
  const [f, setF] = useState({ q: '', lifecycle: '', tagId: '', ownerId: '', type: '', page: 1 });
  const params = new URLSearchParams({ page: String(f.page), pageSize: '25' });
  for (const k of ['q', 'lifecycle', 'tagId', 'ownerId', 'type'] as const) if (f[k]) params.set(k, f[k]);
  const list = useQuery({ queryKey: ['crm', 'contacts', f], queryFn: () => api<{ data: ContactRow[]; meta: PageMeta }>(`/crm/contacts?${params}`), placeholderData: keepPreviousData });
  const exportParams = new URLSearchParams(params);
  exportParams.delete('page');
  exportParams.delete('pageSize');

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
        <Input aria-label="Ara" type="search" placeholder="Ad, e-posta, telefon, kurum" className="min-w-56 flex-1" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Aşama" className="w-36" value={f.lifecycle} onChange={(e) => setF((x) => ({ ...x, lifecycle: e.target.value, page: 1 }))}>
          <option value="">Tüm aşamalar</option>
          {CONTACT_LIFECYCLES.map((l) => (
            <option key={l} value={l}>
              {LIFECYCLE_LABELS[l]}
            </option>
          ))}
        </Select>
        <Select aria-label="Tür" className="w-32" value={f.type} onChange={(e) => setF((x) => ({ ...x, type: e.target.value, page: 1 }))}>
          <option value="">Tüm türler</option>
          <option value="INDIVIDUAL">Bireysel</option>
          <option value="CORPORATE">Kurumsal</option>
        </Select>
        <Select aria-label="Etiket" className="w-36" value={f.tagId} onChange={(e) => setF((x) => ({ ...x, tagId: e.target.value, page: 1 }))}>
          <option value="">Tüm etiketler</option>
          {tags.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Sorumlu" className="w-40" value={f.ownerId} onChange={(e) => setF((x) => ({ ...x, ownerId: e.target.value, page: 1 }))}>
          <option value="">Tüm sorumlular</option>
          <option value="me">Benim kişilerim</option>
          <option value="none">Atanmamış</option>
        </Select>
        {canExport ? (
          <span className="ml-auto flex gap-2">
            <DownloadButton path={`/crm/contacts/export?format=csv&${exportParams}`} label="CSV" />
            <DownloadButton path={`/crm/contacts/export?format=xlsx&${exportParams}`} label="Excel" />
          </span>
        ) : null}
      </form>
      {list.isPending ? <Spinner className="m-6 size-6" /> : null}
      {list.error ? <Alert tone="danger" className="m-4">{errorMessage(list.error)}</Alert> : null}
      {list.data && !list.data.data.length ? <EmptyState title="Kişi bulunamadı" /> : null}
      {list.data?.data.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Kişi</Th>
                <Th>Kurum</Th>
                <Th>Aşama</Th>
                <Th>Etiketler</Th>
                <Th>Sorumlu</Th>
                <Th>Son etkinlik</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((c) => (
                <tr key={c.id} className="hover:bg-sunken/60">
                  <Td>
                    <Link href={`/yonetim/kisiler/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                      {fullName(c)}
                    </Link>
                    <p className="text-xs text-muted">{c.email ?? c.phone ?? '—'}</p>
                  </Td>
                  <Td className="text-muted">{c.company?.name ?? '—'}</Td>
                  <Td>
                    <LifecycleBadge value={c.lifecycle} />
                  </Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <Badge key={t.id} tone={t.color as Tone}>
                          {t.name}
                        </Badge>
                      ))}
                    </span>
                  </Td>
                  <Td className="text-muted">{c.owner?.email ?? '—'}</Td>
                  <Td className="whitespace-nowrap text-muted">{c.lastActivityAt ? format.relativeTime(new Date(c.lastActivityAt)) : '—'}</Td>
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

/* ───────────── Form ───────────── */

interface ContactDetail extends ContactRow {
  jobTitle: string | null;
  leadSource: string | null;
  companyId: string | null;
  ownerId: string | null;
  user: { id: string; status: string; lastLoginAt: string | null; emailVerifiedAt: string | null } | null;
  leads: { id: string; title: string; value: number | null; createdAt: string; stage: { name: string; category: string }; pipeline: { name: string } }[];
  notes: NoteDto[];
  consents: { purpose: string; granted: boolean; source: string; policyVersion: string; createdAt: string }[];
  formSubmissions: { id: string; status: string; subject: string | null; createdAt: string; form: { title: string } }[];
  web: { visitors: number; sessions: number; pageViews: number; lastSeenAt: string | null };
}

interface FormState {
  type: 'INDIVIDUAL' | 'CORPORATE';
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  companyId: string;
  jobTitle: string;
  leadSource: string;
  lifecycle: string;
  ownerId: string | null;
  tagIds: string[];
}

export function useCompanies() {
  return useQuery({ queryKey: ['crm', 'companies', 'all'], queryFn: () => api<{ data: { id: string; name: string }[] }>('/crm/companies?pageSize=100').then((r) => r.data) });
}

export function ContactForm({ contact, onSaved }: { contact?: ContactDetail; onSaved: (id: string) => void }) {
  const qc = useQueryClient();
  const tags = useTags();
  const companies = useCompanies();
  const [s, setS] = useState<FormState>({
    type: contact?.type ?? 'INDIVIDUAL',
    firstName: contact?.firstName ?? '',
    lastName: contact?.lastName ?? '',
    email: contact?.email ?? '',
    phone: formatPhone(contact?.phone),
    companyId: contact?.companyId ?? '',
    jobTitle: contact?.jobTitle ?? '',
    leadSource: contact?.leadSource ?? '',
    lifecycle: contact?.lifecycle ?? 'LEAD',
    ownerId: contact?.ownerId ?? null,
    tagIds: contact?.tags.map((t) => t.id) ?? [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () =>
      api<{ data: ContactDetail }>(contact ? `/crm/contacts/${contact.id}` : '/crm/contacts', {
        method: contact ? 'PUT' : 'POST',
        body: { ...s, companyId: s.companyId || null, ownerId: s.ownerId || null },
      }),
    onSuccess: (r) => {
      setErrors({});
      void qc.invalidateQueries({ queryKey: ['crm'] });
      onSaved(r.data.id);
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
    },
  });
  const set = (patch: Partial<FormState>) => setS((x) => ({ ...x, ...patch }));
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="c-first" label="Ad" error={errors.firstName}>
          <Input value={s.firstName} onChange={(e) => set({ firstName: e.target.value })} />
        </Field>
        <Field id="c-last" label="Soyad" error={errors.lastName}>
          <Input value={s.lastName} onChange={(e) => set({ lastName: e.target.value })} />
        </Field>
        <Field id="c-email" label="E-posta" error={errors.email} hint={contact?.userId ? 'Hesabı olan kişinin e-postası buradan değiştirilemez.' : undefined}>
          <Input type="email" value={s.email} disabled={Boolean(contact?.userId)} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field id="c-phone" label="Telefon" error={errors.phone}>
          <PhoneInput value={s.phone} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field id="c-type" label="Tür">
          <Select value={s.type} onChange={(e) => set({ type: e.target.value as FormState['type'] })}>
            <option value="INDIVIDUAL">Bireysel</option>
            <option value="CORPORATE">Kurumsal</option>
          </Select>
        </Field>
        <Field id="c-lifecycle" label="Aşama">
          <Select value={s.lifecycle} onChange={(e) => set({ lifecycle: e.target.value })}>
            {CONTACT_LIFECYCLES.map((l) => (
              <option key={l} value={l}>
                {LIFECYCLE_LABELS[l]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="c-company" label="Kurum">
          <Select value={s.companyId} onChange={(e) => set({ companyId: e.target.value })}>
            <option value="">—</option>
            {companies.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="c-title" label="Unvan" error={errors.jobTitle}>
          <Input value={s.jobTitle} onChange={(e) => set({ jobTitle: e.target.value })} />
        </Field>
        <Field id="c-source" label="Kaynak" hint="ör. etkinlik, referans, LinkedIn">
          <Input value={s.leadSource} onChange={(e) => set({ leadSource: e.target.value })} />
        </Field>
        <div className="grid gap-1.5">
          <label htmlFor="c-owner" className="text-sm font-medium">
            Sorumlu
          </label>
          <StaffSelect id="c-owner" value={s.ownerId} onChange={(v) => set({ ownerId: v })} />
        </div>
      </div>
      {tags.data?.length ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Etiketler</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {tags.data.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={s.tagIds.includes(t.id)} onChange={(e) => set({ tagIds: e.target.checked ? [...s.tagIds, t.id] : s.tagIds.filter((x) => x !== t.id) })} />
                {t.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div>
        <Button type="submit" loading={save.isPending}>
          {contact ? 'Kaydet' : 'Kişiyi oluştur'}
        </Button>
      </div>
    </form>
  );
}

/* ───────────── Profile ───────────── */

const CONSENT_LABEL: Record<string, string> = {
  PRIVACY_NOTICE_ACK: 'Aydınlatma metni onayı',
  COMMUNICATION_EMAIL: 'E-posta ile pazarlama',
  COMMUNICATION_SMS: 'SMS ile pazarlama',
  COMMUNICATION_WHATSAPP: 'WhatsApp ile pazarlama',
  MARKETING: 'Pazarlama çerezleri',
};

const TABS = ['Zaman çizelgesi', 'Notlar', 'Görevler', 'Fırsatlar', 'Formlar', 'Bilgiler'] as const;

export function ContactProfile({ id, perms }: { id: string; perms: { update: boolean; delete: boolean } }) {
  const router = useRouter();
  const qc = useQueryClient();
  const format = useFormatter();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Zaman çizelgesi');
  const q = useQuery({ queryKey: ['crm', 'contact', id], queryFn: () => api<{ data: ContactDetail }>(`/crm/contacts/${id}`).then((r) => r.data) });
  useEffect(() => {
    if (q.data) document.title = `${fullName(q.data)} · Cozomia`;
  }, [q.data]);
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const c = q.data;

  return (
    <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
      <aside className="grid content-start gap-6">
        <Card>
          <CardBody className="grid gap-3">
            <div>
              <h1 className="font-display text-2xl font-medium">{fullName(c)}</h1>
              <p className="text-sm text-muted">{[c.jobTitle, c.company?.name].filter(Boolean).join(' · ') || (c.type === 'CORPORATE' ? 'Kurumsal' : 'Bireysel')}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              <LifecycleBadge value={c.lifecycle} />
              {c.userId ? <Badge tone="info">Hesabı var</Badge> : null}
              {c.tags.map((t) => (
                <Badge key={t.id} tone={t.color as Tone}>
                  {t.name}
                </Badge>
              ))}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">E-posta</dt>
              <dd className="truncate">{c.email ? <a href={`mailto:${c.email}`} className="underline">{c.email}</a> : '—'}</dd>
              <dt className="text-muted">Telefon</dt>
              <dd>{c.phone ? <a href={`tel:${c.phone}`} className="underline">{c.phone}</a> : '—'}</dd>
              <dt className="text-muted">Kurum</dt>
              <dd>{c.company ? <Link href={`/yonetim/kurumlar/${c.company.id}`} className="underline">{c.company.name}</Link> : '—'}</dd>
              <dt className="text-muted">Sorumlu</dt>
              <dd className="truncate">{c.owner?.email ?? '—'}</dd>
              <dt className="text-muted">Kaynak</dt>
              <dd>{c.leadSource ?? '—'}</dd>
              <dt className="text-muted">Kayıt</dt>
              <dd>{format.dateTime(new Date(c.createdAt), { dateStyle: 'medium' })}</dd>
              {c.user ? (
                <>
                  <dt className="text-muted">Son giriş</dt>
                  <dd>{c.user.lastLoginAt ? format.dateTime(new Date(c.user.lastLoginAt), { dateStyle: 'medium', timeStyle: 'short' }) : 'Hiç'}</dd>
                </>
              ) : null}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Web sitesi etkinliği</CardTitle>
          </CardHeader>
          <CardBody>
            {c.web.sessions ? (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted">Oturum</dt>
                  <dd className="font-display text-2xl tabular-nums">{c.web.sessions}</dd>
                </div>
                <div>
                  <dt className="text-muted">Sayfa görüntüleme</dt>
                  <dd className="font-display text-2xl tabular-nums">{c.web.pageViews}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted">Son ziyaret</dt>
                  <dd>{c.web.lastSeenAt ? format.relativeTime(new Date(c.web.lastSeenAt)) : '—'}</dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-muted">Eşleşmiş web ziyareti yok. Ziyaretler, kişi analitik çerezlerine izin verip giriş yaptığında eşleşir.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>İzinler (KVKK)</CardTitle>
          </CardHeader>
          <CardBody>
            {c.consents.length ? (
              <ul className="grid gap-2 text-sm">
                {c.consents.map((x) => (
                  <li key={x.purpose} className="flex items-start justify-between gap-2">
                    <span>
                      {CONSENT_LABEL[x.purpose] ?? x.purpose}
                      <span className="block text-xs text-subtle">
                        {x.source} · sürüm {x.policyVersion} · {format.dateTime(new Date(x.createdAt), { dateStyle: 'medium' })}
                      </span>
                    </span>
                    <Badge tone={x.granted ? 'success' : 'neutral'}>{x.granted ? 'Var' : 'Yok'}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Kayıtlı izin yok. Pazarlama iletişimi gönderilmemelidir.</p>
            )}
          </CardBody>
        </Card>
      </aside>

      <Card>
        <div role="tablist" aria-label="Kişi bölümleri" className="flex flex-wrap gap-1 border-b border-line px-3 pt-3">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              type="button"
              onClick={() => setTab(t)}
              className="-mb-px rounded-t-md border-b-2 border-transparent px-3 py-2 text-sm text-muted aria-selected:border-ink aria-selected:font-medium aria-selected:text-ink"
            >
              {t}
              {t === 'Notlar' && c.notes.length ? ` (${c.notes.length})` : ''}
              {t === 'Fırsatlar' && c.leads.length ? ` (${c.leads.length})` : ''}
            </button>
          ))}
        </div>
        <CardBody role="tabpanel" aria-label={tab}>
          {tab === 'Zaman çizelgesi' ? <Timeline contactId={id} /> : null}
          {tab === 'Notlar' ? <NotesPanel target={{ contactId: id }} notes={c.notes} invalidate={[['crm', 'contact', id], ['crm', 'timeline', id]]} canEdit={perms.update} /> : null}
          {tab === 'Görevler' ? <TasksPanel target={{ contactId: id }} canEdit={perms.update} /> : null}
          {tab === 'Fırsatlar' ? (
            <div className="grid gap-3">
              <Button asChild size="sm" variant="outline" className="justify-self-start">
                <Link href={`/yonetim/firsatlar/yeni?kisi=${id}`}>Yeni fırsat</Link>
              </Button>
              <ul className="divide-y divide-line">
                {c.leads.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/yonetim/firsatlar/${l.id}`} className="font-medium underline-offset-4 hover:underline">
                      {l.title}
                    </Link>
                    <span className="flex items-center gap-2 text-muted">
                      {formatMoney(l.value)}
                      <Badge tone={l.stage.category === 'WON' ? 'success' : l.stage.category === 'LOST' ? 'danger' : 'info'}>{l.stage.name}</Badge>
                    </span>
                  </li>
                ))}
                {!c.leads.length ? <li className="py-2 text-sm text-muted">Fırsat yok.</li> : null}
              </ul>
            </div>
          ) : null}
          {tab === 'Formlar' ? (
            <ul className="divide-y divide-line">
              {c.formSubmissions.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/yonetim/formlar/${f.id}`} className="underline-offset-4 hover:underline">
                    {f.form.title}
                    {f.subject ? ` — ${f.subject}` : ''}
                  </Link>
                  <span className="text-muted">{format.dateTime(new Date(f.createdAt), { dateStyle: 'medium' })}</span>
                </li>
              ))}
              {!c.formSubmissions.length ? <li className="py-2 text-sm text-muted">Form gönderimi yok.</li> : null}
            </ul>
          ) : null}
          {tab === 'Bilgiler' ? (
            perms.update ? (
              <div className="grid gap-6">
                <ContactForm contact={c} onSaved={() => void qc.invalidateQueries({ queryKey: ['crm', 'contact', id] })} />
                {perms.delete && !c.userId ? (
                  <div className="border-t border-line pt-4">
                    <DeleteButton
                      label="Kişiyi sil"
                      title="Kişi silinsin mi?"
                      description="Kişi listelerden kaldırılır; notlar ve geçmiş denetim için saklanır."
                      onConfirm={async () => {
                        await api(`/crm/contacts/${id}`, { method: 'DELETE' });
                        void qc.invalidateQueries({ queryKey: ['crm'] });
                        router.push('/yonetim/kisiler');
                      }}
                    />
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted">Düzenleme yetkiniz yok.</p>
            )
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}
