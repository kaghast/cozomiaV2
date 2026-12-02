'use client';

import { type PageMeta } from '@cozomia/shared';
import { REQUEST_FORM_KEY, REQUEST_STATUS_LABELS, type RequestStatus, type SiteSettings } from '@cozomia/validation';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Label,
  Select,
  Spinner,
  Table,
  Td,
  Textarea,
  Th,
} from '@cozomia/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useFormatter } from 'next-intl';
import { useEffect, useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { MediaPicker } from './media-picker';
import { PhoneInput } from '@/components/forms/masked-inputs';

type Notice = { tone: 'success' | 'danger'; text: string } | null;

/* Navigation menus moved to ./menu-editor.tsx (mega menus, ADR-038). */

/* ───────────── Redirects ───────────── */

interface RedirectRow {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  isAutomatic: boolean;
  hitCount: number;
  lastHitAt: string | null;
  createdAt: string;
}

export function RedirectsManager() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'redirects'], queryFn: () => api<{ data: RedirectRow[] }>('/cms/redirects').then((r) => r.data) });
  const [form, setForm] = useState({ fromPath: '', toPath: '', statusCode: 301 });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const create = useMutation({
    mutationFn: () => api('/cms/redirects', { method: 'POST', body: form }),
    onSuccess: () => {
      setForm({ fromPath: '', toPath: '', statusCode: 301 });
      setErrors({});
      setNotice({ tone: 'success', text: 'Yönlendirme eklendi. Bir dakika içinde etkin olur.' });
      void qc.invalidateQueries({ queryKey: ['admin', 'redirects'] });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      setNotice({ tone: 'danger', text: errorMessage(e) });
    },
  });
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Yeni yönlendirme</CardTitle>
          <CardDescription>Eski adresleri yeni sayfalara taşırken kullanın. Yayındaki bir sayfanın adresi değiştiğinde yönlendirme otomatik oluşturulur.</CardDescription>
        </CardHeader>
        <CardBody>
          {notice ? <Alert tone={notice.tone} className="mb-4">{notice.text}</Alert> : null}
          <form
            className="grid gap-3 sm:grid-cols-[1fr_1fr_140px_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <Field id="r-from" label="Eski adres" error={errors.fromPath}>
              <Input placeholder="/eski-sayfa" value={form.fromPath} onChange={(e) => setForm({ ...form, fromPath: e.target.value })} />
            </Field>
            <Field id="r-to" label="Yeni adres" error={errors.toPath}>
              <Input placeholder="/yeni-sayfa" value={form.toPath} onChange={(e) => setForm({ ...form, toPath: e.target.value })} />
            </Field>
            <Field id="r-code" label="Tür">
              <Select value={form.statusCode} onChange={(e) => setForm({ ...form, statusCode: Number(e.target.value) })}>
                <option value={301}>Kalıcı (301)</option>
                <option value={302}>Geçici (302)</option>
              </Select>
            </Field>
            <Button type="submit" loading={create.isPending}>
              Ekle
            </Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.data && !list.data.length ? <EmptyState title="Henüz yönlendirme yok" /> : null}
        {list.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Eski adres</Th>
                <Th>Yeni adres</Th>
                <Th>Tür</Th>
                <Th>Kaynak</Th>
                <Th className="text-right">Kullanım</Th>
                <Th>
                  <span className="sr-only">İşlem</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((r) => (
                <tr key={r.id}>
                  <Td className="font-mono text-xs">{r.fromPath}</Td>
                  <Td className="font-mono text-xs">{r.toPath}</Td>
                  <Td>{r.statusCode}</Td>
                  <Td>{r.isAutomatic ? <Badge tone="info">Otomatik</Badge> : <Badge>Elle</Badge>}</Td>
                  <Td className="text-right text-sm tabular-nums" title={r.lastHitAt ? `Son: ${new Date(r.lastHitAt).toLocaleString('tr-TR')}` : 'Henüz kullanılmadı'}>
                    {r.hitCount}
                  </Td>
                  <Td className="text-right">
                    <ConfirmDialog
                      trigger={
                        <Button size="sm" variant="ghost">
                          Sil
                        </Button>
                      }
                      title="Yönlendirme silinsin mi?"
                      description={`${r.fromPath} adresi artık yönlendirilmeyecek.`}
                      confirmLabel="Sil"
                      onConfirm={async () => {
                        await api(`/cms/redirects/${r.id}`, { method: 'DELETE' });
                        void qc.invalidateQueries({ queryKey: ['admin', 'redirects'] });
                      }}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
    </div>
  );
}

/* ───────────── Site settings & forms ───────────── */

export function SiteSettingsForm({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'site-settings'], queryFn: () => api<{ data: SiteSettings }>('/cms/settings').then((r) => r.data) });
  const [s, setS] = useState<SiteSettings | null>(null);
  const [media, setMedia] = useState<Record<string, MediaDto>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  useEffect(() => {
    if (query.data) setS(query.data);
  }, [query.data]);
  useEffect(() => {
    const id = query.data?.defaultOgImageId;
    if (id) api<{ data: MediaDto }>(`/cms/media/${id}`).then((r) => setMedia((m) => ({ ...m, [id]: r.data }))).catch(() => undefined);
  }, [query.data?.defaultOgImageId]);
  const save = useMutation({
    mutationFn: () => api<{ data: SiteSettings }>('/cms/settings', { method: 'PUT', body: s }),
    onSuccess: (r) => {
      qc.setQueryData(['admin', 'site-settings'], r.data);
      setErrors({});
      setNotice({ tone: 'success', text: 'Site ayarları kaydedildi.' });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      setNotice({ tone: 'danger', text: errorMessage(e) });
    },
  });
  if (!s) return <Spinner className="size-6" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Genel bilgiler</CardTitle>
      </CardHeader>
      <CardBody>
        {notice ? <Alert tone={notice.tone} className="mb-4">{notice.text}</Alert> : null}
        <fieldset disabled={!canEdit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="siteName" label="Site adı" error={errors.siteName}>
              <Input value={s.siteName} onChange={(e) => setS({ ...s, siteName: e.target.value })} />
            </Field>
            <Field id="tagline" label="Kısa tanım" error={errors.tagline}>
              <Input value={s.tagline} onChange={(e) => setS({ ...s, tagline: e.target.value })} />
            </Field>
          </div>
          <Field id="defaultSeoDescription" label="Varsayılan arama sonucu açıklaması" error={errors.defaultSeoDescription}>
            <Textarea rows={2} maxLength={320} value={s.defaultSeoDescription} onChange={(e) => setS({ ...s, defaultSeoDescription: e.target.value })} />
          </Field>
          <div className="grid gap-1.5">
            <Label htmlFor="defaultOg">Varsayılan paylaşım görseli</Label>
            <MediaPicker
              id="defaultOg"
              value={s.defaultOgImageId}
              media={media}
              onChange={(id, dto) => {
                if (dto) setMedia((m) => ({ ...m, [dto.id]: dto }));
                setS({ ...s, defaultOgImageId: id });
              }}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="contactEmail" label="İletişim e-postası" error={errors.contactEmail}>
              <Input type="email" value={s.contactEmail} onChange={(e) => setS({ ...s, contactEmail: e.target.value })} />
            </Field>
            <Field id="contactPhone" label="Telefon" error={errors.contactPhone}>
              <PhoneInput value={s.contactPhone} onChange={(e) => setS({ ...s, contactPhone: e.target.value })} />
            </Field>
          </div>
          <Field id="topBarText" label="Üst bar sloganı" hint="Sitenin en üstündeki ince şeridin solunda görünür; sağında e-posta ve telefon yer alır." error={errors.topBarText}>
            <Input maxLength={120} value={s.topBarText} onChange={(e) => setS({ ...s, topBarText: e.target.value })} />
          </Field>
          <Field id="address" label="Adres" error={errors.address}>
            <Textarea rows={2} value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {(['instagram', 'linkedin', 'youtube', 'x'] as const).map((k) => (
              <Field key={k} id={`social-${k}`} label={{ instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'X' }[k]} error={errors[`social.${k}`]}>
                <Input type="url" placeholder="https://" value={s.social[k]} onChange={(e) => setS({ ...s, social: { ...s.social, [k]: e.target.value } })} />
              </Field>
            ))}
          </div>
          <Field
            id="googleTagManagerId"
            label="Google Tag Manager kimliği"
            hint="Google Ads / Tag Manager'ın verdiği kodun tamamını ya da yalnızca GTM-XXXXXXX kimliğini yapıştırın. Etiketler yalnızca çerez onayı veren ziyaretçilerde yüklenir. Reklam trafiği: Yönetim → Reklam trafiği."
            error={errors.googleTagManagerId}
          >
            <Input placeholder="GTM-XXXXXXX" value={s.googleTagManagerId} onChange={(e) => setS({ ...s, googleTagManagerId: e.target.value })} />
          </Field>
          <Field
            id="googleSiteVerification"
            label="Google Search Console doğrulama kodu"
            hint="Search Console → Mülk ekle → URL öneki → HTML etiketi. Meta etiketinin tamamını ya da yalnızca content değerini yapıştırın. Site haritası: /sitemap.xml"
            error={errors.googleSiteVerification}
          >
            <Input
              placeholder='<meta name="google-site-verification" content="…" />'
              value={s.googleSiteVerification}
              onChange={(e) => setS({ ...s, googleSiteVerification: e.target.value })}
            />
          </Field>
          {canEdit ? (
            <Button className="justify-self-start" loading={save.isPending} onClick={() => save.mutate()}>
              Kaydet
            </Button>
          ) : (
            <p className="text-sm text-muted">Düzenlemek için &quot;settings.manage&quot; yetkisi gerekir.</p>
          )}
        </fieldset>
      </CardBody>
    </Card>
  );
}

