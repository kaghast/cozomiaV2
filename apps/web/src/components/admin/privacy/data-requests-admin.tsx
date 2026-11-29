'use client';

import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Field, Input, Select, Spinner, Table, Td, Textarea, Th } from '@cozomia/ui';
import { type DataRequestStatus, type DataRequestType } from '@cozomia/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type DataRequestView, REQUEST_STATUS, REQUEST_TYPE } from '@/components/account/data-requests';
import { api } from '@/lib/api/client';
import { downloadFromApi } from '@/lib/api/download';
import { errorMessage } from '@/lib/api/errors';

type Row = DataRequestView & { email: string; handledBy: string | null };
interface Detail extends DataRequestView {
  email: string;
  subject: { hasAccount: boolean; anonymized: boolean; contacts: number; paidOrders: number; activeEnrollments: number };
}
interface ListResponse {
  data: Row[];
  meta: { total: number; open: number; overdue: number };
}

const dt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' });
const SUMMARY_LABEL: Record<string, string> = {
  messages: 'mesaj',
  conversations: 'görüşme',
  formSubmissions: 'form başvurusu',
  notes: 'CRM notu',
  tasks: 'görev',
  activities: 'etkinlik',
  contacts: 'CRM kaydı',
  certificates: 'sertifika',
  ordersKept: 'sipariş (fatura için saklandı)',
};

