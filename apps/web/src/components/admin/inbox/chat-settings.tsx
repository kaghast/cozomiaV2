'use client';

import { Alert, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Field, Input, Textarea } from '@cozomia/ui';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

interface Settings {
  enabled: boolean;
  title: string;
  greeting: string;
  offlineMessage: string;
  requireEmail: boolean;
}
interface Canned {
  id: string;
  title: string;
  shortcut: string;
  body: string;
}

export function ChatSettingsForm({ canEdit }: { canEdit: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ data: Settings }>('/inbox/settings').then((r) => setS(r.data)).catch((e) => setMsg({ tone: 'danger', text: errorMessage(e) }));
  }, []);
  if (!s) return msg ? <Alert tone="danger">{msg.text}</Alert> : null;
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      setS((await api<{ data: Settings }>('/inbox/settings', { method: 'PUT', body: s })).data);
      setMsg({ tone: 'success', text: 'Ayarlar kaydedildi.' });
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sohbet balonu</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        <label className="flex items-center gap-3 text-sm">
          <Checkbox checked={s.enabled} disabled={!canEdit} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
          Web sitesinde canlı destek balonunu göster
        </label>
        <Field id="chat-f1" label="Başlık"><Input value={s.title} disabled={!canEdit} maxLength={80} onChange={(e) => setS({ ...s, title: e.target.value })} /></Field>
        <Field id="chat-f2" label="Karşılama mesajı" hint="Ziyaretçi sohbeti açınca görür.">
          <Textarea rows={2} value={s.greeting} disabled={!canEdit} maxLength={300} onChange={(e) => setS({ ...s, greeting: e.target.value })} />
        </Field>
        <Field id="chat-f3" label="Çevrim dışı mesajı" hint="Hiçbir temsilci gelen kutusunda değilken gösterilir; bu durumda e-posta zorunludur.">
          <Textarea rows={2} value={s.offlineMessage} disabled={!canEdit} maxLength={300} onChange={(e) => setS({ ...s, offlineMessage: e.target.value })} />
        </Field>
        <label className="flex items-center gap-3 text-sm">
          <Checkbox checked={s.requireEmail} disabled={!canEdit} onChange={(e) => setS({ ...s, requireEmail: e.target.checked })} />
          Temsilci çevrim içiyken de e-posta iste
        </label>
        {canEdit ? (
          <div>
            <Button onClick={save} loading={busy}>
              Kaydet
            </Button>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function CannedResponses({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = useState<Canned[]>([]);
  const [form, setForm] = useState<Omit<Canned, 'id'> & { id?: string }>({ title: '', shortcut: '', body: '' });
  const [error, setError] = useState<string | null>(null);
  const load = () => api<{ data: Canned[] }>('/inbox/canned').then((r) => setItems(r.data));
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
  }, []);
  const save = async () => {
    setError(null);
    try {
      const { id, ...body } = form;
      await api(id ? `/inbox/canned/${id}` : '/inbox/canned', { method: id ? 'PUT' : 'POST', body });
      setForm({ title: '', shortcut: '', body: '' });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const remove = async (id: string) => {
    await api(`/inbox/canned/${id}`, { method: 'DELETE' }).catch((e) => setError(errorMessage(e)));
    await load();
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Hazır yanıtlar</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        <p className="text-sm text-muted">Gelen kutusunda “/kısayol” yazınca öneri olarak çıkar.</p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <ul className="divide-y divide-line rounded-md border border-line">
          {items.length === 0 ? <li className="px-4 py-3 text-sm text-muted">Henüz hazır yanıt yok.</li> : null}
          {items.map((c) => (
            <li key={c.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-mono text-xs text-accent">/{c.shortcut}</span> <span className="font-medium">{c.title}</span>
                </p>
                <p className="line-clamp-2 text-sm text-muted">{c.body}</p>
              </div>
              {canEdit ? (
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setForm(c)}>
                    Düzenle
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(c.id)}>
                    Sil
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {canEdit ? (
          <div className="grid gap-3 rounded-md bg-sunken p-4">
            <p className="text-sm font-medium">{form.id ? 'Hazır yanıtı düzenle' : 'Yeni hazır yanıt'}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="chat-f4" label="Başlık"><Input value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
              <Field id="chat-f5" label="Kısayol" hint="ör. kayit">
                <Input value={form.shortcut} maxLength={40} onChange={(e) => setForm({ ...form, shortcut: e.target.value.toLowerCase() })} />
              </Field>
            </div>
            <Field id="chat-f6" label="Metin"><Textarea rows={3} value={form.body} maxLength={2000} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
            <div className="flex gap-2">
              <Button onClick={save} disabled={!form.title || !form.shortcut || !form.body}>
                {form.id ? 'Güncelle' : 'Ekle'}
              </Button>
              {form.id ? (
                <Button variant="ghost" onClick={() => setForm({ title: '', shortcut: '', body: '' })}>
                  Vazgeç
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
