import { type Metadata } from 'next';
import { BlogIndex, parsePage } from '@/components/content/blog-index';
import { getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return buildMetadata({ site, title: 'Blog', seoDescription: `${site.settings.siteName} blogu: veri, tasarım ve görselleştirme üzerine yazılar.`, path: '/blog' });
}

export default async function BlogPage({ searchParams }: { searchParams: Promise<{ sayfa?: string }> }) {
  const { sayfa } = await searchParams;
  return <BlogIndex title="Blog" lead="Veri, tasarım ve görselleştirme üzerine yazılar." page={parsePage(sayfa)} />;
}
