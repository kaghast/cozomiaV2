import { cn } from '@cozomia/ui';
import Link from 'next/link';
import { PostCard } from '@/components/content/post-card';
import { getPosts, getTaxonomies } from '@/lib/cms';

/** Shared listing for /blog and /blog/kategori/[slug]. */
export async function BlogIndex({ title, lead, page, category }: { title: string; lead?: string; page: number; category?: string }) {
  const [posts, taxonomies] = await Promise.all([getPosts({ page, pageSize: 9, category }), getTaxonomies()]);
  const categories = taxonomies.filter((t) => t.kind === 'CATEGORY');
  const base = category ? `/blog/kategori/${category}` : '/blog';

  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          <h1 className="font-display text-5xl font-medium md:text-6xl">{title}</h1>
          {lead ? <p className="mt-5 max-w-2xl text-lg text-muted">{lead}</p> : null}
          {categories.length ? (
            <nav aria-label="Kategoriler" className="mt-8">
              <ul className="flex flex-wrap gap-2 text-sm">
                <li>
                  <Link href="/blog" aria-current={!category ? 'page' : undefined} className={cn('inline-block rounded-full border px-3 py-1', !category ? 'border-ink bg-ink text-paper' : 'border-line hover:border-ink')}>
                    Tümü
                  </Link>
                </li>
                {categories.map((c) => (
                  <li key={c.slug}>
                    <Link
                      href={`/blog/kategori/${c.slug}`}
                      aria-current={category === c.slug ? 'page' : undefined}
                      className={cn('inline-block rounded-full border px-3 py-1', category === c.slug ? 'border-ink bg-ink text-paper' : 'border-line hover:border-ink')}
                    >
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-14">
        {posts.data.length ? (
          <div className="grid gap-x-8 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
            {posts.data.map((p) => (
              <PostCard key={p.slug} post={p} />
            ))}
          </div>
        ) : (
          <p className="text-muted">Henüz yayınlanmış yazı yok.</p>
        )}
        {posts.meta.totalPages > 1 ? (
          <nav aria-label="Sayfalama" className="mt-14 flex items-center justify-between border-t border-line pt-6 text-sm">
            {page > 1 ? (
              <Link href={page === 2 ? base : `${base}?sayfa=${page - 1}`} className="underline underline-offset-4">
                ← Daha yeni yazılar
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted">
              Sayfa {page} / {posts.meta.totalPages}
            </span>
            {page < posts.meta.totalPages ? (
              <Link href={`${base}?sayfa=${page + 1}`} className="underline underline-offset-4">
                Daha eski yazılar →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </div>
    </>
  );
}

export function parsePage(v: string | undefined): number {
  const n = Number(v);
  return Number.isInteger(n) && n > 1 && n < 500 ? n : 1;
}
