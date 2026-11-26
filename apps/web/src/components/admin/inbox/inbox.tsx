'use client';

import { Alert, Badge, Button, cn, Input, Select, Textarea } from '@cozomia/ui';
import { CONVERSATION_STATUS_LABELS } from '@cozomia/validation';
import { Lock, MessageSquare, Search, Send, StickyNote, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ago } from '@/components/notifications/notification-bell';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { useRealtime } from '@/lib/realtime';

type Status = 'OPEN' | 'PENDING' | 'CLOSED';
interface Summary {
  id: string;
  channel: 'WEB_CHAT' | 'WHATSAPP';
  status: Status;
  customerName: string;
  customerEmail: string | null;
  userId: string | null;
  tags: string[];
  assignee: { id: string; name: string | null } | null;
  contact: { id: string; name: string; email: string | null; phone: string | null; lifecycle: string } | null;
  lastMessage: { body: string; direction: string; at: string } | null;
  unread: number;
  lastMessageAt: string;
  createdAt: string;
  closedAt: string | null;
}
interface Msg {
  id: string;
  direction: 'IN' | 'OUT' | 'NOTE' | 'SYSTEM';
  body: string;
  sender: { id: string; name: string | null } | null;
  public: boolean;
  createdAt: string;
}
interface Detail extends Summary {
  startPath: string | null;
  customerReadAt: string | null;
  messages: Msg[];
}
interface Agent {
  id: string;
  name: string | null;
  email: string;
  online: boolean;
}
interface Canned {
  id: string;
  title: string;
  shortcut: string;
  body: string;
}

