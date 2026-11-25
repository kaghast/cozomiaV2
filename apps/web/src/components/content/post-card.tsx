import Link from 'next/link';
import { CmsImage } from '@/components/content/cms-image';
import { type PostSummary } from '@/lib/cms';

const dateFmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });

export function formatDate(iso: string | Date) {
  return dateFmt.format(new Date(iso));
}

export function PostCard({ post }: { post: PostSummary }) {
  return (
    <article className="group flex flex-col">
      <Link href={post.path} className="block overflow-hidden rounded-md bg-sunken">
        {post.cover ? (
          <CmsImage media={post.cover} sizes="(min-width: 768px) 33vw, 100vw" className="aspect-[16/10] object-cover transition-transform duration-500 ease-cz group-hover:scale-[1.02]" />
        ) : (
          <div aria-hidden="true" className="aspect-[16/10]" />
        )}
      </Link>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 text-xs uppercase tracking-[0.14em] text-muted">
        {post.categories[0] ? (
          <Link href={`/blog/kategori/${post.categories[0].slug}`} className="hover:text-ink">
            {post.categories[0].name}
          </Link>
        ) : null}
        <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
      </div>
      <h3 className="mt-3 text-xl font-semibold leading-snug tracking-tight">
        <Link href={post.path} className="underline-offset-4 hover:underline">
          {post.title}
        </Link>
      </h3>
      {post.excerpt ? <p className="mt-3 line-clamp-3 leading-relaxed text-muted">{post.excerpt}</p> : null}
      <p className="mt-4 text-sm text-subtle">{post.readingMinutes} dk okuma</p>
    </article>
  );
}
