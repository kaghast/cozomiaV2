'use client';

import { slugify } from '@cozomia/validation';
import { Alert, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, ConfirmDialog, Field, Input, Label, Spinner, Textarea } from '@cozomia/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { MediaPicker } from './media-picker';
import { type ContentStatus, PublishPanel, type RevisionDto } from './publish-panel';
import { RichTextEditor } from './rich-text-editor';
import { SeoFields, type SeoValue } from './seo-fields';
import { useDirtyGuard } from './use-dirty-guard';

interface PostDetail {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  body: unknown;
  coverMediaId: string | null;
  isFeatured: boolean;
  categoryIds: string[];
  tagIds: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  status: ContentStatus;
  hasUnpublishedChanges: boolean;
  publishedSlug: string | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  media: Record<string, MediaDto>;
  revisions: RevisionDto[];
}

interface Taxonomy {
  id: string;
  kind: 'CATEGORY' | 'TAG';
  name: string;
}

interface Draft {
  title: string;
  slug: string;
  excerpt: string;
  body: unknown;
  coverMediaId: string | null;
  isFeatured: boolean;
  categoryIds: string[];
  tagIds: string[];
  seo: SeoValue;
}

const EMPTY: Draft = { title: '', slug: '', excerpt: '', body: { type: 'doc', content: [] }, coverMediaId: null, isFeatured: false, categoryIds: [], tagIds: [], seo: { seoTitle: '', seoDescription: '', noindex: false } };

const toDraft = (p: PostDetail): Draft => ({
  title: p.title,
  slug: p.slug,
  excerpt: p.excerpt ?? '',
  body: p.body,
  coverMediaId: p.coverMediaId,
  isFeatured: p.isFeatured,
  categoryIds: p.categoryIds,
  tagIds: p.tagIds,
  seo: { seoTitle: p.seoTitle ?? '', seoDescription: p.seoDescription ?? '', noindex: p.noindex },
});

const payload = (d: Draft) => ({
  title: d.title,
  slug: d.slug,
  excerpt: d.excerpt || null,
  body: d.body,
  coverMediaId: d.coverMediaId,
  isFeatured: d.isFeatured,
  categoryIds: d.categoryIds,
  tagIds: d.tagIds,
  seoTitle: d.seo.seoTitle || null,
  seoDescription: d.seo.seoDescription || null,
  noindex: d.seo.noindex,
});