const TABS = [
  { key: 'open', label: 'Açık', q: 'status=OPEN' },
  { key: 'mine', label: 'Bana atanan', q: 'assigned=me' },
  { key: 'none', label: 'Atanmamış', q: 'assigned=none&status=OPEN' },
  { key: 'pending', label: 'Beklemede', q: 'status=PENDING' },
  { key: 'closed', label: 'Kapalı', q: 'status=CLOSED' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

const STATUS_TONE: Record<Status, 'danger' | 'info' | 'neutral'> = { OPEN: 'danger', PENDING: 'info', CLOSED: 'neutral' };
const time = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
const day = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' });

function matches(tab: TabKey, c: Summary, me: string) {
  switch (tab) {
    case 'open':
      return c.status === 'OPEN';
    case 'mine':
      return c.assignee?.id === me && c.status !== 'CLOSED';
    case 'none':
      return !c.assignee && c.status === 'OPEN';
    case 'pending':
      return c.status === 'PENDING';
    case 'closed':
      return c.status === 'CLOSED';
  }
}

/** Unified inbox (web chat now; WhatsApp threads appear here in 5B). Live over `/inbox`. */
export function Inbox({ meId, canLinkContact }: { meId: string; canLinkContact: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedId = params.get('c');
  const [tab, setTab] = useState<TabKey>((params.get('tab') as TabKey) ?? 'open');
  const [q, setQ] = useState('');
  const [list, setList] = useState<Summary[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [detail, setDetail] = useState<Detail | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [canned, setCanned] = useState<Canned[]>([]);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const select = (id: string | null) => {
    const sp = new URLSearchParams(params.toString());
    if (id) sp.set('c', id);
    else sp.delete('c');
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };

  const loadList = useCallback(async () => {
    const def = TABS.find((t) => t.key === tab)!;
    try {
      const r = await api<{ data: Summary[] }>(`/inbox/conversations?pageSize=100&${def.q}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      setList(r.data);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [tab, q]);
  const loadCounts = useCallback(() => {
    api<{ data: { open: number; mine: number; unassigned: number; pending: number } }>('/inbox/counts')
      .then((r) => setCounts({ open: r.data.open, mine: r.data.mine, none: r.data.unassigned, pending: r.data.pending }))
      .catch(() => undefined);
  }, []);
  const loadDetail = useCallback(async (id: string) => {
    try {
      const r = await api<{ data: Detail }>(`/inbox/conversations/${id}`);
      setDetail(r.data);
      if (r.data.unread) await api(`/inbox/conversations/${id}/read`, { method: 'POST' });
    } catch (e) {
      setError(errorMessage(e));
      setDetail(null);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);
  useEffect(() => {
    loadCounts();
    api<{ data: Agent[] }>('/inbox/agents').then((r) => setAgents(r.data)).catch(() => undefined);
    api<{ data: Canned[] }>('/inbox/canned').then((r) => setCanned(r.data)).catch(() => undefined);
  }, [loadCounts]);
  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  const { status, emit } = useRealtime('/inbox', {
    'conversation:upsert': (c: Summary) => {
      setList((prev) => {
        if (!prev) return prev;
        const rest = prev.filter((x) => x.id !== c.id);
        const view = c.id === selectedRef.current ? { ...c, unread: 0 } : c;
        return matches(tab, c, meId) ? [view, ...rest].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)) : rest;
      });
      setDetail((d) => (d && d.id === c.id ? { ...d, ...c, unread: 0 } : d));
      loadCounts();
    },
    'message:new': (p: { conversationId: string; message: Msg }) => {
      if (p.conversationId !== selectedRef.current) return;
      setDetail((d) => (d && !d.messages.some((m) => m.id === p.message.id) ? { ...d, messages: [...d.messages, p.message] } : d));
      if (p.message.direction === 'IN') void api(`/inbox/conversations/${p.conversationId}/read`, { method: 'POST' }).catch(() => undefined);
      setTyping((t) => ({ ...t, [p.conversationId]: 0 }));
    },
    typing: (p: { conversationId: string; from: string }) => {
      if (p.from === 'customer') setTyping((t) => ({ ...t, [p.conversationId]: Date.now() }));
    },
  });

  const update = async (body: Record<string, unknown>) => {
    if (!detail) return;
    setError(null);
    try {
      const r = await api<{ data: Detail }>(`/inbox/conversations/${detail.id}`, { method: 'PUT', body });
      setDetail(r.data);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="grid h-[calc(100dvh-8rem)] min-h-[520px] grid-cols-1 overflow-hidden rounded-lg border border-line bg-surface lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_280px]">
      {/* list */}
      <section aria-label="Görüşmeler" className={cn('flex min-h-0 flex-col border-line lg:border-r', selectedId && 'hidden lg:flex')}>
        <div className="grid gap-2 border-b border-line p-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold">Gelen kutusu</h1>
            <span className={cn('flex items-center gap-1.5 text-xs', status === 'live' ? 'text-success' : 'text-muted')}>
              <span className={cn('size-2 rounded-full', status === 'live' ? 'bg-success' : 'bg-line-strong')} aria-hidden />
              {status === 'live' ? 'Çevrim içi' : 'Bağlanıyor…'}
            </span>
          </div>
          <label className="relative block">
            <span className="sr-only">Görüşmelerde ara</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, e-posta veya mesaj" className="pl-8" />
          </label>
          <div role="tablist" aria-label="Filtre" className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={cn('rounded-full px-2.5 py-1 text-xs font-medium', tab === t.key ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken')}
              >
                {t.label}
                {counts[t.key] ? <span className="ml-1 tabular-nums opacity-80">{counts[t.key]}</span> : null}
              </button>
            ))}
          </div>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {list === null ? <li className="p-6 text-center text-sm text-muted">Yükleniyor…</li> : null}
          {list?.length === 0 ? <li className="p-6 text-center text-sm text-muted">Bu filtrede görüşme yok.</li> : null}
          {list?.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => select(c.id)} aria-current={c.id === selectedId ? 'true' : undefined} className={cn('grid w-full gap-1 px-3 py-3 text-left hover:bg-sunken', c.id === selectedId && 'bg-sunken')}>
                <span className="flex items-center gap-2">
                  <span className={cn('min-w-0 flex-1 truncate text-sm', c.unread ? 'font-semibold' : 'font-medium')}>{c.customerName}</span>
                  <span className="shrink-0 text-[11px] text-subtle">{ago(c.lastMessageAt)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">
                    {typing[c.id] && Date.now() - typing[c.id]! < 6000 ? <em>yazıyor…</em> : c.lastMessage ? `${c.lastMessage.direction === 'OUT' ? 'Siz: ' : ''}${c.lastMessage.body}` : ''}
                  </span>
                  {c.unread ? <span className="rounded-full bg-accent px-1.5 text-[11px] leading-5 font-semibold text-accent-contrast tabular-nums">{c.unread}</span> : null}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
                  <span>{c.channel === 'WHATSAPP' ? 'WhatsApp' : 'Web sohbet'}</span>
                  <span aria-hidden>·</span>
                  <span>{c.assignee ? c.assignee.name : 'Atanmamış'}</span>
                  {c.tags.map((t) => (
                    <span key={t} className="rounded bg-sunken px-1">
                      #{t}
                    </span>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* conversation */}
      {detail ? (
        <Conversation
          key={detail.id}
          detail={detail}
          agents={agents}
          canned={canned}
          meId={meId}
          emit={emit}
          customerTyping={Boolean(typing[detail.id] && Date.now() - typing[detail.id]! < 6000)}
          error={error}
          onBack={() => select(null)}
          onUpdate={update}
          onSent={(m) => setDetail((d) => (d && !d.messages.some((x) => x.id === m.id) ? { ...d, messages: [...d.messages, m] } : d))}
        />
      ) : (
        <div className="hidden place-items-center p-10 text-center text-muted lg:grid">
          <div>
            <MessageSquare className="mx-auto size-10 text-line-strong" aria-hidden />
            <p className="mt-3">Soldan bir görüşme seçin.</p>
          </div>
        </div>
      )}

      {/* customer */}
      {detail ? <CustomerPanel detail={detail} canLinkContact={canLinkContact} onLinked={(d) => setDetail(d)} /> : <div className="hidden xl:block" />}
    </div>
  );
}

function Conversation({
  detail,
  agents,
  canned,
  meId,
  emit,
  customerTyping,
  error,
  onBack,
  onUpdate,
  onSent,
}: {
  detail: Detail;
  agents: Agent[];
  canned: Canned[];
  meId: string;
  emit: (event: string, payload?: unknown) => void;
  customerTyping: boolean;
  error: string | null;
  onBack: () => void;
  onUpdate: (body: Record<string, unknown>) => Promise<void>;
  onSent: (m: Msg) => void;
}) {
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const lastTyping = useRef(0);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [detail.messages.length, customerTyping]);

  const suggestions = useMemo(() => {
    const m = text.match(/^\/([a-z0-9-]*)$/);
    return m ? canned.filter((c) => c.shortcut.startsWith(m[1]!)).slice(0, 6) : [];
  }, [text, canned]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setSendError(null);
    try {
      const r = await api<{ data: Msg }>(`/inbox/conversations/${detail.id}/messages`, { method: 'POST', body: { body, internal } });
      onSent(r.data);
      setText('');
    } catch (e) {
      setSendError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onType = (v: string) => {
    setText(v);
    if (!internal && Date.now() - lastTyping.current > 2500) {
      lastTyping.current = Date.now();
      emit('typing', { conversationId: detail.id });
    }
  };

  let lastDay = '';
  return (
    <section aria-label={`${detail.customerName} ile görüşme`} className="flex min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <button type="button" onClick={onBack} className="text-sm text-muted hover:text-ink lg:hidden">
          ← Liste
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{detail.customerName}</h2>
          <p className="truncate text-xs text-muted">{detail.customerEmail ?? 'E-posta yok'}</p>
        </div>
        <Badge tone={STATUS_TONE[detail.status]}>{CONVERSATION_STATUS_LABELS[detail.status]}</Badge>
        <label className="flex items-center gap-1.5 text-sm">
          <span className="sr-only">Atanan kişi</span>
          <UserRound className="size-4 text-muted" aria-hidden />
          <Select value={detail.assignee?.id ?? ''} onChange={(e) => void onUpdate({ assigneeId: e.target.value || null })} className="h-8 w-44 text-sm">
            <option value="">Atanmamış</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id === meId ? `Ben (${a.name ?? a.email})` : (a.name ?? a.email)}
                {a.online ? ' ●' : ''}
              </option>
            ))}
          </Select>
        </label>
        {detail.status === 'CLOSED' ? (
          <Button size="sm" variant="outline" onClick={() => void onUpdate({ status: 'OPEN' })}>
            Yeniden aç
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => void onUpdate({ status: 'CLOSED' })}>
            Kapat
          </Button>
        )}
      </header>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2 text-xs">
        {detail.tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5">
            #{t}
            <button type="button" aria-label={`${t} etiketini kaldır`} className="text-muted hover:text-danger" onClick={() => void onUpdate({ tags: detail.tags.filter((x) => x !== t) })}>
              ×
            </button>
          </span>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const t = tagInput.trim();
            if (t) void onUpdate({ tags: [...detail.tags, t] });
            setTagInput('');
          }}
        >
          <label>
            <span className="sr-only">Etiket ekle</span>
            <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="+ etiket" maxLength={40} className="w-24 rounded bg-transparent px-1 py-0.5 outline-none focus:bg-sunken" />
          </label>
        </form>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-paper px-4 py-4" aria-live="polite" aria-relevant="additions">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {detail.messages.map((m) => {
          const d = day.format(new Date(m.createdAt));
          const sep = d !== lastDay;
          lastDay = d;
          return (
            <div key={m.id}>
              {sep ? <p className="my-2 text-center text-[11px] text-subtle">{d}</p> : null}
              {m.direction === 'SYSTEM' ? (
                <p className="text-center text-xs text-muted">
                  {m.body}
                  {m.public ? ' (müşteri görür)' : ''}
                </p>
              ) : (
                <div className={cn('flex', m.direction === 'IN' ? 'justify-start' : 'justify-end')}>
                  <div
                    className={cn(
                      'max-w-[78%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap break-words',
                      m.direction === 'IN' && 'rounded-bl-sm bg-surface ring-1 ring-line',
                      m.direction === 'OUT' && 'rounded-br-sm bg-ink text-paper',
                      m.direction === 'NOTE' && 'rounded-br-sm bg-warning-soft text-ink ring-1 ring-warning/30',
                    )}
                  >
                    {m.direction === 'NOTE' ? (
                      <span className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-warning">
                        <Lock className="size-3" aria-hidden /> İç not{m.sender?.name ? ` · ${m.sender.name}` : ''}
                      </span>
                    ) : null}
                    {m.body}
                    <span className={cn('mt-0.5 block text-right text-[10px]', m.direction === 'OUT' ? 'text-paper/60' : 'text-subtle')}>
                      {m.direction === 'OUT' && m.sender?.name ? `${m.sender.name} · ` : ''}
                      {time.format(new Date(m.createdAt))}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {customerTyping ? <p className="text-xs text-muted italic">{detail.customerName} yazıyor…</p> : null}
        {detail.customerReadAt && detail.messages.at(-1)?.direction === 'OUT' && new Date(detail.customerReadAt) >= new Date(detail.messages.at(-1)!.createdAt) ? <p className="text-right text-[11px] text-subtle">Görüldü</p> : null}
      </div>

      <form
        className="relative border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {suggestions.length ? (
          <ul role="listbox" aria-label="Hazır yanıtlar" className="absolute right-3 bottom-full left-3 mb-1 overflow-hidden rounded-md border border-line bg-surface shadow-md">
            {suggestions.map((c) => (
              <li key={c.id}>
                <button type="button" role="option" aria-selected={false} className="block w-full px-3 py-2 text-left text-sm hover:bg-sunken" onClick={() => setText(c.body)}>
                  <span className="font-mono text-xs text-accent">/{c.shortcut}</span> <span className="font-medium">{c.title}</span>
                  <span className="block truncate text-xs text-muted">{c.body}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {sendError ? (
          <Alert tone="danger" className="mb-2">
            {sendError}
          </Alert>
        ) : null}
        <div className="mb-2 flex items-center gap-1 text-xs">
          <button type="button" onClick={() => setInternal(false)} aria-pressed={!internal} className={cn('flex items-center gap-1 rounded-full px-2.5 py-1', !internal ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken')}>
            <Send className="size-3" aria-hidden /> Yanıt
          </button>
          <button type="button" onClick={() => setInternal(true)} aria-pressed={internal} className={cn('flex items-center gap-1 rounded-full px-2.5 py-1', internal ? 'bg-warning-soft text-warning' : 'text-muted hover:bg-sunken')}>
            <StickyNote className="size-3" aria-hidden /> İç not
          </button>
          <span className="ml-auto text-subtle">Hazır yanıt için “/” yazın · Gönder: Ctrl+Enter</span>
        </div>
        <label className="sr-only" htmlFor="composer">
          {internal ? 'İç not' : 'Yanıt'}
        </label>
        <Textarea
          id="composer"
          rows={3}
          value={text}
          maxLength={2000}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={internal ? 'Yalnızca ekip görür…' : detail.status === 'CLOSED' ? 'Görüşme kapalı; yazarsanız müşteri yanıtı görür.' : 'Yanıtınızı yazın…'}
          className={cn(internal && 'bg-warning-soft/40')}
        />
        <div className="mt-2 flex justify-end">
          <Button type="submit" size="sm" loading={busy} disabled={!text.trim()}>
            {internal ? 'Notu ekle' : 'Gönder'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function CustomerPanel({ detail, canLinkContact, onLinked }: { detail: Detail; canLinkContact: boolean; onLinked: (d: Detail) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      onLinked((await api<{ data: Detail }>(`/inbox/conversations/${detail.id}/contact`, { method: 'POST', body: { create: true } })).data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside aria-label="Müşteri" className="hidden min-h-0 overflow-y-auto border-l border-line p-4 text-sm xl:block">
      <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Müşteri</h3>
      <dl className="mt-3 grid gap-3">
        <div>
          <dt className="text-xs text-muted">Ad</dt>
          <dd className="font-medium">{detail.customerName}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">E-posta</dt>
          <dd>{detail.customerEmail ? <a href={`mailto:${detail.customerEmail}`} className="underline">{detail.customerEmail}</a> : '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Hesap</dt>
          <dd>{detail.userId ? 'Üye (giriş yapmış)' : 'Ziyaretçi'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Başladığı sayfa</dt>
          <dd className="break-all">{detail.startPath ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Başlangıç</dt>
          <dd>{new Date(detail.createdAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</dd>
        </div>
      </dl>
      <h3 className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">CRM</h3>
      {detail.contact ? (
        <div className="mt-3 rounded-md border border-line p-3">
          <p className="font-medium">{detail.contact.name}</p>
          <p className="text-xs text-muted">{detail.contact.email ?? detail.contact.phone ?? ''}</p>
          <Link href={`/yonetim/kisiler/${detail.contact.id}`} className="mt-2 inline-block text-sm font-medium underline">
            Kişi kartını aç
          </Link>
        </div>
      ) : canLinkContact ? (
        <div className="mt-3 grid gap-2">
          <p className="text-muted">Bu görüşme bir kişi kaydına bağlı değil.</p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button size="sm" variant="outline" onClick={create} loading={busy} disabled={!detail.customerEmail}>
            E-postadan kişi oluştur / eşle
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-muted">Kişi kaydı yok.</p>
      )}
    </aside>
  );
}
