'use client';

import { Alert, Badge, Button, Checkbox, ConfirmDialog, Input, Textarea } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pin } from 'lucide-react';
import { useFormatter } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { StaffSelect } from './shared';

export interface NoteDto {
  id: string;
  body: string;
  isPinned: boolean;
  createdAt: string;
  author: string | null;
}

type Target = { contactId: string } | { companyId: string } | { leadId: string };

/** Notes list + composer for a contact, company or lead. `invalidate` = query keys to refresh. */
export function NotesPanel({ target, notes, invalidate, canEdit }: { target: Target; notes: NoteDto[]; invalidate: unknown[][]; canEdit: boolean }) {
  const qc = useQueryClient();
  const format = useFormatter();
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const refresh = () => invalidate.forEach((k) => void qc.invalidateQueries({ queryKey: k }));
  const add = useMutation({
    mutationFn: () => api('/crm/notes', { method: 'POST', body: { ...target, body, isPinned: pinned } }),
    onSuccess: () => {
      setBody('');
      setPinned(false);
      refresh();
    },
  });
  return (
    <div className="grid gap-4">
      {canEdit ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) add.mutate();
          }}
        >
          <label htmlFor="note-body" className="sr-only">
            Yeni not
          </label>
          <Textarea id="note-body" rows={3} placeholder="Görüşme notu, ihtiyaç, bağlam…" value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm text-muted">
              <Checkbox checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Sabitle
            </label>
            <Button type="submit" size="sm" loading={add.isPending} disabled={!body.trim()}>
              Not ekle
            </Button>
          </div>
          {add.error ? <Alert tone="danger">{errorMessage(add.error)}</Alert> : null}
        </form>
      ) : null}
      <ul className="grid gap-3">
        {notes.map((n) => (
          <li key={n.id} className="rounded-md border border-line bg-paper p-3">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{n.body}</p>
            <p className="mt-2 flex items-center gap-2 text-xs text-subtle">
              {n.isPinned ? <Pin className="size-3" aria-label="Sabit" /> : null}
              {n.author ?? 'Sistem'} · {format.dateTime(new Date(n.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </li>
        ))}
        {!notes.length ? <li className="text-sm text-muted">Not yok.</li> : null}
      </ul>
    </div>
  );
}

interface TaskDto {
  id: string;
  title: string;
  dueAt: string | null;
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  assignee: { id: string; email: string } | null;
  contact?: { id: string; firstName: string; lastName: string } | null;
  lead?: { id: string; title: string } | null;
}

const PRIORITY = { LOW: { label: 'Düşük', tone: 'neutral' }, NORMAL: { label: 'Normal', tone: 'info' }, HIGH: { label: 'Yüksek', tone: 'danger' } } as const;

export function TaskRow({ t, onChanged, showLinks = false }: { t: TaskDto; onChanged: () => void; showLinks?: boolean }) {
  const format = useFormatter();
  const overdue = t.status === 'OPEN' && t.dueAt && new Date(t.dueAt) < new Date();
  const toggle = useMutation({
    mutationFn: () => api(`/crm/tasks/${t.id}/status`, { method: 'PATCH', body: { status: t.status === 'DONE' ? 'OPEN' : 'DONE' } }),
    onSuccess: onChanged,
  });
  return (
    <li className="flex items-start gap-3 py-2.5">
      <Checkbox aria-label={`${t.title} tamamlandı`} checked={t.status === 'DONE'} disabled={toggle.isPending || t.status === 'CANCELLED'} onChange={() => toggle.mutate()} />
      <div className="min-w-0 flex-1 text-sm">
        <p className={t.status === 'DONE' ? 'text-muted line-through' : 'font-medium'}>{t.title}</p>
        <p className="flex flex-wrap gap-x-2 text-xs text-muted">
          {t.dueAt ? <span className={overdue ? 'font-medium text-danger' : ''}>{format.dateTime(new Date(t.dueAt), { dateStyle: 'medium', timeStyle: 'short' })}</span> : <span>Tarih yok</span>}
          {t.assignee ? <span>· {t.assignee.email}</span> : null}
          {showLinks && t.contact ? (
            <a className="underline" href={`/yonetim/kisiler/${t.contact.id}`}>
              · {`${t.contact.firstName} ${t.contact.lastName}`.trim()}
            </a>
          ) : null}
          {showLinks && t.lead ? (
            <a className="underline" href={`/yonetim/firsatlar/${t.lead.id}`}>
              · {t.lead.title}
            </a>
          ) : null}
        </p>
      </div>
      <Badge tone={PRIORITY[t.priority].tone}>{PRIORITY[t.priority].label}</Badge>
      {t.status === 'CANCELLED' ? <Badge>İptal</Badge> : null}
    </li>
  );
}

/** Task list + quick-add for a contact or lead. */
export function TasksPanel({ target, canEdit }: { target: { contactId: string } | { leadId: string }; canEdit: boolean }) {
  const qc = useQueryClient();
  const key = ['crm', 'tasks', target];
  const params = new URLSearchParams({ pageSize: '50', ...('contactId' in target ? { contactId: target.contactId } : { leadId: target.leadId }) });
  const list = useQuery({ queryKey: key, queryFn: () => api<{ data: TaskDto[] }>(`/crm/tasks?${params}`).then((r) => r.data) });
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH'>('NORMAL');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => api('/crm/tasks', { method: 'POST', body: { ...target, title, priority, assigneeId, dueAt: dueAt ? new Date(dueAt).toISOString() : null } }),
    onSuccess: () => {
      setTitle('');
      setDueAt('');
      void qc.invalidateQueries({ queryKey: ['crm', 'tasks'] });
    },
  });
  return (
    <div className="grid gap-4">
      {canEdit ? (
        <form
          className="grid gap-2 rounded-md border border-dashed border-line-strong p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) add.mutate();
          }}
        >
          <Input aria-label="Görev" placeholder="ör. Teklifi e-postayla gönder" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid gap-2 sm:grid-cols-[1fr_140px_1fr_auto]">
            <Input aria-label="Son tarih" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            <select aria-label="Öncelik" className="h-10 rounded-md border border-line-strong bg-surface px-2 text-sm" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
              <option value="LOW">Düşük</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">Yüksek</option>
            </select>
            <StaffSelect aria-label="Görevli" value={assigneeId} onChange={setAssigneeId} emptyLabel="Bana ata" />
            <Button type="submit" loading={add.isPending} disabled={!title.trim()}>
              Ekle
            </Button>
          </div>
          {add.error ? <Alert tone="danger">{errorMessage(add.error)}</Alert> : null}
        </form>
      ) : null}
      <ul className="divide-y divide-line">
        {list.data?.map((t) => <TaskRow key={t.id} t={t} onChanged={() => void qc.invalidateQueries({ queryKey: ['crm', 'tasks'] })} />)}
        {list.data && !list.data.length ? <li className="py-2 text-sm text-muted">Görev yok.</li> : null}
      </ul>
    </div>
  );
}

export function DeleteButton({ label, title, description, onConfirm }: { label: string; title: string; description: string; onConfirm: () => Promise<void> }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-danger">
          {label}
        </Button>
      }
      title={title}
      description={description}
      confirmLabel={label}
      onConfirm={onConfirm}
    />
  );
}