export function PostEditor({ postId, perms }: { postId: string | null; perms: { create: boolean; update: boolean; publish: boolean; delete: boolean } }) {
  const router = useRouter();
  const qc = useQueryClient();
  const isNew = postId === null;
  const query = useQuery({ queryKey: ['admin', 'posts', postId], queryFn: () => api<{ data: PostDetail }>(`/cms/posts/${postId}`).then((r) => r.data), enabled: !isNew });
  const taxonomies = useQuery({ queryKey: ['admin', 'taxonomies'], queryFn: () => api<{ data: Taxonomy[] }>('/cms/taxonomies').then((r) => r.data) });

  const [draft, setDraft] = useState<Draft | null>(isNew ? EMPTY : null);
  const [saved, setSaved] = useState('');
  const [media, setMedia] = useState<Record<string, MediaDto>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [slugTouched, setSlugTouched] = useState(!isNew);

  const load = (p: PostDetail) => {
    const d = toDraft(p);
    setDraft(d);
    setSaved(JSON.stringify(payload(d)));
    setMedia((m) => ({ ...m, ...p.media }));
  };
  useEffect(() => {
    if (query.data) load(query.data);
  }, [query.data]);
  const dirty = useMemo(() => (draft ? JSON.stringify(payload(draft)) !== saved : false), [draft, saved]);
  useDirtyGuard(dirty);

  const run = async (fn: () => Promise<void>, success: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ tone: 'success', text: success });
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      setErrors({});
      if (isNew) {
        const res = await api<{ data: PostDetail }>('/cms/posts', { method: 'POST', body: payload(draft!) });
        setSaved(JSON.stringify(payload(draft!)));
        void qc.invalidateQueries({ queryKey: ['admin', 'posts'] });
        router.replace(`/yonetim/blog/${res.data.id}`);
        return;
      }
      const res = await api<{ data: PostDetail }>(`/cms/posts/${postId}`, { method: 'PUT', body: payload(draft!) });
      qc.setQueryData(['admin', 'posts', postId], res.data);
      load(res.data);
    }, 'Taslak kaydedildi.');

  const action = (path: string, body: unknown, success: string) =>
    run(async () => {
      const res = await api<{ data: PostDetail }>(`/cms/posts/${postId}/${path}`, { method: 'POST', body });
      qc.setQueryData(['admin', 'posts', postId], res.data);
      load(res.data);
      void qc.invalidateQueries({ queryKey: ['admin', 'posts'], exact: false });
    }, success);

  if (!isNew && query.isPending) return <Spinner className="size-6" />;
  if (!isNew && query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  if (!draft) return null;
  const post = query.data;
  const readOnly = isNew ? !perms.create : !perms.update;
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const cats = taxonomies.data?.filter((t) => t.kind === 'CATEGORY') ?? [];
  const tags = taxonomies.data?.filter((t) => t.kind === 'TAG') ?? [];

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <div className="grid content-start gap-6">
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        <fieldset disabled={readOnly} className="grid gap-6">
          <Card>
            <CardBody className="grid gap-4">
              <Field id="title" label="Başlık" error={errors.title}>
                <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value, slug: slugTouched ? draft.slug : slugify(e.target.value) })} />
              </Field>
              <Field id="slug" label="Adres (kısa ad)" hint={`/blog/${draft.slug || '…'}`} error={errors.slug}>
                <Input
                  value={draft.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setDraft({ ...draft, slug: e.target.value.toLowerCase() });
                  }}
                />
              </Field>
              <Field id="excerpt" label="Özet" hint="Listelerde ve paylaşımlarda görünür. Boş bırakılırsa metnin başından oluşturulur." error={errors.excerpt}>
                <Textarea rows={2} maxLength={500} value={draft.excerpt} onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })} />
              </Field>
              <div className="grid gap-1.5">
                <Label htmlFor="body">Metin</Label>
                <RichTextEditor id="body" value={draft.body} onChange={(body) => setDraft({ ...draft, body })} invalid={Boolean(errors.body)} />
                {errors.body ? <p className="text-xs text-danger">{errors.body}</p> : null}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kapak ve sınıflandırma</CardTitle>
            </CardHeader>
            <CardBody className="grid gap-5">
              <div className="grid gap-1.5">
                <Label htmlFor="cover">Kapak görseli</Label>
                <MediaPicker
                  id="cover"
                  value={draft.coverMediaId}
                  media={media}
                  onChange={(id, dto) => {
                    if (dto) setMedia((m) => ({ ...m, [dto.id]: dto }));
                    setDraft({ ...draft, coverMediaId: id });
                  }}
                />
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Kategoriler</legend>
                {cats.length ? (
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {cats.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={draft.categoryIds.includes(c.id)} onChange={() => setDraft({ ...draft, categoryIds: toggle(draft.categoryIds, c.id) })} />
                        {c.name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted">
                    Henüz kategori yok.{' '}
                    <Link href="/yonetim/blog/kategoriler" className="underline">
                      Kategori ekleyin
                    </Link>
                  </p>
                )}
              </fieldset>
              {tags.length ? (
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Etiketler</legend>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {tags.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={draft.tagIds.includes(c.id)} onChange={() => setDraft({ ...draft, tagIds: toggle(draft.tagIds, c.id) })} />
                        {c.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={draft.isFeatured} onChange={(e) => setDraft({ ...draft, isFeatured: e.target.checked })} />
                Öne çıkan yazı
              </label>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Arama motorları</CardTitle>
            </CardHeader>
            <CardBody>
              <SeoFields value={draft.seo} onChange={(seo) => setDraft({ ...draft, seo })} errors={errors} media={media} onMedia={() => undefined} withOgImage={false} fallbackTitle={draft.title} />
            </CardBody>
          </Card>
        </fieldset>

        <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/95 px-6 py-3 backdrop-blur">
          <span className="text-sm text-muted" aria-live="polite">
            {dirty ? 'Kaydedilmemiş değişiklikler var' : 'Tüm değişiklikler kaydedildi'}
          </span>
          <div className="flex gap-2">
            {!isNew && perms.delete && post && post.status !== 'PUBLISHED' && post.status !== 'SCHEDULED' ? (
              <ConfirmDialog
                trigger={<Button variant="ghost">Sil</Button>}
                title="Yazı silinsin mi?"
                description="Yazı listeden kaldırılır. Sürüm geçmişi denetim için saklanır."
                confirmLabel="Sil"
                onConfirm={async () => {
                  await api(`/cms/posts/${postId}`, { method: 'DELETE' });
                  setSaved(JSON.stringify(payload(draft)));
                  void qc.invalidateQueries({ queryKey: ['admin', 'posts'] });
                  router.push('/yonetim/blog');
                }}
              />
            ) : null}
            <Button onClick={save} loading={busy} disabled={readOnly || (!dirty && !isNew)}>
              {isNew ? 'Oluştur' : 'Taslağı kaydet'}
            </Button>
          </div>
        </div>
      </div>
      {post ? (
        <aside>
          <PublishPanel
            status={post.status}
            hasUnpublishedChanges={post.hasUnpublishedChanges}
            dirty={dirty}
            publishedAt={post.publishedAt}
            scheduledAt={post.scheduledAt}
            livePath={post.publishedSlug ? `/blog/${post.publishedSlug}` : null}
            previewHref={`/onizleme/yazi/${post.id}`}
            revisions={post.revisions}
            canPublish={perms.publish}
            canEdit={perms.update}
            busy={busy}
            onPublish={(opts) => action('publish', opts, opts.publishAt ? 'Yayın zamanlandı.' : 'Yazı yayınlandı.')}
            onUnschedule={() => action('unschedule', {}, 'Zamanlama iptal edildi.')}
            onUnpublish={() => action('unpublish', {}, 'Yazı yayından kaldırıldı.')}
            onRestore={(id) => action(`revisions/${id}/restore`, {}, 'Sürüm çalışma kopyasına alındı.')}
          />
        </aside>
      ) : null}
    </div>
  );
}