interface FormDef {
  id: string;
  key: string;
  title: string;
  successMessage: string;
  notifyEmail: string | null;
  isActive: boolean;
  _count: { submissions: number };
}

export function FormDefinitions({ canEdit }: { canEdit: boolean }) {
  const list = useQuery({ queryKey: ['admin', 'forms'], queryFn: () => api<{ data: FormDef[] }>('/cms/forms').then((r) => r.data) });
  if (list.isPending) return <Spinner className="size-6" />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {list.data?.map((f) => (
        <FormDefCard key={f.id} form={f} canEdit={canEdit} />
      ))}
    </div>
  );
}

function FormDefCard({ form, canEdit }: { form: FormDef; canEdit: boolean }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ title: form.title, successMessage: form.successMessage, notifyEmail: form.notifyEmail ?? '', isActive: form.isActive });
  const [notice, setNotice] = useState<Notice>(null);
  const save = useMutation({
    mutationFn: () => api(`/cms/forms/${form.id}`, { method: 'PUT', body: v }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Kaydedildi.' });
      void qc.invalidateQueries({ queryKey: ['admin', 'forms'] });
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {form.title} <span className="font-mono text-xs font-normal text-subtle">{form.key}</span>
        </CardTitle>
        <CardDescription>{form._count.submissions} yeni gönderim</CardDescription>
      </CardHeader>
      <CardBody>
        {notice ? <Alert tone={notice.tone} className="mb-3">{notice.text}</Alert> : null}
        <fieldset disabled={!canEdit} className="grid gap-3">
          <Field id={`${form.key}-title`} label="Başlık">
            <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </Field>
          <Field id={`${form.key}-success`} label="Gönderim sonrası mesaj">
            <Textarea rows={2} value={v.successMessage} onChange={(e) => setV({ ...v, successMessage: e.target.value })} />
          </Field>
          <Field id={`${form.key}-notify`} label="Bildirim e-postası" hint="Yeni gönderimde bu adrese bildirim gider (içerik e-postaya yazılmaz).">
            <Input type="email" value={v.notifyEmail} onChange={(e) => setV({ ...v, notifyEmail: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} /> Form aktif
          </label>
          {canEdit ? (
            <Button className="justify-self-start" size="sm" loading={save.isPending} onClick={() => save.mutate()}>
              Kaydet
            </Button>
          ) : null}
        </fieldset>
      </CardBody>
    </Card>
  );
}

/* ───────────── Form submissions ───────────── */

const SUB_STATUS = { NEW: { label: 'Yeni', tone: 'accent' }, IN_PROGRESS: { label: 'İşlemde', tone: 'info' }, DONE: { label: 'Tamamlandı', tone: 'success' }, SPAM: { label: 'Spam', tone: 'neutral' } } as const;
type SubStatus = keyof typeof SUB_STATUS;
/** Customer requests (Taleplerim, ADR-057) show their request status instead. */
const REQ_TONE: Record<RequestStatus, 'warning' | 'info' | 'success'> = { AWAITING_REPLY: 'warning', ANSWERED: 'info', RESOLVED: 'success' };

interface SubmissionRow {
  id: string;
  status: SubStatus;
  requestStatus: RequestStatus | null;
  name: string;
  email: string;
  subject: string | null;
  createdAt: string;
  form: { key: string; title: string };
}

export function SubmissionsTable() {
  const format = useFormatter();
  const [filters, setFilters] = useState({ status: '', request: '', page: 1 });
  const params = new URLSearchParams({ page: String(filters.page), pageSize: '25' });
  if (filters.status) params.set('status', filters.status);
  if (filters.request) params.set('formKey', REQUEST_FORM_KEY);
  if (filters.request && filters.request !== 'ALL') params.set('requestStatus', filters.request);
  const list = useQuery({ queryKey: ['admin', 'submissions', filters], queryFn: () => api<{ data: SubmissionRow[]; meta: PageMeta }>(`/cms/form-submissions?${params}`), placeholderData: keepPreviousData });
  return (
    <Card>
      <div className="flex flex-wrap gap-3 border-b border-line p-4">
        <Select aria-label="Talepler" className="w-56" value={filters.request} onChange={(e) => setFilters((f) => ({ ...f, request: e.target.value, page: 1 }))}>
          <option value="">Tüm formlar</option>
          <option value="ALL">Müşteri talepleri</option>
          {(Object.keys(REQUEST_STATUS_LABELS) as RequestStatus[]).map((k) => (
            <option key={k} value={k}>
              Talep · {REQUEST_STATUS_LABELS[k]}
            </option>
          ))}
        </Select>
        <Select aria-label="Durum" className="w-56" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}>
          <option value="">Spam hariç tümü</option>
          {(Object.keys(SUB_STATUS) as SubStatus[]).map((k) => (
            <option key={k} value={k}>
              {SUB_STATUS[k].label}
            </option>
          ))}
        </Select>
      </div>
      {list.isPending ? <Spinner className="m-6 size-6" /> : null}
      {list.error ? <Alert tone="danger" className="m-4">{errorMessage(list.error)}</Alert> : null}
      {list.data && !list.data.data.length ? <EmptyState title="Gönderim yok" /> : null}
      {list.data?.data.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Gönderen</Th>
                <Th>Form</Th>
                <Th>Konu</Th>
                <Th>Durum</Th>
                <Th>Tarih</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((r) => (
                <tr key={r.id} className="hover:bg-sunken/60">
                  <Td>
                    <Link href={`/yonetim/formlar/${r.id}`} className="font-medium underline-offset-4 hover:underline">
                      {r.name}
                    </Link>
                    <p className="text-xs text-muted">{r.email}</p>
                  </Td>
                  <Td className="text-muted">{r.form.title}</Td>
                  <Td className="text-muted">{r.subject ?? '—'}</Td>
                  <Td>
                    {r.requestStatus ? <Badge tone={REQ_TONE[r.requestStatus]}>{REQUEST_STATUS_LABELS[r.requestStatus]}</Badge> : <Badge tone={SUB_STATUS[r.status].tone}>{SUB_STATUS[r.status].label}</Badge>}
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{format.dateTime(new Date(r.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={list.data.meta} onPage={(page) => setFilters((f) => ({ ...f, page }))} />
        </>
      ) : null}
    </Card>
  );
}

interface SubmissionDetailDto extends SubmissionRow {
  phone: string | null;
  company: string | null;
  message: string;
  pagePath: string | null;
  marketingConsent: boolean;
  policyVersion: string;
  internalNote: string | null;
  handledBy: { email: string } | null;
  request: RequestThread | null;
}

interface RequestThread {
  id: string;
  subject: string | null;
  status: RequestStatus;
  rating: number | null;
  ratingComment: string | null;
  resolvedAt: string | null;
  messages: { id: string; fromStaff: boolean; author: string | null; body: string; createdAt: string }[];
}

/** Thread, answer box and status of a customer request (ADR-057). */
function RequestPanel({ id, thread, canUpdate }: { id: string; thread: RequestThread; canUpdate: boolean }) {
  const qc = useQueryClient();
  const format = useFormatter();
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const done = (text: string) => {
    setNotice({ tone: 'success', text });
    void qc.invalidateQueries({ queryKey: ['admin', 'submissions'] });
  };
  const send = useMutation({
    mutationFn: () => api(`/cms/form-submissions/${id}/replies`, { method: 'POST', body: { body: reply } }),
    onSuccess: () => {
      setReply('');
      done('Yanıt gönderildi; müşteriye e-posta ile bildirildi.');
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  const mark = useMutation({
    mutationFn: (status: 'AWAITING_REPLY' | 'ANSWERED') => api(`/cms/form-submissions/${id}/request-status`, { method: 'PUT', body: { status } }),
    onSuccess: () => done('Durum güncellendi.'),
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  const resolved = thread.status === 'RESOLVED';
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Talep yazışması</CardTitle>
          <Badge tone={REQ_TONE[thread.status]}>{REQUEST_STATUS_LABELS[thread.status]}</Badge>
        </div>
        {resolved && thread.rating ? (
          <CardDescription>
            Müşteri çözüldü olarak işaretledi · Yanıt puanı{' '}
            <span className="font-semibold text-ink" aria-label={`5 üzerinden ${thread.rating}`}>
              {'★'.repeat(thread.rating)}
              <span className="text-line-strong">{'★'.repeat(5 - thread.rating)}</span>
            </span>
            {thread.ratingComment ? <> · “{thread.ratingComment}”</> : null}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardBody className="grid gap-4">
        <ol className="grid gap-3">
          {thread.messages.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-xl p-4 text-sm ${m.fromStaff ? 'justify-self-end bg-ink text-paper' : 'bg-sunken'}`}>
              <p className={`mb-1 text-xs ${m.fromStaff ? 'text-paper/70' : 'text-muted'}`}>
                {m.author ?? (m.fromStaff ? 'Ekip' : 'Müşteri')} · {format.dateTime(new Date(m.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
            </li>
          ))}
        </ol>
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        {canUpdate && !resolved ? (
          <div className="grid gap-3 border-t border-line pt-4">
            <Field id="req-reply" label="Yanıtınız">
              <Textarea rows={5} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Müşteriye yanıtınızı yazın. Gönderince talep “Cevaplandı” olur ve müşteriye e-posta gider." />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button loading={send.isPending} disabled={!reply.trim()} onClick={() => send.mutate()}>
                Yanıtla
              </Button>
              {thread.status === 'AWAITING_REPLY' ? (
                <Button variant="outline" loading={mark.isPending} onClick={() => mark.mutate('ANSWERED')}>
                  Cevaplandı olarak işaretle
                </Button>
              ) : (
                <Button variant="ghost" loading={mark.isPending} onClick={() => mark.mutate('AWAITING_REPLY')}>
                  Cevap bekliyor’a geri al
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function SubmissionDetail({ id, canUpdate }: { id: string; canUpdate: boolean }) {
  const qc = useQueryClient();
  const format = useFormatter();
  const q = useQuery({ queryKey: ['admin', 'submissions', id], queryFn: () => api<{ data: SubmissionDetailDto }>(`/cms/form-submissions/${id}`).then((r) => r.data) });
  const [status, setStatus] = useState<SubStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const save = useMutation({
    mutationFn: () => api(`/cms/form-submissions/${id}`, { method: 'PUT', body: { status: status ?? q.data!.status, internalNote: note ?? q.data!.internalNote } }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Kaydedildi.' });
      void qc.invalidateQueries({ queryKey: ['admin', 'submissions'] });
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const s = q.data;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader>
          <CardTitle>{s.name}</CardTitle>
          <CardDescription>
            {s.form.title} · {format.dateTime(new Date(s.createdAt), { dateStyle: 'long', timeStyle: 'short' })}
          </CardDescription>
        </CardHeader>
        <CardBody className="grid gap-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted">E-posta</dt>
            <dd>
              <a href={`mailto:${s.email}`} className="underline">
                {s.email}
              </a>
            </dd>
            {s.phone ? (
              <>
                <dt className="text-muted">Telefon</dt>
                <dd>{s.phone}</dd>
              </>
            ) : null}
            {s.company ? (
              <>
                <dt className="text-muted">Kurum</dt>
                <dd>{s.company}</dd>
              </>
            ) : null}
            {s.subject ? (
              <>
                <dt className="text-muted">Konu</dt>
                <dd>{s.subject}</dd>
              </>
            ) : null}
            <dt className="text-muted">Sayfa</dt>
            <dd className="font-mono text-xs">{s.pagePath ?? '—'}</dd>
            <dt className="text-muted">Pazarlama izni</dt>
            <dd>{s.marketingConsent ? 'Verdi' : 'Vermedi'}</dd>
            <dt className="text-muted">Aydınlatma sürümü</dt>
            <dd>{s.policyVersion}</dd>
          </dl>
          <div>
            <p className="text-sm font-medium">Mesaj</p>
            <p className="mt-1 whitespace-pre-wrap rounded-md bg-sunken p-4 text-sm leading-relaxed">{s.message}</p>
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Takip</CardTitle>
        </CardHeader>
        <CardBody>
          {notice ? <Alert tone={notice.tone} className="mb-3">{notice.text}</Alert> : null}
          <fieldset disabled={!canUpdate} className="grid gap-3">
            <Field id="sub-status" label="Durum">
              <Select value={status ?? s.status} onChange={(e) => setStatus(e.target.value as SubStatus)}>
                {(Object.keys(SUB_STATUS) as SubStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {SUB_STATUS[k].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="sub-note" label="İç not">
              <Textarea rows={4} value={note ?? s.internalNote ?? ''} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {s.handledBy ? <p className="text-xs text-muted">Son işlem: {s.handledBy.email}</p> : null}
            {canUpdate ? (
              <Button className="justify-self-start" loading={save.isPending} onClick={() => save.mutate()}>
                Kaydet
              </Button>
            ) : null}
          </fieldset>
        </CardBody>
      </Card>
      {s.request ? <RequestPanel id={id} thread={s.request} canUpdate={canUpdate} /> : null}
    </div>
  );
}
