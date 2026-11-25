import Link from 'next/link';
import { JsonLd } from '@/components/blocks/blocks';
import { CmsImage } from '@/components/content/cms-image';
import { formatDate } from '@/components/content/post-card';
import { RichText } from '@/components/content/rich-text';
import { type PublicPost, type SiteData } from '@/lib/cms';
import { SITE_URL } from '@/lib/env';

type ArticlePost = Pick<PublicPost, 'title' | 'excerpt' | 'body' | 'coverMediaId' | 'media' | 'author' | 'categories' | 'tags' | 'readingMinutes' | 'path'> & {
  publishedAt: string | null;
  updatedAt?: string;
};

export function PostArticle({ post, site }: { post: ArticlePost; site: SiteData }) {
  const cover = post.coverMediaId ? post.media[post.coverMediaId] : null;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    mainEntityOfPage: new URL(post.path, SITE_URL).toString(),
    publisher: { '@type': 'Organization', name: site.settings.siteName },
    ...(post.author ? { author: { '@type': 'Person', name: post.author.name } } : {}),
    ...(cover ? { image: (cover.variants.lg ?? cover).url } : {}),
  };
  return (
    <article>
      <header className="mx-auto max-w-3xl px-6 pt-16">
        <nav aria-label="Konum" className="text-sm text-muted">
          <Link href="/blog" className="hover:text-ink">
            Blog
          </Link>
          {post.categories[0] ? (
            <>
              {' / '}
              <Link href={`/blog/kategori/${post.categories[0].slug}`} className="hover:text-ink">
                {post.categories[0].name}
              </Link>
            </>
          ) : null}
        </nav>
        <h1 className="font-display mt-6 text-4xl leading-tight font-medium text-balance md:text-6xl">{post.title}</h1>
        {post.excerpt ? <p className="mt-6 text-xl leading-relaxed text-muted">{post.excerpt}</p> : null}
        <p className="mt-6 flex flex-wrap gap-x-3 text-sm text-muted">
          {post.author ? <span>{post.author.name}</span> : null}
          {post.publishedAt ? <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time> : null}
          <span>{post.readingMinutes} dk okuma</span>
        </p>
      </header>
      {cover ? (
        <div className="mx-auto mt-12 max-w-5xl px-6">
          <CmsImage media={cover} priority sizes="(min-width: 1024px) 1024px, 100vw" className="rounded-lg" />
        </div>
      ) : null}
      <div className="mx-auto max-w-3xl px-6 py-12">
        <RichText doc={post.body} />
        {post.tags.length ? (
          <ul className="mt-12 flex flex-wrap gap-2 border-t border-line pt-6 text-sm" aria-label="Etiketler">
            {post.tags.map((t) => (
              <li key={t.slug} className="rounded-full border border-line px-3 py-1 text-muted">
                #{t.name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <JsonLd data={jsonLd} />
    </article>
  );
}
