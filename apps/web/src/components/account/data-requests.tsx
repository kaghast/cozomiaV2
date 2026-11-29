'use client';

import { Alert, Badge, Button, Card, CardBody, CardDescription, CardHeader, CardTitle, Field, Input, Spinner, Textarea } from '@cozomia/ui';
import { type DataRequestStatus, type DataRequestType } from '@cozomia/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { downloadFromApi } from '@/lib/api/download';
import { errorMessage } from '@/lib/api/errors';

export interface DataRequestView {
  id: string;
  type: DataRequestType;
  status: DataRequestStatus;
  details: string | null;
  resolution: string | null;
  dueAt: string;
  completedAt: string | null;
  overdue: boolean;
  exportAvailable: boolean;
  exportExpiresAt: string | null;
  createdAt: string;
}

export const REQUEST_TYPE: Record<DataRequestType, string> = {
  EXPORT: 'Veri kopyası',
  ERASURE: 'Silme',
  CORRECTION: 'Düzeltme',
  OTHER: 'Diğer',
};
export const REQUEST_STATUS: Record<DataRequestStatus, { label: string; tone: 'neutral' | 'info' | 'success' | 'danger' }> = {
  RECEIVED: { label: 'Alındı', tone: 'info' },
  IN_PROGRESS: { label: 'İnceleniyor', tone: 'info' },
  COMPLETED: { label: 'Tamamlandı', tone: 'success' },
  REJECTED: { label: 'Reddedildi', tone: 'danger' },
};
const dt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const d = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long' });

/** KVKK Art. 11 self-service: copy of my data, correction, erasure, other. */
export function DataRequests() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['me', 'data-requests'], queryFn: () => api<{ data: DataRequestView[] }>('/me/data-requests').then((r) => r.data) });
  const [open, setOpen] = useState<DataRequestType | null>(null);
  const [details, setDetails] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (type: DataRequestType) =>
      api<{ data: DataRequestView }>('/me/data-requests', {
        method: 'POST',
        body: { type, details: details.trim() || undefined, password: type === 'ERASURE' ? password : undefined },
      }).then((r) => r.data),
    onSuccess: (r) => {
      setOpen(null);
      setDetails('');
      setPassword('');
      setError(null);
      setDone(
        r.type === 'EXPORT'
          ? 'Verilerinizin kopyası hazır; aşağıdan indirebilirsiniz.'
          : 'Başvurunuz alındı. En geç 30 gün içinde e-postayla yanıtlayacağız.',
      );
      void qc.invalidateQueries({ queryKey: ['me', 'data-requests'] });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const pending = (t: DataRequestType) => list.data?.some((r) => r.type === t && (r.status === 'RECEIVED' || r.status === 'IN_PROGRESS'));
  const start = (t: DataRequestType) => {
    setOpen(t);
    setError(null);
    setDone(null);
  };

  return (
    <div className="grid gap-6">
      {done ? <Alert tone="success">{done}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Verilerimin kopyası</CardTitle>
            <CardDescription>
              Hesabınız, siparişleriniz, eğitimleriniz, mesajlarınız ve izinleriniz tek bir dosyada (JSON). Hemen hazırlanır, 7 gün indirilebilir.
            </CardDescription>
          </CardHeader>
          <CardBody>
            <Button onClick={() => { setOpen(null); setError(null); create.mutate('EXPORT'); }} loading={create.isPending && create.variables === 'EXPORT'}>
              Kopyamı hazırla
            </Button>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Düzeltme veya başka bir talep</CardTitle>
            <CardDescription>Yanlış ya da eksik bir bilgiyi düzeltmemizi isteyin; işleme amacı, aktarım gibi konularda bilgi alın veya itiraz edin.</CardDescription>
          </CardHeader>
          <CardBody className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => start('CORRECTION')} disabled={pending('CORRECTION')}>
              Düzeltme iste
            </Button>
            <Button variant="outline" onClick={() => start('OTHER')} disabled={pending('OTHER')}>
              Diğer talep
            </Button>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Hesabımı ve verilerimi sil</CardTitle>
          <CardDescription>
            Hesabınız kapatılır; adınız, iletişim bilgileriniz, mesajlarınız ve form başvurularınız silinir ya da anonim hâle getirilir. Vergi mevzuatı gereği fatura bilgileri yasal süre boyunca saklanır.
            Sertifikalarınız geçersiz olur ve eğitim içeriklerine erişiminiz sona erer. Bu işlem geri alınamaz.
          </CardDescription>
        </CardHeader>
        <CardBody>
          {pending('ERASURE') ? (
            <Alert tone="info">Silme talebiniz inceleniyor. Sonuç e-posta adresinize bildirilecek.</Alert>
          ) : (
            <Button variant="outline" className="text-danger" onClick={() => start('ERASURE')}>
              Silme talebinde bulun
            </Button>
          )}
        </CardBody>
      </Card>

      {open && open !== 'EXPORT' ? (
        <Card>
          <CardHeader>
            <CardTitle>{open === 'ERASURE' ? 'Silme talebini onaylayın' : open === 'CORRECTION' ? 'Düzeltme talebi' : 'KVKK talebi'}</CardTitle>
          </CardHeader>
          <CardBody>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                create.mutate(open);
              }}
            >
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field
                id="dsr-details"
                label={open === 'ERASURE' ? 'Not (isteğe bağlı)' : 'Talebiniz'}
                hint={open === 'CORRECTION' ? 'Hangi bilginin nasıl düzeltilmesini istediğinizi yazın.' : undefined}
              >
                <Textarea rows={4} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
              </Field>
              {open === 'ERASURE' ? (
                <Field id="dsr-password" label="Şifreniz" hint="Talebin size ait olduğunu doğrulamak için.">
                  <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="max-w-72" />
                </Field>
              ) : null}
              <div className="flex gap-2">
                <Button type="submit" variant={open === 'ERASURE' ? 'danger' : 'primary'} loading={create.isPending}>
                  {open === 'ERASURE' ? 'Silme talebini gönder' : 'Gönder'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                  Vazgeç
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : null}

      <section aria-labelledby="dsr-history" className="grid gap-3">
        <h2 id="dsr-history" className="text-lg font-medium">Başvurularım</h2>
        {list.isPending ? <Spinner className="size-5" /> : null}
        {list.data && list.data.length === 0 ? <p className="text-sm text-muted">Henüz bir başvurunuz yok.</p> : null}
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {list.data?.map((r) => (
            <li key={r.id} className="grid gap-1 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-medium">
                  {REQUEST_TYPE[r.type]}
                  <Badge tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</Badge>
                </p>
                <span className="text-sm text-muted">{dt.format(new Date(r.createdAt))}</span>
              </div>
              {r.resolution ? <p className="text-sm">{r.resolution}</p> : null}
              {r.status === 'RECEIVED' || r.status === 'IN_PROGRESS' ? (
                <p className="text-sm text-muted">Son yanıt tarihi: {d.format(new Date(r.dueAt))}</p>
              ) : null}
              {r.exportAvailable ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void downloadFromApi(`/me/data-requests/${r.id}/export`, 'kisisel-veriler.json').catch((e: unknown) => setError(errorMessage(e)))}
                  >
                    <Download className="size-4" aria-hidden /> İndir
                  </Button>
                  {r.exportExpiresAt ? <span className="text-xs text-muted">{d.format(new Date(r.exportExpiresAt))} tarihine kadar</span> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
