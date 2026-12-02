'use client';

import { COOKIES } from '@cozomia/shared';
import { pathMatches } from '@cozomia/validation';
import { MessageCircle, X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { useRealtime } from '@/lib/realtime';
import { hasAnalyticsConsent } from './consent-banner';
import { CONSENT_CHANGED_EVENT, VISITOR_COOKIE } from './consent-events';
import { Icon } from './icon';

interface Status {
  enabled: boolean;
  online: boolean;
  title: string;
  greeting: string;
  offlineMessage: string;
  requireEmail: boolean;
  invitationRules: { id: string; delaySeconds: number; pagePatterns: string[]; minPageViews: number }[];
}
interface Invitation {
  id: string;
  message: string;
  agent: string | null;
}
const PAGE_VIEWS_KEY = 'cz_chat_pv';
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
  /** The customer left an e-mail (else the thread offers a small contact form, ADR-056). */
  hasEmail?: boolean;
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

/** Analytics visitor id, only with analytics consent (invitations are for consented visitors only). */
const consentedVisitorId = () => {
  const id = hasAnalyticsConsent() ? cookie(VISITOR_COOKIE) : undefined;
  return id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
};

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
  const [visitorId, setVisitorId] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [answered, setAnswered] = useState<Invitation | null>(null);
  const [pageViews, setPageViews] = useState(0);
  const [contact, setContact] = useState({ name: '', email: '' });
  const [contactState, setContactState] = useState<'idle' | 'saved' | 'hidden'>('idle');
  const acceptRef = useRef<HTMLButtonElement>(null);

  const loadStatus = useCallback(() => {
    api<{ data: Status }>('/chat/status', { noRefresh: true })
      .then((r) => setStatus(r.data))
      .catch(() => undefined);
  }, []);

  const loadConversation = useCallback(async () => {
    const r = await api<{ data: Conversation | null }>('/chat/conversation', { noRefresh: true }).catch(() => ({ data: null }));
    setConv(r.data);
    setLoaded(true);
    return r.data;
  }, []);

  useEffect(() => {
    loadStatus();
    // A returning visitor (cookie) or a signed-in user may already have a thread.
    void loadConversation();
  }, [loadConversation, loadStatus]);

  // Visitor id appears once analytics is accepted (the tracker sets the cookie on its first send).
  useEffect(() => {
    const read = () => setVisitorId(consentedVisitorId());
    read();
    const t = setTimeout(read, 1500);
    window.addEventListener(CONSENT_CHANGED_EVENT, read);
    return () => {
      clearTimeout(t);
      window.removeEventListener(CONSENT_CHANGED_EVENT, read);
    };
  }, [pathname]);

  // Pages seen in this tab session (for "at least N pages" rules).
  useEffect(() => {
    if (!visitorId) return;
    try {
      const n = Number(sessionStorage.getItem(PAGE_VIEWS_KEY) ?? '0') + 1;
      sessionStorage.setItem(PAGE_VIEWS_KEY, String(n));
      setPageViews(n);
    } catch {
      setPageViews(1);
    }
  }, [pathname, visitorId]);

  // Visitors with a closed (finished) conversation may be invited again. Personal invitations are
  // listened for whenever chat is enabled: the page may have loaded before an agent came online
  // (the agent on the live visitors screen is online by definition). Rule timers need an agent.
  const invitable = Boolean(visitorId && status?.enabled && loaded && (!conv || conv.status === 'CLOSED') && !pathname.startsWith('/odeme'));
  const canInvite = invitable && Boolean(status?.online);

  // Rule-based invitation: first matching rule's timer; the server decides (frequency limits).
  useEffect(() => {
    if (!canInvite || open || invitation || answered || !status) return;
    const rule = status.invitationRules.find((r) => pathMatches(r.pagePatterns, pathname) && pageViews >= r.minPageViews);
    if (!rule) return;
    const t = setTimeout(() => {
      api<{ data: Invitation | null }>('/chat/invitations', { method: 'POST', noRefresh: true, body: { visitorId, ruleId: rule.id, path: pathname, pageViews } })
        .then((r) => {
          if (r.data && !openRef.current) setInvitation(r.data);
        })
        .catch(() => undefined);
    }, rule.delaySeconds * 1000);
    return () => clearTimeout(t);
  }, [canInvite, open, invitation, answered, status, pathname, pageViews, visitorId]);

  // Personal invitations from an agent watching the live visitors screen.
  useRealtime(
    '/visitor',
    {
      invitation: (inv: Invitation) => {
        if (openRef.current) return;
        setInvitation(inv);
        loadStatus(); // the agent is online now
      },
    },
    invitable,
    visitorId ? { visitorId } : undefined,
  );

  const respond = (inv: Invitation, action: 'ACCEPTED' | 'DISMISSED') =>
    void api(`/chat/invitations/${inv.id}/respond`, { method: 'POST', noRefresh: true, body: { visitorId, action } }).catch(() => undefined);
  // Accepting starts the conversation at once (ADR-056); if that fails, the pre-chat form opens.
  const acceptInvitation = async () => {
    if (!invitation || busy) return;
    const inv = invitation;
    setBusy(true);
    try {
      const r = await api<{ data: Conversation }>(`/chat/invitations/${inv.id}/accept`, { method: 'POST', noRefresh: true, body: { visitorId, path: pathname } });
      setConv(r.data);
      setAnswered(null);
      setContactState('idle');
    } catch {
      respond(inv, 'ACCEPTED');
      setAnswered(inv);
    } finally {
      setBusy(false);
      setInvitation(null);
      setOpen(true);
    }
  };
  const dismissInvitation = () => {
    if (!invitation) return;
    respond(invitation, 'DISMISSED');
    setInvitation(null);
    setAnswered({ ...invitation, id: '' }); // no further invitations on this page view
  };

  // The invitation dialog takes focus; Escape answers "not now".
  const inviteOpen = Boolean(invitation && !open);
  const dismissRef = useRef(dismissInvitation);
  dismissRef.current = dismissInvitation;
  useEffect(() => {
    if (!inviteOpen) return;
    const t = setTimeout(() => acceptRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [inviteOpen]);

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
  // Accepting an invitation after a finished conversation starts a new one (fresh pre-chat form).
  const thread = conv && !(answered?.id && conv.status === 'CLOSED') ? conv : null;

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const vid = consentedVisitorId();
      const r = await api<{ data: Conversation }>('/chat/conversation', {
        method: 'POST',
        noRefresh: true,
        body: { name: form.name, email: form.email || undefined, message: form.message, path: pathname, ...(vid ? { visitorId: vid, ...(answered?.id ? { invitationId: answered.id } : {}) } : {}) },
      });
      setConv(r.data);
      setAnswered(null);
      setForm((f) => ({ ...f, message: '' }));
    } catch (err) {
      // Show the field's own message (e.g. "Adınız yalnızca harf içermeli.") instead of the generic title.
      setError(err instanceof ApiError ? (Object.values(err.fieldErrors)[0] ?? err.message) : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveContact = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ data: Conversation }>('/chat/conversation/contact', { method: 'POST', noRefresh: true, body: { name: contact.name, email: contact.email } });
      setConv(r.data);
      setContactState('saved');
    } catch (err) {
      setError(err instanceof ApiError ? (Object.values(err.fieldErrors)[0] ?? err.message) : errorMessage(err));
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
      {invitation && !open ? (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-[rgb(28_28_28/0.45)] p-5 backdrop-blur-[2px]" onClick={(e) => e.target === e.currentTarget && dismissInvitation()}>
          <div role="dialog" aria-modal="true" aria-labelledby="cz-invite-title" aria-describedby="cz-invite-msg" className="relative w-[min(26rem,100%)] rounded-[24px] bg-surface p-7 text-ink shadow-[0_40px_80px_-30px_rgb(44_44_44/0.6)]">
            <button type="button" onClick={dismissInvitation} aria-label="Daveti kapat" className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-muted hover:bg-sunken">
              <X className="size-4" aria-hidden />
            </button>
            <span aria-hidden className="relative grid size-14 place-items-center rounded-full bg-accent text-accent-contrast">
              <MessageCircle className="size-6" />
              <span className="absolute right-0.5 bottom-0.5 size-3.5 rounded-full border-2 border-surface bg-success" />
            </span>
            <p className="mt-5 font-mono text-[11px] tracking-[0.12em] text-muted">{invitation.agent ? `${invitation.agent} · Eğitim danışmanı` : 'Eğitim danışmanı'}</p>
            <h2 id="cz-invite-title" className="mt-1 font-display text-2xl leading-tight font-light tracking-tight">
              Eğitim danışmanı sizinle konuşmak istiyor
            </h2>
            <p id="cz-invite-msg" className="mt-3 text-sm leading-relaxed text-muted">
              {invitation.message}
            </p>
            <div className="mt-6 grid gap-2">
              <button ref={acceptRef} type="button" onClick={() => void acceptInvitation()} disabled={busy} className="cz-btn cz-btn--red cz-btn--block justify-center disabled:opacity-60">
                {busy ? 'Bağlanıyor…' : 'Sohbeti başlat'} <Icon name="arrow" />
              </button>
              <button type="button" onClick={dismissInvitation} className="h-11 rounded-full text-sm font-medium text-muted hover:bg-sunken">
                Şimdi değil
              </button>
            </div>
          </div>
        </div>
      ) : null}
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
            <p className="mt-1 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] opacity-80">
              <span aria-hidden className={`size-2 rounded-full ${status?.online ? 'bg-success' : 'bg-line-strong'}`} />
              {status?.online ? (thread?.agent ? `${thread.agent} yanıtlıyor` : 'Çevrim içi') : 'Çevrim dışı · e-postayla döneriz'}
            </p>
          </header>

          {thread ? (
            <>
              <div ref={scroller} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-paper px-4 py-4" aria-live="polite" aria-relevant="additions">
                {status?.greeting ? <Bubble from="agent" body={status.greeting} /> : null}
                {thread.messages.map((m) =>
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
              {!thread.hasEmail && contactState === 'idle' ? (
                <form onSubmit={saveContact} className="grid gap-2 border-t border-line bg-sunken/60 px-3 py-3" aria-label="İletişim bilgileriniz">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs leading-relaxed text-muted">Size e-postayla da dönebilmemiz için iletişim bilgilerinizi bırakın.</p>
                    <button type="button" onClick={() => setContactState('hidden')} aria-label="İletişim formunu kapat" className="grid size-6 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken">
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    {thread.name ? null : (
                      <>
                        <label htmlFor="cz-chat-cname" className="sr-only">
                          Adınız
                        </label>
                        <input id="cz-chat-cname" placeholder="Adınız" maxLength={120} autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className="h-9 min-w-0 flex-1 rounded-[10px] border border-line bg-paper px-2.5 text-sm outline-none focus:border-accent" />
                      </>
                    )}
                    <label htmlFor="cz-chat-cemail" className="sr-only">
                      E-posta
                    </label>
                    <input id="cz-chat-cemail" type="email" required placeholder="E-posta" maxLength={254} autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className="h-9 min-w-0 flex-[1.4] rounded-[10px] border border-line bg-paper px-2.5 text-sm outline-none focus:border-accent" />
                    <button type="submit" disabled={busy} className="h-9 shrink-0 rounded-full bg-ink px-3.5 text-xs font-semibold text-paper disabled:opacity-60">
                      Kaydet
                    </button>
                  </div>
                </form>
              ) : contactState === 'saved' ? (
                <p role="status" className="border-t border-line bg-sunken/60 px-4 py-2 text-xs text-muted">
                  Teşekkürler, bilgileriniz kaydedildi.
                </p>
              ) : null}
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
                    placeholder={thread.status === 'CLOSED' ? 'Yeni bir mesajla görüşmeyi yeniden başlatın…' : 'Mesajınızı yazın…'}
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
              {answered?.id ? <Bubble from="agent" body={answered.message} meta={answered.agent ?? undefined} /> : <p className="text-sm text-muted">{status?.online ? status.greeting : status?.offlineMessage}</p>}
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
