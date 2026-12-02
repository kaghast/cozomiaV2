import { Blocks, JsonLd } from '@/components/blocks/blocks';
import { PageIntro } from '@/components/site/page-intro';
import { type PublicPage, type SiteData } from '@/lib/cms';
import { organizationJsonLd } from '@/lib/seo';

/**
 * Renders a CMS page. Pages without a leading HERO get a plain title header; LEGAL pages use a
 * narrow reading layout.
 */
export function CmsPage({ page, site, preview = false, afterFirst = null }: { page: Pick<PublicPage, 'title' | 'template' | 'blocks' | 'media' | 'isHome'>; site: SiteData; preview?: boolean; afterFirst?: React.ReactNode }) {
  const startsWithHero = page.blocks[0]?.type === 'HERO';
  if (page.template === 'LEGAL') {
    return (
      <article>
        <PageIntro title={page.title} />
        <div className="[&_.cz-section]:pt-0 [&_.cz-section]:pb-12">
          <Blocks blocks={page.blocks} media={page.media} preview={preview} />
        </div>
      </article>
    );
  }
  return (
    <>
      {!startsWithHero ? <PageIntro title={page.title} /> : null}
      <Blocks blocks={page.blocks} media={page.media} preview={preview} afterFirst={afterFirst} />
      {page.isHome ? <JsonLd data={organizationJsonLd(site)} /> : null}
    </>
  );
}
