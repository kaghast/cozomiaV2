import { type ApiSuccess } from '@cozomia/shared';
import { type Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { CmsPage } from '@/components/content/cms-page';
import { PreviewBar } from '@/components/content/preview-bar';
import { getMe, serverApi } from '@/lib/api/server';
import { getSite, type PublicPage } from '@/lib/cms';

export const metadata: Metadata = { title: 'Önizleme', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Draft preview for editors (permission enforced by the API: content.read). */
export default async function PagePreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const me = await getMe();
  if (!me) redirect(`/giris?next=/onizleme/sayfa/${id}`);
  const [res, site] = await Promise.all([serverApi<ApiSuccess<PublicPage>>(`/cms/pages/${id}/preview`).catch(() => null), getSite()]);
  if (!res) notFound();
  return (
    <>
      <PreviewBar editHref={`/yonetim/sayfalar/${id}`} />
      <CmsPage page={{ ...res.data, blocks: res.data.blocks.filter((b) => b.isVisible !== false) }} site={site} preview />
    </>
  );
}
