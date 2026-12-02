'use client';

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  Spinner,
  Textarea,
} from '@cozomia/ui';
import { REQUEST_STATUS_LABELS, type RequestStatus } from '@cozomia/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Star } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';

interface RequestRow {
  id: string;
  subject: string | null;
  requestStatus: RequestStatus;
  createdAt: string;
  updatedAt: string;
  rating: number | null;
  replies: number;
}

interface RequestView {
  id: string;
  subject: string | null;
  status: RequestStatus;
  createdAt: string;
  rating: number | null;
  ratingComment: string | null;
  resolvedAt: string | null;
  messages: {
    id: string;
    fromStaff: boolean;
    author: string | null;
    body: string;
    createdAt: string;
  }[];
}

export const REQUEST_TONE: Record<RequestStatus, 'warning' | 'info' | 'success'> = {
  AWAITING_REPLY: 'warning',
  ANSWERED: 'info',
  RESOLVED: 'success',
};
const dt = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});
const fieldError = (e: unknown) =>
  e instanceof ApiError ? (Object.values(e.fieldErrors)[0] ?? e.message) : errorMessage(e);

/** Hesabım → Taleplerim (ADR-057): the customer's requests and a form to open a new one. */
export function SupportRequests() {
  const qc = useQueryClient();
  const router = useRouter();
  const list = useQuery({
    queryKey: ['me', 'requests'],
    queryFn: () => api<{ data: RequestRow[] }>('/me/requests').then((r) => r.data),
  });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subject: '', message: '' });
  const create = useMutation({
    mutationFn: () =>
      api<{ data: RequestView }>('/me/requests', { method: 'POST', body: form }).then(
        (r) => r.data,
      ),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['me', 'requests'] });
      router.push(`/hesabim/taleplerim/${r.id}`);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <div className="grid gap-6">
      {open ? (
        <Card>
          <CardHeader>
            <CardTitle>Yeni talep</CardTitle>
            <CardDescription>
              Sorunuzu ya da isteğinizi yazın; ekibimiz yanıtladığında e-postayla haber vereceğiz.
            </CardDescription>
          </CardHeader>
          <CardBody>
            <form onSubmit={submit} className="grid gap-4">
              <Field id="req-subject" label="Konu">
                <Input
                  required
                  minLength={3}
                  maxLength={200}
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="Örn. Fatura, ders erişimi, sertifika"
                />
              </Field>
              <Field id="req-message" label="Talebiniz">
                <Textarea
                  required
                  minLength={10}
                  maxLength={5000}
                  rows={6}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                />
              </Field>
              {create.error ? <Alert tone="danger">{fieldError(create.error)}</Alert> : null}
              <div className="flex gap-2">
                <Button type="submit" loading={create.isPending}>
                  Talebi gönder
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  Vazgeç
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : (
        <Button className="justify-self-start" onClick={() => setOpen(true)}>
          Yeni talep oluştur
        </Button>
      )}

      {list.isPending ? <Spinner className="size-6" /> : null}
      {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
      {list.data && !list.data.length && !open ? (
        <EmptyState title="Henüz talebiniz yok">
          Bir sorunuz ya da isteğiniz olduğunda buradan bize yazabilirsiniz.
        </EmptyState>
      ) : null}
      {list.data?.length ? (
        <ul className="grid gap-3">
          {list.data.map((r) => (
            <li key={r.id}>
              <Link
                href={`/hesabim/taleplerim/${r.id}`}
                className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 transition-colors hover:bg-sunken"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.subject ?? 'Talep'}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {dt.format(new Date(r.createdAt))} ·{' '}
                    {r.replies ? `${r.replies} mesaj` : 'Yanıt bekleniyor'}
                  </p>
                </div>
                <Badge tone={REQUEST_TONE[r.requestStatus]}>
                  {REQUEST_STATUS_LABELS[r.requestStatus]}
                </Badge>
                <ChevronRight className="size-4 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** One request: the thread, a follow-up box and "Çözüldü" with a rating of the answer. */
export function SupportRequestDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const key = ['me', 'requests', id];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<{ data: RequestView }>(`/me/requests/${id}`).then((r) => r.data),
  });
  const [text, setText] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [resolving, setResolving] = useState(false);
  const refresh = (r: RequestView) => {
    qc.setQueryData(key, r);
    void qc.invalidateQueries({ queryKey: ['me', 'requests'], exact: true });
  };
  const reply = useMutation({
    mutationFn: () =>
      api<{ data: RequestView }>(`/me/requests/${id}/replies`, {
        method: 'POST',
        body: { body: text },
      }).then((r) => r.data),
    onSuccess: (r) => {
      setText('');
      refresh(r);
    },
  });
  const resolve = useMutation({
    mutationFn: () =>
      api<{ data: RequestView }>(`/me/requests/${id}/resolve`, {
        method: 'POST',
        body: { rating, comment },
      }).then((r) => r.data),
    onSuccess: (r) => {
      setResolving(false);
      refresh(r);
    },
  });

  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  const r = q.data;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/hesabim/taleplerim"
            className="text-sm text-muted underline-offset-4 hover:underline"
          >
            ← Taleplerim
          </Link>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl">{r.subject ?? 'Talep'}</h1>
          <p className="mt-1 text-sm text-muted">{dt.format(new Date(r.createdAt))}</p>
        </div>
        <Badge tone={REQUEST_TONE[r.status]}>{REQUEST_STATUS_LABELS[r.status]}</Badge>
      </div>

      <ol className="grid gap-3" aria-label="Yazışma">
        {r.messages.map((m) => (
          <li
            key={m.id}
            className={`max-w-[88%] rounded-2xl p-4 text-sm ${m.fromStaff ? 'bg-surface ring-1 ring-[var(--cz-line-soft)]' : 'justify-self-end bg-ink text-paper'}`}
          >
            <p className={`mb-1 text-xs ${m.fromStaff ? 'text-muted' : 'text-paper/70'}`}>
              {m.fromStaff ? `${m.author ?? 'Cozomia ekibi'} · Cozomia` : 'Siz'} ·{' '}
              {dt.format(new Date(m.createdAt))}
            </p>
            <p className="leading-relaxed whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
      </ol>

      {r.status === 'RESOLVED' ? (
        <Card>
          <CardBody className="grid gap-1">
            <p className="font-semibold">Talep çözüldü</p>
            {r.rating ? (
              <Stars value={r.rating} label={`Yanıtı 5 üzerinden ${r.rating} puanladınız`} />
            ) : null}
            {r.ratingComment ? <p className="text-sm text-muted">“{r.ratingComment}”</p> : null}
          </CardBody>
        </Card>
      ) : (
        <>
          {r.status === 'ANSWERED' ? (
            resolving ? (
              <Card>
                <CardHeader>
                  <CardTitle>Yanıtımızı puanlayın</CardTitle>
                  <CardDescription>
                    Talebiniz çözüldüyse aldığınız yanıtı puanlayın; talep “Çözüldü” olarak kapanır.
                  </CardDescription>
                </CardHeader>
                <CardBody className="grid gap-4">
                  <StarInput value={rating} onChange={setRating} />
                  <Field id="req-comment" label="Yorumunuz (isteğe bağlı)">
                    <Textarea
                      rows={3}
                      maxLength={1000}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                    />
                  </Field>
                  {resolve.error ? <Alert tone="danger">{fieldError(resolve.error)}</Alert> : null}
                  <div className="flex gap-2">
                    <Button
                      loading={resolve.isPending}
                      disabled={!rating}
                      onClick={() => resolve.mutate()}
                    >
                      Çözüldü olarak işaretle
                    </Button>
                    <Button variant="ghost" onClick={() => setResolving(false)}>
                      Vazgeç
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ) : (
              <Alert tone="info">
                Ekibimiz talebinizi yanıtladı. Sorununuz çözüldüyse{' '}
                <button
                  type="button"
                  className="font-semibold underline underline-offset-4"
                  onClick={() => setResolving(true)}
                >
                  çözüldü olarak işaretleyip yanıtı puanlayın
                </button>
                ; değilse aşağıdan yazmaya devam edin.
              </Alert>
            )
          ) : (
            <p className="text-sm text-muted">
              Talebiniz ekibimize ulaştı; yanıtladığımızda e-postayla haber vereceğiz.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reply.mutate();
            }}
            className="grid gap-3"
          >
            <Field id="req-reply" label="Mesajınız">
              <Textarea
                rows={4}
                maxLength={5000}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
            {reply.error ? <Alert tone="danger">{fieldError(reply.error)}</Alert> : null}
            <Button
              type="submit"
              variant="outline"
              className="justify-self-start"
              loading={reply.isPending}
              disabled={!text.trim()}
            >
              Gönder
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

function Stars({ value, label }: { value: number; label: string }) {
  return (
    <p className="flex gap-0.5 text-accent" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className="size-5" fill={n <= value ? 'currentColor' : 'none'} aria-hidden />
      ))}
    </p>
  );
}

const STAR_LABELS = [
  'Hiç yardımcı olmadı',
  'Az yardımcı oldu',
  'Fena değil',
  'Yardımcı oldu',
  'Çok yardımcı oldu',
];

function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Puanınız</legend>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="cursor-pointer rounded-md p-1 text-accent focus-within:ring-2 focus-within:ring-accent"
          >
            <input
              type="radio"
              name="req-rating"
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="sr-only"
            />
            <Star className="size-7" fill={n <= value ? 'currentColor' : 'none'} aria-hidden />
            <span className="sr-only">
              {n} — {STAR_LABELS[n - 1]}
            </span>
          </label>
        ))}
        {value ? <span className="ml-2 text-sm text-muted">{STAR_LABELS[value - 1]}</span> : null}
      </div>
    </fieldset>
  );
}
