import { type ApiSuccess } from '@cozomia/shared';
import { type Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PostArticle } from '@/components/content/post-article';
import { PreviewBar } from '@/components/content/preview-bar';
import { getMe, serverApi } from '@/lib/api/server';
import { getSite, type PublicPost } from '@/lib/cms';

export const metadata: Metadata = { title: 'Önizleme', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function PostPreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const me = await getMe();
  if (!me) redirect(`/giris?next=/onizleme/yazi/${id}`);
  const [res, site] = await Promise.all([serverApi<ApiSuccess<PublicPost>>(`/cms/posts/${id}/preview`).catch(() => null), getSite()]);
  if (!res) notFound();
  return (
    <>
      <PreviewBar editHref={`/yonetim/blog/${id}`} />
      <PostArticle post={res.data} site={site} />
    </>
  );
}
