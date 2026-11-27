'use client';

import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Field, Input, Textarea } from '@cozomia/ui';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type WaTemplate } from './whatsapp-tools';

/* ───────────── proactive invitations ───────────── */

interface Stats {
  sent: number;
  accepted: number;
  dismissed: number;
}
interface Rule {
  id: string;
  name: string;
  isActive: boolean;
  delaySeconds: number;
  pagePatterns: string[];
  minPageViews: number;
  returningOnly: boolean;
  message: string;
  maxPerDay: number;
  cooldownHours: number;
  sortOrder: number;
  stats: Stats;
}
type RuleForm = Omit<Rule, 'id' | 'stats' | 'pagePatterns'> & { id?: string; patterns: string };

const EMPTY: RuleForm = { name: '', isActive: true, delaySeconds: 20, patterns: '', minPageViews: 1, returningOnly: false, message: '', maxPerDay: 1, cooldownHours: 24, sortOrder: 0 };
const rate = (s: Stats) => (s.sent ? `%${Math.round((s.accepted / s.sent) * 100)}` : '—');

export function InvitationRules({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<{ rules: Rule[]; manual: Stats } | null>(null);
  const [form, setForm] = useState<RuleForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api<{ data: { rules: Rule[]; manual: Stats } }>('/inbox/invitation-rules').then((r) => setData(r.data));
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
  }, []);

  const save = async () => {
    if (!form) return;
    setError(null);
    const { id, patterns, ...rest } = form;
    const body = { ...rest, pagePatterns: patterns.split(/[\n,]/).map((p) => p.trim()).filter(Boolean) };
    try {
      await api(id ? `/inbox/invitation-rules/${id}` : '/inbox/invitation-rules', { method: id ? 'PUT' : 'POST', body });
      setForm(null);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const remove = async (id: string) => {
    await api(`/inbox/invitation-rules/${id}`, { method: 'DELETE' }).catch((e) => setError(errorMessage(e)));
    await load();
  };
  const num = (k: keyof RuleForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => (f ? { ...f, [k]: Number(e.target.value) } : f));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Proaktif sohbet davetleri</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        <p className="text-sm text-muted">
          Kurala uyan sayfalarda, belirlenen süreden sonra balonun üstünde kısa bir davet görünür. Yalnızca analitik çerezlerine izin veren ziyaretçilere ve bir temsilci çevrim içiyken gösterilir; günlük üst sınır ve bekleme süresi ziyaretçinin rahatsız edilmesini önler.
        </p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <ul className="divide-y divide-line rounded-md border border-line">
          {data && !data.rules.length ? <li className="px-4 py-3 text-sm text-muted">Henüz kural yok.</li> : null}
          {data?.rules.map((r) => (
            <li key={r.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {r.name} {r.isActive ? null : <Badge tone="neutral">Pasif</Badge>}
                </p>
                <p className="text-sm text-muted">“{r.message}”</p>
                <p className="mt-1 text-xs text-subtle">
                  {r.pagePatterns.length ? r.pagePatterns.join(', ') : 'Tüm sayfalar'} · {r.delaySeconds} sn sonra · en az {r.minPageViews} sayfa{r.returningOnly ? ' · yalnız geri dönen ziyaretçi' : ''} · günde {r.maxPerDay} · {r.cooldownHours} sa ara
                </p>
                <p className="mt-1 text-xs text-muted tabular-nums">
                  Son 30 gün: {r.stats.sent} davet · {r.stats.accepted} kabul · {r.stats.dismissed} kapatma · kabul oranı {rate(r.stats)}
                </p>
              </div>
              {canEdit ? (
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setForm({ ...r, patterns: r.pagePatterns.join('\n') })}>
                    Düzenle
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(r.id)}>
                    Sil
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {data ? (
          <p className="text-xs text-muted tabular-nums">
            Temsilcilerin canlı ziyaretçiler ekranından gönderdiği davetler (30 gün): {data.manual.sent} davet · {data.manual.accepted} kabul · kabul oranı {rate(data.manual)}
          </p>
        ) : null}
        {canEdit && !form ? (
          <div>
            <Button variant="outline" onClick={() => setForm(EMPTY)}>
              Yeni kural
            </Button>
          </div>
        ) : null}
        {canEdit && form ? (
          <div className="grid gap-3 rounded-md bg-sunken p-4">
            <p className="text-sm font-medium">{form.id ? 'Kuralı düzenle' : 'Yeni kural'}</p>
            <Field id="inv-name" label="Kural adı">
              <Input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field id="inv-msg" label="Davet metni">
              <Textarea rows={2} value={form.message} maxLength={300} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            </Field>
            <Field id="inv-pages" label="Sayfalar" hint="Her satıra bir desen: /egitimler/* (altındaki tüm sayfalar) veya /iletisim. Boş bırakılırsa tüm sayfalar.">
              <Textarea rows={2} value={form.patterns} onChange={(e) => setForm({ ...form, patterns: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="inv-delay" label="Bekleme (sn)">
                <Input type="number" min={5} max={600} value={form.delaySeconds} onChange={num('delaySeconds')} />
              </Field>
              <Field id="inv-pv" label="En az sayfa">
                <Input type="number" min={1} max={50} value={form.minPageViews} onChange={num('minPageViews')} />
              </Field>
              <Field id="inv-order" label="Sıra">
                <Input type="number" min={0} max={1000} value={form.sortOrder} onChange={num('sortOrder')} />
              </Field>
              <Field id="inv-max" label="Günde en fazla">
                <Input type="number" min={1} max={10} value={form.maxPerDay} onChange={num('maxPerDay')} />
              </Field>
              <Field id="inv-cool" label="Davetler arası (saat)">
                <Input type="number" min={0} max={168} value={form.cooldownHours} onChange={num('cooldownHours')} />
              </Field>
            </div>
            <label className="flex items-center gap-3 text-sm">
              <Checkbox checked={form.returningOnly} onChange={(e) => setForm({ ...form, returningOnly: e.target.checked })} />
              Yalnızca siteye daha önce gelmiş ziyaretçiler
            </label>
            <label className="flex items-center gap-3 text-sm">
              <Checkbox checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Etkin
            </label>
            <div className="flex gap-2">
              <Button onClick={save} disabled={!form.name.trim() || !form.message.trim()}>
                {form.id ? 'Güncelle' : 'Ekle'}
              </Button>
              <Button variant="ghost" onClick={() => setForm(null)}>
                Vazgeç
              </Button>
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

/* ───────────── WhatsApp ───────────── */

interface WaStatus {
  provider: 'cloud' | 'fake' | 'disabled';
  enabled: boolean;
  displayPhone: string | null;
  webhookUrl: string;
}
const PROVIDER_LABEL: Record<WaStatus['provider'], string> = { cloud: 'Meta Cloud API', fake: 'Yerel test (mesajlar gönderilmez)', disabled: 'Kapalı' };
const TEMPLATE_STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  APPROVED: { label: 'Onaylı', tone: 'success' },
  PENDING: { label: 'Onay bekliyor', tone: 'warning' },
  REJECTED: { label: 'Reddedildi', tone: 'danger' },
};

export function WhatsappSettings({ canManage }: { canManage: boolean }) {
  const [status, setStatus] = useState<WaStatus | null>(null);
  const [templates, setTemplates] = useState<(WaTemplate & { syncedAt: string })[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => {
    api<{ data: WaStatus }>('/inbox/whatsapp').then((r) => setStatus(r.data)).catch((e) => setMsg({ tone: 'danger', text: errorMessage(e) }));
    api<{ data: (WaTemplate & { syncedAt: string })[] }>('/inbox/whatsapp/templates?all=true').then((r) => setTemplates(r.data)).catch(() => undefined);
  }, []);
  const sync = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ data: (WaTemplate & { syncedAt: string })[] }>('/inbox/whatsapp/templates/sync', { method: 'POST' });
      setTemplates(r.data);
      setMsg({ tone: 'success', text: `${r.data.length} şablon güncellendi.` });
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>WhatsApp</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4 text-sm">
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        {status ? (
          <dl className="grid gap-2">
            <div className="flex gap-2">
              <dt className="w-32 text-muted">Bağlantı</dt>
              <dd>
                <Badge tone={status.provider === 'cloud' ? 'success' : status.provider === 'fake' ? 'warning' : 'neutral'}>{PROVIDER_LABEL[status.provider]}</Badge>
              </dd>
            </div>
            {status.displayPhone ? (
              <div className="flex gap-2">
                <dt className="w-32 text-muted">Numara</dt>
                <dd>{status.displayPhone}</dd>
              </div>
            ) : null}
            <div className="flex gap-2">
              <dt className="w-32 shrink-0 text-muted">Webhook adresi</dt>
              <dd className="font-mono text-xs break-all">{status.webhookUrl}</dd>
            </div>
          </dl>
        ) : null}
        {status?.provider === 'disabled' ? (
          <p className="text-muted">WhatsApp kapalı. Meta Business doğrulaması, WhatsApp Business hesabı, kalıcı erişim anahtarı ve App Secret sunucu ortam değişkenlerine girildiğinde etkinleşir (DEPLOYMENT.md).</p>
        ) : null}
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Mesaj şablonları</h3>
          {canManage && status?.enabled ? (
            <Button size="sm" variant="outline" onClick={sync} loading={busy}>
              Meta'dan senkronize et
            </Button>
          ) : null}
        </div>
        <ul className="divide-y divide-line rounded-md border border-line">
          {!templates.length ? <li className="px-4 py-3 text-muted">Şablon yok. Şablonlar Meta WhatsApp Yöneticisi'nde oluşturulup onaylanır, ardından buraya senkronize edilir.</li> : null}
          {templates.map((t) => (
            <li key={t.id} className="px-4 py-3">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{t.name}</span>
                <span className="text-xs text-muted">{t.language}</span>
                <Badge tone={TEMPLATE_STATUS[t.status]?.tone ?? 'neutral'}>{TEMPLATE_STATUS[t.status]?.label ?? t.status}</Badge>
                <span className="text-xs text-muted">{t.category === 'MARKETING' ? 'Pazarlama (izin gerekir)' : t.category === 'UTILITY' ? 'Bilgilendirme' : t.category}</span>
              </p>
              <p className="mt-1 text-muted">{t.body}</p>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

/* ───────────── İYS ───────────── */

interface IysOverview {
  provider: 'iys' | 'fake' | 'disabled';
  counts: Record<string, number>;
  waiting: number;
  failures: { consentRecordId: string; type: string; status: string; attempts: number; error: string | null; createdAt: string }[];
}

export function IysPanel() {
  const [data, setData] = useState<IysOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = () => api<{ data: IysOverview }>('/system/iys').then((r) => setData(r.data));
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
  }, []);
  const run = async (path: 'sync' | 'retry') => {
    setBusy(true);
    setError(null);
    try {
      await api(`/system/iys/${path}`, { method: 'POST' });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>İYS (İleti Yönetim Sistemi)</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4 text-sm">
        <p className="text-muted">E-posta, SMS ve WhatsApp ticari ileti izinleri ve geri çekmeleri İYS'ye beş dakikada bir otomatik bildirilir. Daha önce onay verilmemişse ret bildirimi gönderilmez.</p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {data ? (
          <>
            <p>
              Bağlantı: <Badge tone={data.provider === 'iys' ? 'success' : data.provider === 'fake' ? 'warning' : 'neutral'}>{data.provider === 'iys' ? 'İYS' : data.provider === 'fake' ? 'Yerel test' : 'Kapalı'}</Badge>
            </p>
            <p className="tabular-nums">
              Bildirilen {data.counts.SENT ?? 0} · bekleyen {data.waiting + (data.counts.PENDING ?? 0)} · atlanan {data.counts.SKIPPED ?? 0} · hatalı {data.counts.FAILED ?? 0}
            </p>
            {data.failures.length ? (
              <ul className="divide-y divide-line rounded-md border border-line">
                {data.failures.map((f) => (
                  <li key={f.consentRecordId} className="px-4 py-2">
                    <span className="font-medium">{f.type}</span> · {f.status === 'FAILED' ? 'hata' : 'yeniden denenecek'} ({f.attempts}. deneme)
                    <span className="block text-xs text-muted">{f.error}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {data.provider !== 'disabled' ? (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" loading={busy} onClick={() => run('sync')}>
                  Şimdi gönder
                </Button>
                {data.counts.FAILED ? (
                  <Button size="sm" variant="outline" loading={busy} onClick={() => run('retry')}>
                    Hatalıları yeniden dene
                  </Button>
                ) : null}
              </div>
            ) : (
              <p className="text-muted">İYS kapalı. Marka kaydı ve API erişimi alındığında ortam değişkenleriyle etkinleşir; o ana kadarki tüm izinler ilk çalışmada bildirilir.</p>
            )}
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}