/** KVKK request queue (privacy.manage) with the 30-day deadline, answers and anonymization. */
export function DataRequestsAdmin({ initialId }: { initialId: string | null }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<DataRequestStatus | ''>(initialId ? '' : 'RECEIVED');
  const [selected, setSelected] = useState<string | null>(initialId);
  const [showNew, setShowNew] = useState(false);
  const list = useQuery({
    queryKey: ['privacy', 'requests', status],
    queryFn: () => api<ListResponse>(`/privacy/data-requests?pageSize=100${status ? `&status=${status}` : ''}`),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['privacy'] });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <Field id="dsr-filter" label="Durum">
          <Select value={status} onChange={(e) => setStatus(e.target.value as DataRequestStatus | '')}>
            <option value="">Tümü</option>
            {(Object.keys(REQUEST_STATUS) as DataRequestStatus[]).map((s) => (
              <option key={s} value={s}>
                {REQUEST_STATUS[s].label}
              </option>
            ))}
          </Select>
        </Field>
        {list.data ? (
          <p className="pb-2 text-sm text-muted">
            Açık: <strong className="text-ink">{list.data.meta.open}</strong>
            {list.data.meta.overdue ? (
              <>
                {' '}
                · <span className="font-medium text-danger">Süresi geçen: {list.data.meta.overdue}</span>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="ml-auto flex gap-2">
          <RetentionButton />
          <Button variant="outline" onClick={() => setShowNew((v) => !v)}>
            Başvuru kaydet
          </Button>
        </div>
      </div>

      {showNew ? (
        <NewRequest
          onCreated={(id) => {
            setShowNew(false);
            setStatus('');
            setSelected(id);
            void invalidate();
          }}
        />
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          {list.isPending ? <Spinner className="size-5" /> : null}
          {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
          {list.data && list.data.data.length === 0 ? <EmptyState title="Başvuru yok">Bu durumda bir KVKK başvurusu bulunmuyor.</EmptyState> : null}
          {list.data && list.data.data.length > 0 ? (
            <Table>
              <thead>
                <tr>
                  <Th>Tür</Th>
                  <Th>Başvuran</Th>
                  <Th>Tarih</Th>
                  <Th>Son gün</Th>
                  <Th>Durum</Th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((r) => (
                  <tr key={r.id} className={r.id === selected ? 'bg-sunken' : undefined}>
                    <Td>
                      <button type="button" className="font-medium underline-offset-4 hover:underline" onClick={() => setSelected(r.id)}>
                        {REQUEST_TYPE[r.type]}
                      </button>
                    </Td>
                    <Td className="max-w-56 truncate">{r.email}</Td>
                    <Td>{dt.format(new Date(r.createdAt))}</Td>
                    <Td>
                      {r.status === 'RECEIVED' || r.status === 'IN_PROGRESS' ? (
                        <span className={r.overdue ? 'font-medium text-danger' : undefined}>
                          {dt.format(new Date(r.dueAt))}
                          {r.overdue ? ' (geçti)' : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td>
                      <Badge tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</Badge>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </div>
        {selected ? <RequestDetail id={selected} onChanged={() => void invalidate()} onClose={() => setSelected(null)} /> : null}
      </div>
    </div>
  );
}

function RequestDetail({ id, onChanged, onClose }: { id: string; onChanged: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['privacy', 'request', id], queryFn: () => api<{ data: Detail }>(`/privacy/data-requests/${id}`).then((r) => r.data) });
  const [resolution, setResolution] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const done = () => {
    setError(null);
    void qc.invalidateQueries({ queryKey: ['privacy', 'request', id] });
    onChanged();
  };
  const update = useMutation({
    mutationFn: (status: 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED') =>
      api(`/privacy/data-requests/${id}`, { method: 'PATCH', body: { status, resolution: resolution.trim() || undefined } }),
    onSuccess: done,
    onError: (e) => setError(errorMessage(e)),
  });
  const erase = useMutation({
    mutationFn: () =>
      api<{ data: { summary: Record<string, number> } }>(`/privacy/data-requests/${id}/erase`, {
        method: 'POST',
        body: { confirm, resolution: resolution.trim() || undefined },
      }),
    onSuccess: (r) => {
      setSummary(r.data.summary);
      done();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const regenerate = useMutation({
    mutationFn: () => api(`/privacy/data-requests/${id}/export`, { method: 'POST' }),
    onSuccess: done,
    onError: (e) => setError(errorMessage(e)),
  });

  const r = q.data;
  const open = r && (r.status === 'RECEIVED' || r.status === 'IN_PROGRESS');
  return (
    <Card className="h-fit">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>{r ? REQUEST_TYPE[r.type] : 'Başvuru'}</CardTitle>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Kapat
        </Button>
      </CardHeader>
      <CardBody className="grid gap-4 text-sm">
        {q.isPending ? <Spinner className="size-5" /> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {r ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted">Başvuran</dt>
              <dd className="break-all">{r.email}</dd>
              <dt className="text-muted">Durum</dt>
              <dd>
                <Badge tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</Badge>
              </dd>
              <dt className="text-muted">Son gün</dt>
              <dd className={r.overdue ? 'font-medium text-danger' : undefined}>{dt.format(new Date(r.dueAt))}</dd>
              <dt className="text-muted">Kayıtlar</dt>
              <dd>
                {r.subject.hasAccount ? (r.subject.anonymized ? 'Hesap (anonimleştirildi)' : 'Üye hesabı') : 'Hesap yok'} · {r.subject.contacts} CRM kaydı ·{' '}
                {r.subject.paidOrders} ödenmiş sipariş · {r.subject.activeEnrollments} aktif kayıt
              </dd>
            </dl>
            {r.details ? <p className="whitespace-pre-wrap rounded-md bg-sunken p-3">{r.details}</p> : null}
            {r.resolution ? (
              <div>
                <p className="text-muted">Yanıt</p>
                <p className="whitespace-pre-wrap">{r.resolution}</p>
              </div>
            ) : null}
            {summary ? (
              <Alert tone="success" title="Anonimleştirildi">
                {Object.entries(summary)
                  .filter(([, v]) => v > 0)
                  .map(([k, v]) => `${v} ${SUMMARY_LABEL[k] ?? k}`)
                  .join(' · ') || 'Değiştirilecek kayıt bulunamadı.'}
              </Alert>
            ) : null}

            {r.type === 'EXPORT' ? (
              <div className="flex flex-wrap gap-2">
                {r.exportAvailable ? (
                  <Button size="sm" variant="outline" onClick={() => void downloadFromApi(`/privacy/data-requests/${id}/export`, 'kisisel-veriler.json').catch((e: unknown) => setError(errorMessage(e)))}>
                    Dosyayı indir
                  </Button>
                ) : null}
                <Button size="sm" variant="outline" loading={regenerate.isPending} onClick={() => regenerate.mutate()}>
                  {r.exportAvailable ? 'Yeniden oluştur' : 'Kopyayı oluştur'}
                </Button>
              </div>
            ) : null}

            {open ? (
              <div className="grid gap-3 border-t border-line pt-4">
                <Field id="dsr-resolution" label="Başvurana yanıt" hint="E-postayla gönderilir ve portalda görünür.">
                  <Textarea rows={4} maxLength={2000} value={resolution} onChange={(e) => setResolution(e.target.value)} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {r.status === 'RECEIVED' ? (
                    <Button size="sm" variant="outline" loading={update.isPending && update.variables === 'IN_PROGRESS'} onClick={() => update.mutate('IN_PROGRESS')}>
                      İncelemeye al
                    </Button>
                  ) : null}
                  {r.type !== 'ERASURE' ? (
                    <Button size="sm" loading={update.isPending && update.variables === 'COMPLETED'} onClick={() => update.mutate('COMPLETED')}>
                      Yanıtla ve tamamla
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" className="text-danger" loading={update.isPending && update.variables === 'REJECTED'} onClick={() => update.mutate('REJECTED')}>
                    Reddet
                  </Button>
                </div>
                {r.type === 'ERASURE' && !r.subject.anonymized ? (
                  <div className="grid gap-2 rounded-md border border-danger/30 bg-danger-soft p-3">
                    <p className="font-medium text-danger">Anonimleştirme geri alınamaz</p>
                    <p>
                      Ad, iletişim bilgileri, mesajlar, form başvuruları ve CRM notları silinir; hesap kapatılır, sertifikalar geçersiz olur. Sipariş fatura bilgileri vergi mevzuatı gereği saklanır.
                      {r.subject.activeEnrollments ? ` Kişinin ${r.subject.activeEnrollments} aktif eğitim kaydı var.` : ''}
                    </p>
                    <Field id="dsr-confirm" label="Onay için ANONIMLESTIR yazın">
                      <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="max-w-56" />
                    </Field>
                    <div>
                      <Button size="sm" variant="danger" disabled={confirm !== 'ANONIMLESTIR'} loading={erase.isPending} onClick={() => erase.mutate()}>
                        Anonimleştir ve tamamla
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}

function NewRequest({ onCreated }: { onCreated: (id: string) => void }) {
  const [email, setEmail] = useState('');
  const [type, setType] = useState<DataRequestType>('OTHER');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api<{ data: { id: string } }>('/privacy/data-requests', { method: 'POST', body: { email, type, details: details.trim() || undefined } }),
    onSuccess: (r) => onCreated(r.data.id),
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Portal dışından gelen başvuru</CardTitle>
      </CardHeader>
      <CardBody>
        <form
          className="grid gap-4 md:grid-cols-[1fr_200px]"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            create.mutate();
          }}
        >
          {error ? <Alert tone="danger" className="md:col-span-2">{error}</Alert> : null}
          <Field id="dsr-new-email" label="Başvuranın e-postası">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field id="dsr-new-type" label="Tür">
            <Select value={type} onChange={(e) => setType(e.target.value as DataRequestType)}>
              {(Object.keys(REQUEST_TYPE) as DataRequestType[]).map((t) => (
                <option key={t} value={t}>
                  {REQUEST_TYPE[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="dsr-new-details" label="Başvuru içeriği" hint="E-posta, dilekçe veya KEP ile gelen metnin özeti. Kimlik doğrulamasını kaydetmeden önce yapın." className="md:col-span-2">
            <Textarea rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
          </Field>
          <div className="md:col-span-2">
            <Button type="submit" loading={create.isPending}>
              Kaydet
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function RetentionButton() {
  const [result, setResult] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: () => api<{ data: Record<string, number> }>('/privacy/retention/run', { method: 'POST' }).then((r) => r.data),
    onSuccess: (r) => {
      const total = Object.values(r).reduce((a, b) => a + b, 0);
      setResult(total ? `${total} kayıt silindi` : 'Silinecek kayıt yok');
    },
    onError: (e) => setResult(errorMessage(e)),
  });
  return (
    <span className="inline-flex items-center gap-2">
      {result ? <span className="text-sm text-muted" role="status">{result}</span> : null}
      <Button variant="ghost" loading={run.isPending} onClick={() => run.mutate()} title="Saklama süresi dolan verileri şimdi temizle (her 6 saatte bir kendiliğinden çalışır)">
        Saklama temizliğini çalıştır
      </Button>
    </span>
  );
}
