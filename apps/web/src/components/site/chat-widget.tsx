'use client';

import { COOKIES } from '@cozomia/shared';
import { MessageCircle, X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { useRealtime } from '@/lib/realtime';
import { hasAnalyticsConsent } from './consent-banner';
import { VISITOR_COOKIE } from './consent-events';
import { Icon } from './icon';

interface Status {
  enabled: boolean;
  online: boolean;
  title: string;
  greeting: string;
  offlineMessage: string;
  requireEmail: boolean;
}
interface ChatMessage {
  id: string;
  from: 'customer' | 'agent' | 'system';
  body: string;
  agent: string | null;
  createdAt: string;
}
interface Conversation {
  id: string;
  status: 'OPEN' | 'PENDING' | 'CLOSED';
  name: string | null;
  agent: string | null;
  messages: ChatMessage[];
}

const time = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
const cookie = (name: string) =>
  typeof document === 'undefined'
    ? undefined
    : document.cookie
        .split('; ')
        .find((c) => c.startsWith(`${name}=`))
        ?.slice(name.length + 1);

/**
 * Live-chat bubble on the public site (ADR-034). Strictly necessary for the service the visitor
 * asks for, so it works without analytics consent; the analytics visitor id is attached only
 * when the visitor accepted analytics. Messages are rendered as plain text.
 */
export function ChatWidget({ privacyHref }: { privacyHref: string | null }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [conv, setConv] = useState<Conversation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [unread, setUnread] = useState(0);
  const [agentTyping, setAgentTyping] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const firstField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const lastTyping = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;

  const loadConversation = useCallback(async () => {
    const r = await api<{ data: Conversation | null }>('/chat/conversation', { noRefresh: true }).catch(() => ({ data: null }));
    setConv(r.data);
    setLoaded(true);
    return r.data;
  }, []);

  useEffect(() => {
    api<{ data: Status }>('/chat/status', { noRefresh: true })
      .then((r) => setStatus(r.data))
      .catch(() => setStatus(null));
    // A returning visitor (cookie) or a signed-in user may already have a thread.
    void loadConversation();
  }, [loadConversation]);

  // Opened from a reply e-mail ("?sohbet=1").
  useEffect(() => {
    if (params.get('sohbet') === '1') setOpen(true);
  }, [params]);

  // Prefill name/e-mail for signed-in visitors.
  useEffect(() => {
    if (!open || !cookie(COOKIES.csrf)) return;
    api<{ data: { firstName: string; lastName: string; email: string } }>('/me')
      .then((r) => setForm((f) => ({ ...f, name: f.name || `${r.data.firstName} ${r.data.lastName}`.trim(), email: f.email || r.data.email })))
      .catch(() => undefined);
  }, [open]);

  const { emit } = useRealtime(
    '/chat',
    {
      'message:new': (m: ChatMessage) => {
        setConv((c) => (c && !c.messages.some((x) => x.id === m.id) ? { ...c, messages: [...c.messages, m], agent: m.agent ?? c.agent } : c));
        if (m.from === 'agent') {
          setAgentTyping(null);
          if (!openRef.current) setUnread((u) => u + 1);
          else void api('/chat/conversation/read', { method: 'POST', noRefresh: true }).catch(() => undefined);
        }
      },
      'conversation:update': (p: { status: Conversation['status'] }) => setConv((c) => (c ? { ...c, status: p.status } : c)),
      typing: (p: { agent: string | null }) => setAgentTyping(p.agent ?? 'Temsilci'),
    },
    Boolean(conv),
  );

  useEffect(() => {
    if (!agentTyping) return;
    const t = setTimeout(() => setAgentTyping(null), 6000);
    return () => clearTimeout(t);
  }, [agentTyping]);

  useEffect(() => {
    if (!open) return;
    setUnread(0);
    if (conv) void api('/chat/conversation/read', { method: 'POST', noRefresh: true }).catch(() => undefined);
    const t = setTimeout(() => firstField.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        launcher.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [conv?.messages.length, agentTyping, open]);

  if (!status?.enabled && !conv) return null;
  if (pathname.startsWith('/odeme')) return null; // keep the payment page distraction-free

  const needEmail = !status?.online || status.requireEmail;

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const visitorId = hasAnalyticsConsent() ? cookie(VISITOR_COOKIE) : undefined;
      const r = await api<{ data: Conversation }>('/chat/conversation', {
        method: 'POST',
        noRefresh: true,
        body: { name: form.name, email: form.email || undefined, message: form.message, path: pathname, ...(visitorId && /^[0-9a-f-]{36}$/.test(visitorId) ? { visitorId } : {}) },
      });
      setConv(r.data);
      setForm((f) => ({ ...f, message: '' }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ data: ChatMessage }>('/chat/conversation/messages', { method: 'POST', noRefresh: true, body: { body } });
      setConv((c) => (c && !c.messages.some((x) => x.id === r.data.id) ? { ...c, status: 'OPEN', messages: [...c.messages, r.data] } : c));
      setText('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        ref={launcher}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="cz-chat"
        aria-label={open ? 'Sohbeti kapat' : unread ? `Canlı destek, ${unread} yeni mesaj` : 'Canlı destek'}
        className="fixed right-5 bottom-5 z-[65] grid size-14 place-items-center rounded-full bg-accent text-accent-contrast shadow-[0_18px_36px_-16px_rgb(178_43_37/0.7)] transition-transform hover:scale-105 focus-visible:outline-offset-4"
      >
        {open ? <X className="size-6" aria-hidden /> : <MessageCircle className="size-6" aria-hidden />}
        {!open && unread ? <span className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-ink text-xs font-semibold text-paper">{unread}</span> : null}
        {!open && status?.online ? <span aria-hidden className="absolute right-0.5 bottom-0.5 size-3.5 rounded-full border-2 border-accent bg-success" /> : null}
      </button>

      {open ? (
        <section
          id="cz-chat"
          role="dialog"
          aria-modal="false"
          aria-labelledby="cz-chat-title"
          className="fixed right-5 bottom-24 z-[65] flex h-[min(36rem,calc(100dvh-8rem))] w-[min(24rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-[22px] border border-[var(--cz-line-soft)] bg-surface text-ink shadow-[0_40px_70px_-30px_rgb(44_44_44/0.45)]"
        >
          <header className="bg-ink px-5 py-4 text-paper">
            <p id="cz-chat-title" className="font-display text-xl font-light tracking-tight">
              {status?.title ?? 'Bize yazın'}
            </p>
            <p className="mt-1 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] uppercase opacity-80">
              <span aria-hidden className={`size-2 rounded-full ${status?.online ? 'bg-success' : 'bg-line-strong'}`} />
              {status?.online ? (conv?.agent ? `${conv.agent} yanıtlıyor` : 'Çevrim içi') : 'Çevrim dışı · e-postayla döneriz'}
            </p>
          </header>

          {conv ? (
            <>
              <div ref={scroller} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-paper px-4 py-4" aria-live="polite" aria-relevant="additions">
                {status?.greeting ? <Bubble from="agent" body={status.greeting} /> : null}
                {conv.messages.map((m) =>
                  m.from === 'system' ? (
                    <p key={m.id} className="px-4 text-center text-xs text-muted">
                      {m.body}
                    </p>
                  ) : (
                    <Bubble key={m.id} from={m.from} body={m.body} meta={`${m.from === 'agent' && m.agent ? `${m.agent} · ` : ''}${time.format(new Date(m.createdAt))}`} />
                  ),
                )}
                {agentTyping ? <p className="text-xs text-muted italic">{agentTyping} yazıyor…</p> : null}
              </div>
              <form onSubmit={send} className="border-t border-line p-3">
                {error ? (
                  <p role="alert" className="mb-2 text-xs text-danger">
                    {error}
                  </p>
                ) : null}
                <div className="flex items-end gap-2">
                  <label htmlFor="cz-chat-text" className="sr-only">
                    Mesajınız
                  </label>
                  <textarea
                    id="cz-chat-text"
                    ref={(el) => {
                      firstField.current = el;
                    }}
                    rows={1}
                    maxLength={2000}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      if (Date.now() - lastTyping.current > 2500) {
                        lastTyping.current = Date.now();
                        emit('typing');
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    placeholder={conv.status === 'CLOSED' ? 'Yeni bir mesajla görüşmeyi yeniden başlatın…' : 'Mesajınızı yazın…'}
                    className="max-h-32 min-h-11 flex-1 resize-none rounded-[14px] border border-line bg-paper px-3.5 py-2.5 text-sm outline-none focus:border-accent"
                  />
                  <button type="submit" disabled={busy || !text.trim()} aria-label="Gönder" className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-contrast disabled:opacity-50">
                    <Icon name="arrow" size="xs" />
                  </button>
                </div>
              </form>
            </>
          ) : loaded ? (
            <form onSubmit={start} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-5">
              <p className="text-sm text-muted">{status?.online ? status.greeting : status?.offlineMessage}</p>
              <label className="grid gap-1 text-sm font-semibold" htmlFor="cz-chat-name">
                Adınız
                <input
                  id="cz-chat-name"
                  ref={(el) => {
                    firstField.current = el;
                  }}
                  required
                  maxLength={120}
                  autoComplete="name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="h-11 rounded-[14px] border border-line bg-paper px-3.5 font-normal outline-none focus:border-accent"
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold" htmlFor="cz-chat-email">
                <span>
                  E-posta {needEmail ? null : <span className="font-normal text-muted">(isteğe bağlı)</span>}
                </span>
                <input
                  id="cz-chat-email"
                  type="email"
                  required={needEmail}
                  maxLength={254}
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="h-11 rounded-[14px] border border-line bg-paper px-3.5 font-normal outline-none focus:border-accent"
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold" htmlFor="cz-chat-msg">
                Mesajınız
                <textarea
                  id="cz-chat-msg"
                  required
                  rows={4}
                  maxLength={2000}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className="resize-none rounded-[14px] border border-line bg-paper px-3.5 py-2.5 font-normal outline-none focus:border-accent"
                />
              </label>
              {error ? (
                <p role="alert" className="text-xs text-danger">
                  {error}
                </p>
              ) : null}
              <p className="text-xs leading-relaxed text-muted">
                Bilgileriniz yalnızca bu talebe yanıt vermek için işlenir.
                {privacyHref ? (
                  <>
                    {' '}
                    <a href={privacyHref} className="underline">
                      Aydınlatma metni
                    </a>
                  </>
                ) : null}
              </p>
              <button type="submit" disabled={busy} className="cz-btn cz-btn--red cz-btn--block mt-auto disabled:opacity-60">
                {busy ? 'Gönderiliyor…' : 'Sohbeti başlat'} <Icon name="arrow" />
              </button>
            </form>
          ) : (
            <p className="p-6 text-sm text-muted">Yükleniyor…</p>
          )}
        </section>
      ) : null}
    </>
  );
}

function Bubble({ from, body, meta }: { from: 'customer' | 'agent'; body: string; meta?: string }) {
  return (
    <div className={`flex ${from === 'customer' ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap ${from === 'customer' ? 'rounded-br-sm bg-accent text-accent-contrast' : 'rounded-bl-sm bg-surface ring-1 ring-[var(--cz-line-soft)]'}`}>
        {body}
        {meta ? <span className={`mt-0.5 block text-right text-[10px] ${from === 'customer' ? 'text-white/70' : 'text-subtle'}`}>{meta}</span> : null}
      </div>
    </div>
  );
}
