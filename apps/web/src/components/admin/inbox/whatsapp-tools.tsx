'use client';

import { Alert, Button, Input, Select } from '@cozomia/ui';
import { renderTemplate } from '@cozomia/validation';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

export interface WaTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  body: string;
  paramCount: number;
}

const CATEGORY: Record<string, string> = { MARKETING: 'Pazarlama', UTILITY: 'Bilgilendirme', AUTHENTICATION: 'Doğrulama' };

export function useWaTemplates(enabled: boolean) {
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  useEffect(() => {
    if (enabled) api<{ data: WaTemplate[] }>('/inbox/whatsapp/templates').then((r) => setTemplates(r.data)).catch(() => undefined);
  }, [enabled]);
  return templates;
}

/** Pick an approved template, fill its {{n}} variables, preview, send. */
export function TemplateComposer({ templates, onSend, submitLabel = 'Şablonu gönder', hint }: { templates: WaTemplate[]; onSend: (templateId: string, params: string[]) => Promise<void>; submitLabel?: string; hint?: string }) {
  const [id, setId] = useState('');
  const [params, setParams] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = templates.find((x) => x.id === id) ?? null;
  const preview = useMemo(() => (t ? renderTemplate(t.body, params.map((p, i) => p || `{{${i + 1}}}`)) : ''), [t, params]);

  if (!templates.length)
    return <p className="text-sm text-muted">Onaylı WhatsApp şablonu yok. Yöneticiniz Canlı destek ayarları → WhatsApp bölümünden şablonları senkronize edebilir.</p>;

  const submit = async () => {
    if (!t) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(t.id, params);
      setId('');
      setParams([]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2">
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      <label className="grid gap-1 text-sm">
        <span className="text-xs font-medium text-muted">Şablon</span>
        <Select
          value={id}
          onChange={(e) => {
            const next = templates.find((x) => x.id === e.target.value);
            setId(e.target.value);
            setParams(Array.from({ length: next?.paramCount ?? 0 }, () => ''));
          }}
        >
          <option value="">Şablon seçin…</option>
          {templates.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} ({x.language}) · {CATEGORY[x.category] ?? x.category}
            </option>
          ))}
        </Select>
      </label>
      {t
        ? params.map((p, i) => (
            <label key={i} className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-muted">Değişken {`{{${i + 1}}}`}</span>
              <Input value={p} maxLength={500} onChange={(e) => setParams(params.map((x, j) => (j === i ? e.target.value : x)))} />
            </label>
          ))
        : null}
      {t ? (
        <div className="rounded-md bg-sunken p-3 text-sm whitespace-pre-wrap">
          <span className="mb-1 block text-[11px] font-semibold text-muted uppercase">Önizleme</span>
          {preview}
          {t.category === 'MARKETING' ? <span className="mt-2 block text-xs text-warning">Pazarlama şablonu: yalnızca WhatsApp izni olan kişilere gönderilebilir.</span> : null}
        </div>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex justify-end">
        <Button size="sm" onClick={submit} loading={busy} disabled={!t || params.some((p) => !p.trim())}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

interface ContactRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
}

/** Business-initiated WhatsApp message to a CRM contact (approved template only). */
export function NewWhatsapp({ templates, onCancel, onStarted }: { templates: WaTemplate[]; onCancel: () => void; onStarted: (conversationId: string) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [contact, setContact] = useState<ContactRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRows([]);
      return;
    }
    const t = setTimeout(() => {
      api<{ data: ContactRow[] }>(`/crm/contacts?pageSize=8&q=${encodeURIComponent(q.trim())}`)
        .then((r) => setRows(r.data))
        .catch((e) => setError(errorMessage(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <section aria-label="Yeni WhatsApp mesajı" className="flex min-h-0 flex-col overflow-y-auto p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Yeni WhatsApp mesajı</h2>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Vazgeç
        </Button>
      </div>
      <p className="mt-1 text-sm text-muted">WhatsApp kuralları gereği işletmeden başlayan görüşmeler onaylı bir şablonla açılır. Müşteri yanıt verince 24 saat boyunca serbest yazabilirsiniz.</p>
      {error ? (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      ) : null}
      {contact ? (
        <div className="mt-4 flex items-center gap-3 rounded-md border border-line p-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {contact.firstName} {contact.lastName}
            </p>
            <p className="text-xs text-muted">{contact.phone ?? 'Telefon yok'}</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setContact(null)}>
            Değiştir
          </Button>
        </div>
      ) : (
        <div className="mt-4 grid gap-2">
          <label className="relative block">
            <span className="sr-only">Kişi ara</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kişi adı, e-posta veya telefon" className="pl-8" />
          </label>
          <ul className="divide-y divide-line rounded-md border border-line">
            {rows.length === 0 ? <li className="px-3 py-2 text-sm text-muted">{q.trim().length < 2 ? 'Aramak için en az 2 karakter yazın.' : 'Kişi bulunamadı.'}</li> : null}
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" disabled={!r.phone} onClick={() => setContact(r)} className="block w-full px-3 py-2 text-left text-sm hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50">
                  <span className="font-medium">
                    {r.firstName} {r.lastName}
                  </span>
                  <span className="ml-2 text-xs text-muted">{r.phone ?? 'telefon yok'}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {contact ? (
        <div className="mt-4">
          <TemplateComposer
            templates={templates}
            submitLabel="Gönder ve görüşmeyi aç"
            onSend={async (templateId, params) => {
              const r = await api<{ data: { id: string } }>('/inbox/whatsapp/conversations', { method: 'POST', body: { contactId: contact.id, templateId, params } });
              onStarted(r.data.id);
            }}
          />
        </div>
      ) : null}
    </section>
  );
}
