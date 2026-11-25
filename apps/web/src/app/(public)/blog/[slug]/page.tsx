import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PostArticle } from '@/components/content/post-article';
import { getPost, getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 300; // must be a literal (segment config); keep in sync with REVALIDATE_SECONDS
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!/^[a-z0-9-]+$/.test(slug)) return {};
  const [post, site] = await Promise.all([getPost(slug), getSite()]);
  if (!post) return {};
  return buildMetadata({
    site,
    title: post.title,
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription || post.excerpt,
    path: post.path,
    ogImage: post.coverMediaId ? post.media[post.coverMediaId] : null,
    noindex: post.noindex,
    type: 'article',
    publishedTime: post.publishedAt,
    generatedImage: `/og/blog/${slug}`,
  });
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  if (!/^[a-z0-9-]+$/.test(slug)) notFound();
  const [post, site] = await Promise.all([getPost(slug), getSite()]);
  if (!post) notFound();
  return <PostArticle post={post} site={site} />;
}
