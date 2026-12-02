'use client';

import { slugify } from '@cozomia/validation';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Field,
  Input,
  Select,
  Spinner,
} from '@cozomia/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { type MediaDto } from '@/lib/cms-types';
import { BlockEditor, BlockOutline, type EditorBlock } from './block-editor';
import { ExportPageButton, PAGE_NOTICE_KEY } from './page-transfer';
import { type ContentStatus, PublishPanel, type RevisionDto } from './publish-panel';
import { SeoFields, type SeoValue } from './seo-fields';
import { useDirtyGuard } from './use-dirty-guard';

interface PageDetail {
  id: string;
  title: string;
  slug: string;
  template: 'DEFAULT' | 'LANDING' | 'LEGAL';
  isHome: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageId: string | null;
  noindex: boolean;
  status: ContentStatus;
  hasUnpublishedChanges: boolean;
  publishedSlug: string | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  blocks: { id: string; type: string; data: Record<string, unknown>; isVisible: boolean }[];
  media: Record<string, MediaDto>;
  revisions: RevisionDto[];
}

interface Draft {
  title: string;
  slug: string;
  template: PageDetail['template'];
  seo: SeoValue;
  blocks: EditorBlock[];
}

function toDraft(p: PageDetail): Draft {
  return {
    title: p.title,
    slug: p.slug,
    template: p.template,
    seo: {
      seoTitle: p.seoTitle ?? '',
      seoDescription: p.seoDescription ?? '',
      noindex: p.noindex,
      ogImageId: p.ogImageId,
    },
    blocks: p.blocks.map((b) => ({
      key: b.id,
      id: b.id,
      type: b.type,
      isVisible: b.isVisible,
      data: b.data,
    })),
  };
}

function payload(d: Draft) {
  return {
    title: d.title,
    slug: d.slug,
    template: d.template,
    seoTitle: d.seo.seoTitle || null,
    seoDescription: d.seo.seoDescription || null,
    ogImageId: d.seo.ogImageId || null,
    noindex: d.seo.noindex,
    blocks: d.blocks.map((b) => ({ type: b.type, isVisible: b.isVisible, data: b.data })),
  };
}

