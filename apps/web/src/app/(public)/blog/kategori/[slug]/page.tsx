import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BlogIndex, parsePage } from '@/components/content/blog-index';
import { getSite, getTaxonomies } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ sayfa?: string }> };

async function category(slug: string) {
  return (await getTaxonomies()).find((t) => t.kind === 'CATEGORY' && t.slug === slug) ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [cat, site] = await Promise.all([category(slug), getSite()]);
  if (!cat) return {};
  return buildMetadata({ site, title: `${cat.name} · Blog`, seoDescription: cat.description, path: `/blog/kategori/${slug}` });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, { sayfa }] = await Promise.all([params, searchParams]);
  const cat = await category(slug);
  if (!cat) notFound();
  return <BlogIndex title={cat.name} lead={cat.description ?? undefined} page={parsePage(sayfa)} category={slug} />;
}
