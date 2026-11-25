import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

/**
 * Interim home page (Phase 0). In Phase 1 the home page is rendered from CMS blocks.
 * It states plainly that content is coming instead of showing fake sections.
 */
export default async function HomePage() {
  const t = await getTranslations();
  return (
    <section className="mx-auto grid max-w-6xl gap-10 px-6 py-24 md:grid-cols-[1.4fr_1fr] md:py-32">
      <div>
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-muted">{t('common.tagline')}</p>
        <h1 className="font-display mt-6 text-5xl leading-[1.05] font-medium md:text-7xl">{t('home.title')}</h1>
        <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted">{t('home.lead')}</p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/kayit">{t('common.register')}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/giris">{t('common.login')}</Link>
          </Button>
        </div>
      </div>
      <aside className="self-end border-l border-line pl-6 text-sm leading-relaxed text-muted">
        <p>{t('home.status')}</p>
        <p className="mt-4">{t('home.contactNote')}</p>
      </aside>
    </section>
  );
}
