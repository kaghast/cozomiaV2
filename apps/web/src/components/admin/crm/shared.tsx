'use client';

import { COOKIES, CSRF_HEADER } from '@cozomia/shared';
import { LIFECYCLE_LABELS } from '@cozomia/validation';
import { Alert, Badge, Button, Select, Spinner, type Tone } from '@cozomia/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Download, Globe, LogIn, Mail, MessageSquare, MousePointerClick, NotebookPen, Sparkles, Target, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useFormatter } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage, toApiError } from '@/lib/api/errors';
import { API_PUBLIC_URL } from '@/lib/env';

export interface StaffUser {
  id: string;
  email: string;
  name: string;
}

export function useStaff() {
  return useQuery({ queryKey: ['crm', 'staff'], queryFn: () => api<{ data: StaffUser[] }>('/crm/staff').then((r) => r.data), staleTime: 5 * 60_000 });
}

export function StaffSelect({ id, value, onChange, emptyLabel = 'Atanmamış', ...rest }: { id?: string; value: string | null | undefined; onChange: (v: string | null) => void; emptyLabel?: string; 'aria-label'?: string }) {
  const staff = useStaff();
  return (
    <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest}>
      <option value="">{emptyLabel}</option>
      {staff.data?.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
        </option>
      ))}
    </Select>
  );
}

const LIFECYCLE_TONE: Record<string, Tone> = { LEAD: 'neutral', PROSPECT: 'info', CUSTOMER: 'success', ALUMNI: 'accent' };

export function LifecycleBadge({ value }: { value: string }) {
  return <Badge tone={LIFECYCLE_TONE[value] ?? 'neutral'}>{LIFECYCLE_LABELS[value as keyof typeof LIFECYCLE_LABELS] ?? value}</Badge>;
}

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 });
export const formatMoney = (v: number | null | undefined) => (v == null ? '—' : money.format(v));

export const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim();

/** Authenticated file download (export) with CSRF-safe GET and error surfacing. */
export function DownloadButton({ path, label }: { path: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        variant="outline"
        size="sm"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const csrf = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIES.csrf}=`))?.slice(COOKIES.csrf.length + 1);
            const res = await fetch(`${API_PUBLIC_URL}/api/v1${path}`, { credentials: 'include', headers: { [CSRF_HEADER]: decodeURIComponent(csrf ?? '') } });
            if (!res.ok) throw await toApiError(res);
            const name = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'export';
            const url = URL.createObjectURL(await res.blob());
            const a = Object.assign(document.createElement('a'), { href: url, download: name });
            a.click();
            URL.revokeObjectURL(url);
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download /> {label}
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}

/* ───────────── Timeline ───────────── */

interface TimelineItem {
  id: string;
  source: 'crm' | 'web';
  type: string;
  label: string;
  channel: string;
  occurredAt: string;
  subjectType: string | null;
  subjectId: string | null;
  pageUrl: string | null;
  metadata: Record<string, unknown> | null;
  actor: string | null;
}

const ICONS: Record<string, typeof Globe> = {
  ACCOUNT_REGISTERED: UserPlus,
  LOGIN: LogIn,
  LOGOUT: LogIn,
  EMAIL_VERIFIED: Mail,
  FORM_SUBMITTED: MessageSquare,
  NOTE_ADDED: NotebookPen,
  LEAD_CREATED: Target,
  LEAD_STAGE_CHANGED: Target,
  VISITOR_LINKED: Sparkles,
  page_view: Globe,
  cta_click: MousePointerClick,
};

const FILTERS = [
  { value: '', label: 'Tümü' },
  { value: 'ACCOUNT_REGISTERED,EMAIL_VERIFIED,LOGIN,LOGOUT,PASSWORD_RESET', label: 'Hesap' },
  { value: 'FORM_SUBMITTED', label: 'Formlar' },
  { value: 'LEAD_CREATED,LEAD_STAGE_CHANGED', label: 'Fırsatlar' },
  { value: 'NOTE_ADDED,TASK_COMPLETED', label: 'Notlar ve görevler' },
  { value: 'page_view,cta_click', label: 'Web sitesi' },
];

function describe(i: TimelineItem): string | null {
  const m = i.metadata ?? {};
  if (i.type === 'LEAD_STAGE_CHANGED') return `${m.title ?? ''}: ${m.from ?? ''} → ${m.to ?? ''}`;
  if (i.type === 'LEAD_CREATED' || i.type === 'TASK_COMPLETED') return String(m.title ?? '');
  if (i.type === 'FORM_SUBMITTED') return String(m.form ?? '');
  if (i.type === 'page_view') return [m.title, i.pageUrl].filter(Boolean).join(' · ') + (m.durationMs ? ` · ${Math.round(Number(m.durationMs) / 1000)} sn` : '');
  if (i.type === 'cta_click') return `${m.label ?? ''} (${i.pageUrl})`;
  return null;
}

/** Unified CRM + website timeline with type filters and "load more". */
export function Timeline({ contactId }: { contactId: string }) {
  const format = useFormatter();
  const [types, setTypes] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['crm', 'timeline', contactId, types],
    queryFn: ({ pageParam }) =>
      api<{ data: { items: TimelineItem[]; nextBefore: string | null } }>(
        `/crm/contacts/${contactId}/timeline?limit=30${types ? `&types=${types}` : ''}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`,
      ).then((r) => r.data),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="grid gap-4">
      <div role="group" aria-label="Zaman çizelgesi filtresi" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={types === f.value}
            onClick={() => setTypes(f.value)}
            className="rounded-full border border-line px-3 py-1 text-xs aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
          >
            {f.label}
          </button>
        ))}
      </div>
      {q.isPending ? <Spinner className="size-5" /> : null}
      {q.error ? <Alert tone="danger">{errorMessage(q.error)}</Alert> : null}
      {!q.isPending && !items.length ? <p className="text-sm text-muted">Kayıt yok.</p> : null}
      <ol className="relative grid gap-4 border-l border-line pl-6">
        {items.map((i) => {
          const Icon = ICONS[i.type] ?? Sparkles;
          const detail = describe(i);
          return (
            <li key={`${i.source}-${i.id}`} className="relative">
              <span className="absolute -left-[33px] top-0.5 grid size-5 place-items-center rounded-full border border-line bg-surface text-muted">
                <Icon className="size-3" aria-hidden="true" />
              </span>
              <p className="text-sm">
                <span className="font-medium">{i.label}</span>
                {i.actor ? <span className="text-muted"> · {i.actor}</span> : null}
              </p>
              {detail ? <p className="text-sm text-muted">{detail}</p> : null}
              {i.subjectType === 'lead' && i.subjectId ? (
                <Link href={`/yonetim/firsatlar/${i.subjectId}`} className="text-xs underline underline-offset-4">
                  Fırsatı aç
                </Link>
              ) : null}
              {i.subjectType === 'form_submission' && i.subjectId ? (
                <Link href={`/yonetim/formlar/${i.subjectId}`} className="text-xs underline underline-offset-4">
                  Gönderimi aç
                </Link>
              ) : null}
              <p className="text-xs text-subtle">
                <time dateTime={i.occurredAt}>{format.dateTime(new Date(i.occurredAt), { dateStyle: 'medium', timeStyle: 'short' })}</time> · {i.source === 'web' ? 'Web sitesi' : i.channel}
              </p>
            </li>
          );
        })}
      </ol>
      {q.hasNextPage ? (
        <Button variant="outline" size="sm" className="justify-self-start" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          Daha eski kayıtlar
        </Button>
      ) : null}
    </div>
  );
}