export function PageEditor({
  pageId,
  perms,
}: {
  pageId: string | null;
  perms: { create: boolean; update: boolean; publish: boolean; delete: boolean };
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const isNew = pageId === null;
  const query = useQuery({
    queryKey: ['admin', 'pages', pageId],
    queryFn: () => api<{ data: PageDetail }>(`/cms/pages/${pageId}`).then((r) => r.data),
    enabled: !isNew,
  });

  const [draft, setDraft] = useState<Draft | null>(
    isNew
      ? {
          title: '',
          slug: '',
          template: 'DEFAULT',
          seo: { seoTitle: '', seoDescription: '', noindex: false, ogImageId: null },
          blocks: [],
        }
      : null,
  );
  const [saved, setSaved] = useState<string>('');
  const [media, setMedia] = useState<Record<string, MediaDto>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  /** The one expanded section, shared by the block list and the outline. */
  const [openBlock, setOpenBlock] = useState<string | null>(null);

  const load = (p: PageDetail) => {
    const d = toDraft(p);
    setDraft(d);
    setSaved(JSON.stringify(payload(d)));
    setMedia((m) => ({ ...m, ...p.media }));
  };
  useEffect(() => {
    if (query.data) load(query.data);
  }, [query.data]);
  useEffect(() => {
    const text = sessionStorage.getItem(PAGE_NOTICE_KEY);
    if (!text) return;
    sessionStorage.removeItem(PAGE_NOTICE_KEY);
    setNotice({ tone: 'success', text });
  }, []);

  const dirty = useMemo(
    () => (draft ? JSON.stringify(payload(draft)) !== saved : false),
    [draft, saved],
  );
  useDirtyGuard(dirty);

  const run = async (fn: () => Promise<void>, success?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      if (success) setNotice({ tone: 'success', text: success });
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
        const res = await api<{ data: PageDetail }>('/cms/pages', {
          method: 'POST',
          body: payload(draft!),
        });
        setSaved(JSON.stringify(payload(draft!)));
        void qc.invalidateQueries({ queryKey: ['admin', 'pages'] });
        router.replace(`/yonetim/sayfalar/${res.data.id}`);
        return;
      }
      const res = await api<{ data: PageDetail }>(`/cms/pages/${pageId}`, {
        method: 'PUT',
        body: payload(draft!),
      });
      qc.setQueryData(['admin', 'pages', pageId], res.data);
      load(res.data);
    }, 'Taslak kaydedildi.');

  const action = (path: string, body: unknown, success: string) =>
    run(async () => {
      const res = await api<{ data: PageDetail }>(`/cms/pages/${pageId}/${path}`, {
        method: 'POST',
        body,
      });
      qc.setQueryData(['admin', 'pages', pageId], res.data);
      load(res.data);
      void qc.invalidateQueries({ queryKey: ['admin', 'pages'], exact: false });
    }, success);

  if (!isNew && query.isPending) return <Spinner className="size-6" />;
  if (!isNew && query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  if (!draft) return null;
  const page = query.data;
  const readOnly = isNew ? !perms.create : !perms.update;
  const homeAction = !page ? null : perms.publish && !page.isHome && page.status === 'PUBLISHED' ? (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm" className="justify-self-start">
          Ana sayfa yap
        </Button>
      }
      title="Ana sayfa değiştirilsin mi?"
      description="Bu sayfa sitenin / adresinde gösterilir; mevcut ana sayfa kendi adresine döner."
      confirmLabel="Ana sayfa yap"
      tone="primary"
      onConfirm={() => action('home', {}, 'Ana sayfa güncellendi.')}
    />
  ) : page.isHome ? (
    <p className="text-xs text-muted">Bu sayfa sitenin ana sayfası.</p>
  ) : null;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <div className="grid content-start gap-6">
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        {Object.keys(errors).length && notice?.tone === 'danger' ? (
          <Alert tone="danger" title="Düzeltilmesi gereken alanlar">
            <ul className="list-disc pl-5">
              {Object.entries(errors)
                .slice(0, 8)
                .map(([k, v]) => (
                  <li key={k}>{v}</li>
                ))}
            </ul>
          </Alert>
        ) : null}
        <Card>
          <CardBody className="grid gap-4">
            <Field id="title" label="Sayfa başlığı" error={errors.title}>
              <Input
                value={draft.title}
                disabled={readOnly}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    title: e.target.value,
                    slug: slugTouched ? draft.slug : slugify(e.target.value),
                  })
                }
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
              <Field
                id="slug"
                label="Adres (kısa ad)"
                hint={
                  page?.isHome
                    ? 'Ana sayfa her zaman / adresinde yayınlanır.'
                    : `/${draft.slug || '…'}`
                }
                error={errors.slug}
              >
                <Input
                  value={draft.slug}
                  disabled={readOnly}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setDraft({ ...draft, slug: e.target.value.toLowerCase() });
                  }}
                />
              </Field>
              <Field id="template" label="Şablon">
                <Select
                  value={draft.template}
                  disabled={readOnly}
                  onChange={(e) =>
                    setDraft({ ...draft, template: e.target.value as Draft['template'] })
                  }
                >
                  <option value="DEFAULT">Standart</option>
                  <option value="LANDING">Açılış sayfası</option>
                  <option value="LEGAL">Hukuki metin (dar okuma düzeni)</option>
                </Select>
              </Field>
            </div>
            {page?.publishedSlug && page.publishedSlug !== draft.slug && !page.isHome ? (
              <Alert tone="info">
                Yayınladığınızda eski adres /{page.publishedSlug} otomatik olarak yeni adrese
                yönlendirilir.
              </Alert>
            ) : null}
          </CardBody>
        </Card>

        <div>
          <h2 className="mb-3 text-lg font-semibold">Sayfa bölümleri</h2>
          <fieldset disabled={readOnly}>
            <BlockEditor
              blocks={draft.blocks}
              onChange={(blocks) => setDraft({ ...draft, blocks })}
              errors={errors}
              media={media}
              onMedia={(m) => setMedia((x) => ({ ...x, [m.id]: m }))}
              openKey={openBlock}
              onOpen={setOpenBlock}
            />
          </fieldset>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Arama motorları ve paylaşım</CardTitle>
          </CardHeader>
          <CardBody>
            <fieldset disabled={readOnly}>
              <SeoFields
                value={draft.seo}
                onChange={(seo) => setDraft({ ...draft, seo })}
                errors={errors}
                media={media}
                onMedia={(m) => setMedia((x) => ({ ...x, [m.id]: m }))}
                fallbackTitle={draft.title}
              />
            </fieldset>
          </CardBody>
        </Card>

        <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/95 px-6 py-3 backdrop-blur">
          <span className="text-sm text-muted" aria-live="polite">
            {dirty ? 'Kaydedilmemiş değişiklikler var' : 'Tüm değişiklikler kaydedildi'}
          </span>
          <div className="flex gap-2">
            {!isNew &&
            perms.delete &&
            page &&
            !page.isHome &&
            page.status !== 'PUBLISHED' &&
            page.status !== 'SCHEDULED' ? (
              <ConfirmDialog
                trigger={<Button variant="ghost">Sil</Button>}
                title="Sayfa silinsin mi?"
                description="Sayfa listeden kaldırılır ve menülerdeki bağlantıları silinir. Sürüm geçmişi denetim için saklanır."
                confirmLabel="Sil"
                onConfirm={async () => {
                  await api(`/cms/pages/${pageId}`, { method: 'DELETE' });
                  setSaved(JSON.stringify(payload(draft)));
                  void qc.invalidateQueries({ queryKey: ['admin', 'pages'] });
                  router.push('/yonetim/sayfalar');
                }}
              />
            ) : null}
            <Button onClick={save} loading={busy} disabled={readOnly || (!dirty && !isNew)}>
              {isNew ? 'Oluştur' : 'Taslağı kaydet'}
            </Button>
          </div>
        </div>
      </div>

      <aside className="grid content-start gap-6">
        {page ? (
          <PublishPanel
            status={page.status}
            hasUnpublishedChanges={page.hasUnpublishedChanges}
            dirty={dirty}
            publishedAt={page.publishedAt}
            scheduledAt={page.scheduledAt}
            livePath={page.isHome ? '/' : page.publishedSlug ? `/${page.publishedSlug}` : null}
            previewHref={`/onizleme/sayfa/${page.id}`}
            revisions={page.revisions}
            canPublish={perms.publish}
            canEdit={perms.update}
            busy={busy}
            onPublish={(opts) =>
              action('publish', opts, opts.publishAt ? 'Yayın zamanlandı.' : 'Sayfa yayınlandı.')
            }
            onUnschedule={() => action('unschedule', {}, 'Zamanlama iptal edildi.')}
            onUnpublish={() => action('unpublish', {}, 'Sayfa yayından kaldırıldı.')}
            onRestore={(id) =>
              action(
                `revisions/${id}/restore`,
                {},
                'Sürüm çalışma kopyasına alındı. Kontrol edip yayınlayın.',
              )
            }
            extra={
              <div className="grid gap-4">
                <ExportPageButton pageId={page.id} slug={page.slug} dirty={dirty} />
                {homeAction}
              </div>
            }
          />
        ) : null}
        {/* Section outline: jump to a section, drag to reorder (sticky while the page scrolls). */}
        <BlockOutline blocks={draft.blocks} errors={errors} openKey={openBlock} onOpen={setOpenBlock} onChange={readOnly ? () => undefined : (blocks) => setDraft({ ...draft, blocks })} />
      </aside>
    </div>
  );
}
