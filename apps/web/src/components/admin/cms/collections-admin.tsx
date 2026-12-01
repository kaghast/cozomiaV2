'use client';

import { COLLECTION_DESCRIPTORS, type CollectionKind } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Field, Input, Select, Spinner, Textarea } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { DeleteButton } from '../crm/work-panels';
import { FieldInput } from './block-editor';
import { MediaPicker } from './media-picker';
import { DragHandle, useSortable } from './sortable';

interface Item {
  id: string;
  kind: CollectionKind;
  status: 'DRAFT' | 'PUBLISHED';
  title: string;
  slug: string | null;
  summary: string | null;
  group: string | null;
  coverMediaId: string | null;
  startsAt: string | null;
  data: Record<string, unknown>;
  media: Record<string, MediaDto>;
  updatedAt: string;
}

const dtf = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const slugify = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c]!)
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);

export function CollectionsAdmin({ kind, perms }: { kind: CollectionKind; perms: { create: boolean; update: boolean; publish: boolean; delete: boolean } }) {
  const d = COLLECTION_DESCRIPTORS[kind];
  const qc = useQueryClient();
  const key = ['cms', 'collections', kind];
  const list = useQuery({ queryKey: key, queryFn: () => api<{ data: Item[] }>(`/cms/collections/${kind.toLowerCase()}`).then((r) => r.data) });
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [order, setOrder] = useState<Item[]>([]);
  useEffect(() => setOrder(list.data ?? []), [list.data]);
  const reorder = useMutation({
    mutationFn: (items: Item[]) => api(`/cms/collections/${kind.toLowerCase()}/order`, { method: 'PUT', body: { ids: items.map((i) => i.id) } }),
    onError: () => void qc.invalidateQueries({ queryKey: key }),
  });
  const apply = (next: Item[]) => {
    setOrder(next);
    reorder.mutate(next);
  };
  const sortable = useSortable(order, apply);
  const manualOrder = kind !== 'EVENT' && perms.update;

  return (
    <div className="grid gap-6">
      {perms.create && !editing ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditing('new')}>Yeni {d.label.toLocaleLowerCase('tr')}</Button>
        </div>
      ) : null}
      {editing ? (
        <ItemForm
          kind={kind}
          item={editing === 'new' ? undefined : editing}
          perms={perms}
          onDone={() => {
            setEditing(null);
            void qc.invalidateQueries({ queryKey: key });
          }}
        />
      ) : null}
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
        {reorder.error ? <Alert tone="danger">{errorMessage(reorder.error)}</Alert> : null}
        {list.data && !list.data.length ? <EmptyState title={`Henüz ${d.label.toLocaleLowerCase('tr')} yok`} /> : null}
        {order.length ? (
          <>
            {manualOrder ? <CardBody className="text-xs text-muted">Sitede bu sırayla gösterilir. Tutamaçtan sürükleyin ya da oklarla taşıyın.</CardBody> : null}
            <ul className="divide-y divide-line border-t border-line">
              {order.map((item, i) => (
                <li key={item.id} data-sortable-item {...(manualOrder ? sortable.itemProps(i) : {})} className={`flex items-center gap-3 bg-surface px-3 py-3 ${manualOrder ? sortable.itemProps(i).className : ''}`}>
                  {manualOrder ? (
                    <div className="flex items-center">
                      <DragHandle {...sortable.handleProps(i)} />
                      <div className="flex flex-col">
                        <button type="button" aria-label={`${item.title} yukarı taşı`} disabled={i === 0} onClick={() => apply(swap(order, i, i - 1))} className="text-muted hover:text-ink disabled:opacity-30">
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button type="button" aria-label={`${item.title} aşağı taşı`} disabled={i === order.length - 1} onClick={() => apply(swap(order, i, i + 1))} className="text-muted hover:text-ink disabled:opacity-30">
                          <ArrowDown className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(item)}>
                    <span className="block truncate font-medium">{item.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {[item.startsAt ? dtf.format(new Date(item.startsAt)) : null, item.group, item.slug && d.publicPath ? `${d.publicPath}/${item.slug}` : null, item.summary].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  {item.status === 'PUBLISHED' ? <Badge tone="success">Yayında</Badge> : <Badge>Taslak</Badge>}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Card>
    </div>
  );
}

function swap<T>(arr: T[], a: number, b: number): T[] {
  const next = [...arr];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}

function ItemForm({ kind, item, perms, onDone }: { kind: CollectionKind; item?: Item; perms: { update: boolean; publish: boolean; delete: boolean; create: boolean }; onDone: () => void }) {
  const d = COLLECTION_DESCRIPTORS[kind];
  const [v, setV] = useState({
    title: item?.title ?? '',
    slug: item?.slug ?? '',
    summary: item?.summary ?? '',
    group: item?.group ?? '',
    coverMediaId: item?.coverMediaId ?? null,
    status: item?.status ?? 'DRAFT',
    data: item?.data ?? structuredClone(d.defaults),
  });
  const [media, setMedia] = useState<Record<string, MediaDto>>(item?.media ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [slugTouched, setSlugTouched] = useState(Boolean(item?.slug));
  const canEdit = item ? perms.update : perms.create;
  const save = useMutation({
    mutationFn: () =>
      api(item ? `/cms/collection-items/${item.id}` : `/cms/collections/${kind.toLowerCase()}`, {
        method: item ? 'PUT' : 'POST',
        body: { kind, ...v, slug: v.slug || null, summary: v.summary || null, group: v.group || null },
      }),
    onSuccess: onDone,
    onError: (err) => setErrors(err instanceof ApiError ? err.fieldErrors : {}),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{item ? `${d.label} düzenle` : `Yeni ${d.label.toLocaleLowerCase('tr')}`}</CardTitle>
      </CardHeader>
      <CardBody>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            setErrors({});
            save.mutate();
          }}
        >
          {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
          <fieldset disabled={!canEdit} className="grid gap-5">
            <div className={`grid gap-5 ${d.hasPage ? 'md:grid-cols-2' : ''}`}>
              <Field id="ci-title" label={d.titleLabel} error={errors.title}>
                <Input
                  value={v.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setV((x) => ({ ...x, title, ...(d.hasPage && !slugTouched ? { slug: slugify(title) } : {}) }));
                  }}
                />
              </Field>
              {d.hasPage ? (
                <Field id="ci-slug" label="Kısa ad (URL)" error={errors.slug} hint={`${d.publicPath}/…`}>
                  <Input
                    value={v.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setV((x) => ({ ...x, slug: e.target.value }));
                    }}
                  />
                </Field>
              ) : null}
            </div>
            {d.summaryLabel ? (
              <Field id="ci-summary" label={d.summaryLabel} error={errors.summary}>
                <Textarea rows={2} value={v.summary} onChange={(e) => setV((x) => ({ ...x, summary: e.target.value }))} />
              </Field>
            ) : null}
            <div className="grid gap-5 md:grid-cols-2">
              {d.hasGroup === false ? null : (
                <Field id="ci-group" label="Grup (isteğe bağlı)" error={errors.group} hint="Bloklarda yalnızca bir grubu göstermek için (ör. SSS konusu).">
                  <Input value={v.group} onChange={(e) => setV((x) => ({ ...x, group: e.target.value }))} />
                </Field>
              )}
              <Field id="ci-status" label="Durum">
                <Select value={v.status} disabled={!perms.publish} onChange={(e) => setV((x) => ({ ...x, status: e.target.value as 'DRAFT' }))}>
                  <option value="DRAFT">Taslak</option>
                  <option value="PUBLISHED">Yayında</option>
                </Select>
              </Field>
            </div>
            {d.hasCover ? (
              <div className="grid gap-1.5">
                <span className="text-sm font-medium">{kind === 'TESTIMONIAL' ? 'Fotoğraf' : 'Kapak görseli'}</span>
                <MediaPicker
                  id="ci-cover"
                  value={v.coverMediaId}
                  media={media}
                  onChange={(id, dto) => {
                    if (dto) setMedia((m) => ({ ...m, [dto.id]: dto }));
                    setV((x) => ({ ...x, coverMediaId: id }));
                  }}
                />
              </div>
            ) : null}
            {d.fields.map((f) => (
              <FieldInput
                key={f.name}
                field={f}
                idBase={`ci-${f.name}`}
                path={`data.${f.name}`}
                value={v.data[f.name]}
                onChange={(val) => setV((x) => ({ ...x, data: { ...x.data, [f.name]: val } }))}
                errors={errors}
                media={media}
                onMedia={(m) => setMedia((all) => ({ ...all, [m.id]: m }))}
              />
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            {canEdit ? (
              <Button type="submit" loading={save.isPending}>
                Kaydet
              </Button>
            ) : null}
            <Button type="button" variant="ghost" onClick={onDone}>
              Kapat
            </Button>
            {item?.status === 'PUBLISHED' && item.slug && d.publicPath ? (
              <Link href={`${d.publicPath}/${item.slug}`} target="_blank" className="text-sm">
                Sitede görüntüle
              </Link>
            ) : null}
            {item && perms.delete ? (
              <span className="ml-auto">
                <DeleteButton
                  label="Sil"
                  title={`"${item.title}" silinsin mi?`}
                  description="Kayıt siteden kaldırılır."
                  onConfirm={async () => {
                    await api(`/cms/collection-items/${item.id}`, { method: 'DELETE' });
                    onDone();
                  }}
                />
              </span>
            ) : null}
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
