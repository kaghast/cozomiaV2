import { Blocks, JsonLd } from '@/components/blocks/blocks';
import { type PublicPage, type SiteData } from '@/lib/cms';
import { organizationJsonLd } from '@/lib/seo';

/**
 * Renders a CMS page. Pages without a leading HERO get a plain title header; LEGAL pages use a
 * narrow reading layout.
 */
export function CmsPage({ page, site, preview = false }: { page: Pick<PublicPage, 'title' | 'template' | 'blocks' | 'media' | 'isHome'>; site: SiteData; preview?: boolean }) {
  const startsWithHero = page.blocks[0]?.type === 'HERO';
  if (page.template === 'LEGAL') {
    return (
      <article className="mx-auto max-w-3xl px-6 pt-16">
        <h1 className="font-display text-4xl font-medium md:text-5xl">{page.title}</h1>
        <div className="-mx-6 [&_section]:py-8 [&_section>div]:max-w-3xl">
          <Blocks blocks={page.blocks} media={page.media} preview={preview} />
        </div>
      </article>
    );
  }
  return (
    <>
      {!startsWithHero ? (
        <header className="border-b border-line">
          <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
            <h1 className="font-display text-5xl font-medium md:text-6xl">{page.title}</h1>
          </div>
        </header>
      ) : null}
      <Blocks blocks={page.blocks} media={page.media} preview={preview} />
      {page.isHome ? <JsonLd data={organizationJsonLd(site)} /> : null}
    </>
  );
}
