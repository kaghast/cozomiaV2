'use client';

import { slugify } from '@cozomia/validation';
import { Alert, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Input, Spinner } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

interface Taxonomy {
  id: string;
  kind: 'CATEGORY' | 'TAG';
  name: string;
  slug: string;
  postCount: number;
}

export function TaxonomyManager({ kind, canEdit, canDelete }: { kind: 'CATEGORY' | 'TAG'; canEdit: boolean; canDelete: boolean }) {
  const qc = useQueryClient();
  const title = kind === 'CATEGORY' ? 'Kategoriler' : 'Etiketler';
  const list = useQuery({ queryKey: ['admin', 'taxonomies'], queryFn: () => api<{ data: Taxonomy[] }>('/cms/taxonomies').then((r) => r.data) });
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api('/cms/taxonomies', { method: 'POST', body: { kind, name: name.trim(), slug: slugify(name) } }),
    onSuccess: () => {
      setName('');
      setError(null);
      void qc.invalidateQueries({ queryKey: ['admin', 'taxonomies'] });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const items = list.data?.filter((t) => t.kind === kind) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {canEdit ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }}
          >
            <Input aria-label={`Yeni ${kind === 'CATEGORY' ? 'kategori' : 'etiket'} adı`} placeholder="Ad" value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="outline" loading={create.isPending}>
              Ekle
            </Button>
          </form>
        ) : null}
        {list.isPending ? <Spinner className="size-5" /> : null}
        <ul className="divide-y divide-line">
          {items.map((t) => (
            <TaxonomyRow key={t.id} t={t} canEdit={canEdit} canDelete={canDelete} onError={setError} />
          ))}
          {!list.isPending && !items.length ? <li className="py-3 text-sm text-muted">Henüz kayıt yok.</li> : null}
        </ul>
      </CardBody>
    </Card>
  );
}

function TaxonomyRow({ t, canEdit, canDelete, onError }: { t: Taxonomy; canEdit: boolean; canDelete: boolean; onError: (e: string | null) => void }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(t.name);
  const [slug, setSlug] = useState(t.slug);
  const save = useMutation({
    mutationFn: () => api(`/cms/taxonomies/${t.id}`, { method: 'PUT', body: { kind: t.kind, name, slug } }),
    onSuccess: () => {
      setEditing(false);
      onError(null);
      void qc.invalidateQueries({ queryKey: ['admin', 'taxonomies'] });
    },
    onError: (e) => onError(errorMessage(e)),
  });
  if (editing) {
    return (
      <li className="grid gap-2 py-3 sm:grid-cols-[1fr_1fr_auto]">
        <Input aria-label="Ad" value={name} onChange={(e) => setName(e.target.value)} />
        <Input aria-label="Kısa ad" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
        <div className="flex gap-1">
          <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
            Kaydet
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Vazgeç
          </Button>
        </div>
      </li>
    );
  }
  return (
    <li className="flex items-center justify-between gap-3 py-3 text-sm">
      <span>
        <span className="font-medium">{t.name}</span> <span className="font-mono text-xs text-subtle">/{t.slug}</span>
        <span className="ml-2 text-muted">{t.postCount} yazı</span>
      </span>
      <span className="flex gap-1">
        {canEdit ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Düzenle
          </Button>
        ) : null}
        {canDelete ? (
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="ghost">
                Sil
              </Button>
            }
            title={`"${t.name}" silinsin mi?`}
            description="Yazılardan kaldırılır. Yayındaki yazılarda bir sonraki yayına kadar görünmeye devam eder."
            confirmLabel="Sil"
            onConfirm={async () => {
              await api(`/cms/taxonomies/${t.id}`, { method: 'DELETE' });
              void qc.invalidateQueries({ queryKey: ['admin', 'taxonomies'] });
            }}
          />
        ) : null}
      </span>
    </li>
  );
}
