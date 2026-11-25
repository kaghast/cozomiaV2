'use client';

import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Input, Label, type Tone } from '@cozomia/ui';
import { useFormatter } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';

export type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';

export const STATUS_LABEL: Record<ContentStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Taslak', tone: 'neutral' },
  PUBLISHED: { label: 'Yayında', tone: 'success' },
  SCHEDULED: { label: 'Zamanlandı', tone: 'info' },
  ARCHIVED: { label: 'Arşiv', tone: 'neutral' },
};

export interface RevisionDto {
  id: string;
  kind: 'PUBLISH' | 'SCHEDULE' | 'RESTORE_POINT';
  note: string | null;
  createdAt: string;
  createdBy: string | null;
  isLive: boolean;
  isScheduled: boolean;
}

const KIND_LABEL = { PUBLISH: 'Yayın', SCHEDULE: 'Zamanlama', RESTORE_POINT: 'Geri yükleme öncesi' } as const;

/** Status, publish/schedule/unpublish actions and revision history for a page or post. */
export function PublishPanel({
  status,
  hasUnpublishedChanges,
  dirty,
  publishedAt,
  scheduledAt,
  livePath,
  previewHref,
  revisions,
  canPublish,
  canEdit,
  busy,
  onPublish,
  onUnschedule,
  onUnpublish,
  onRestore,
  extra,
}: {
  status: ContentStatus;
  hasUnpublishedChanges: boolean;
  dirty: boolean;
  publishedAt: string | null;
  scheduledAt: string | null;
  livePath: string | null;
  previewHref: string;
  revisions: RevisionDto[];
  canPublish: boolean;
  canEdit: boolean;
  busy: boolean;
  onPublish: (opts: { publishAt?: string; note?: string }) => Promise<void>;
  onUnschedule: () => Promise<void>;
  onUnpublish: () => Promise<void>;
  onRestore: (revisionId: string) => Promise<void>;
  extra?: React.ReactNode;
}) {
  const format = useFormatter();
  const [when, setWhen] = useState('');
  const [note, setNote] = useState('');
  const fmt = (d: string) => format.dateTime(new Date(d), { dateStyle: 'medium', timeStyle: 'short' });
  const s = STATUS_LABEL[status];

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Yayın <Badge tone={s.tone}>{s.label}</Badge>
          </CardTitle>
        </CardHeader>
        <CardBody className="grid gap-4 text-sm">
          {publishedAt && status === 'PUBLISHED' ? <p className="text-muted">İlk yayın: {fmt(publishedAt)}</p> : null}
          {scheduledAt ? (
            <Alert tone="info">
              {fmt(scheduledAt)} tarihinde yayına alınacak.{' '}
              {canPublish ? (
                <button type="button" className="underline" onClick={() => void onUnschedule()}>
                  Zamanlamayı iptal et
                </button>
              ) : null}
            </Alert>
          ) : null}
          {dirty ? <Alert tone="warning">Kaydedilmemiş değişiklikler var. Yayınlamadan önce kaydedin.</Alert> : hasUnpublishedChanges && status !== 'DRAFT' ? <Alert tone="warning">Kaydedilmiş ancak yayınlanmamış değişiklikler var.</Alert> : null}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={previewHref} target="_blank">
                Önizle
              </Link>
            </Button>
            {livePath && status === 'PUBLISHED' ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={livePath} target="_blank">
                  Canlı sayfayı aç
                </Link>
              </Button>
            ) : null}
          </div>
          {canPublish ? (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="publish-note">Sürüm notu (isteğe bağlı)</Label>
                <Input id="publish-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="ör. Fiyat bilgisi güncellendi" />
              </div>
              <Button disabled={dirty} loading={busy} onClick={() => onPublish({ note: note || undefined }).then(() => setNote(''))}>
                Şimdi yayınla
              </Button>
              <div className="grid gap-1.5">
                <Label htmlFor="publish-at">İleri tarihte yayınla (yerel saat)</Label>
                <div className="flex gap-2">
                  <Input id="publish-at" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                  <Button
                    variant="outline"
                    disabled={dirty || !when || new Date(when).getTime() < Date.now() + 60_000}
                    loading={busy}
                    onClick={() => onPublish({ publishAt: new Date(when).toISOString(), note: note || undefined }).then(() => setWhen(''))}
                  >
                    Zamanla
                  </Button>
                </div>
              </div>
              {status === 'PUBLISHED' ? (
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="sm" className="justify-self-start text-danger">
                      Yayından kaldır
                    </Button>
                  }
                  title="Yayından kaldırılsın mı?"
                  description="İçerik ziyaretçilere gösterilmez ve menülerden düşer. Taslak ve sürüm geçmişi korunur."
                  confirmLabel="Yayından kaldır"
                  onConfirm={onUnpublish}
                />
              ) : null}
            </>
          ) : (
            <p className="text-muted">Yayınlama yetkiniz yok (&quot;content.publish&quot;).</p>
          )}
          {extra}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sürüm geçmişi</CardTitle>
        </CardHeader>
        <CardBody>
          {revisions.length ? (
            <ol className="grid gap-3 text-sm">
              {revisions.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3">
                  <div>
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{KIND_LABEL[r.kind]}</span>
                      {r.isLive ? <Badge tone="success">Yayında</Badge> : null}
                      {r.isScheduled ? <Badge tone="info">Zamanlı</Badge> : null}
                    </p>
                    <p className="text-xs text-muted">
                      {fmt(r.createdAt)}
                      {r.createdBy ? ` · ${r.createdBy}` : ''}
                    </p>
                    {r.note ? <p className="text-xs">{r.note}</p> : null}
                  </div>
                  {canEdit ? (
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" size="sm">
                          Geri yükle
                        </Button>
                      }
                      title="Bu sürüm geri yüklensin mi?"
                      description="Sürüm çalışma kopyasına alınır; mevcut çalışma kopyası ayrıca saklanır. Yayına almak için ardından yayınlayın."
                      confirmLabel="Geri yükle"
                      tone="primary"
                      onConfirm={() => onRestore(r.id)}
                    />
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">Henüz yayınlanmış sürüm yok.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
