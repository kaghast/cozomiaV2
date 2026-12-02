import Link from 'next/link';
import { CmsImage } from '@/components/content/cms-image';
import { Accent } from '@/components/site/accent';
import { Icon } from '@/components/site/icon';
import { PromoCountdown } from '@/components/site/promo-countdown';
import { formatTl, KIND_LABEL } from '@/lib/commerce-types';
import { type Promotion, promoDeadline } from '@/lib/promotions';

/** Percentage off for a card: the campaign's, or the early-bird tier's own when that is cheaper. */
function pctOff(c: { amountMinor: number; regularMinor: number | null }, fallback: number) {
  return c.regularMinor ? Math.round((1 - c.amountMinor / c.regularMinor) * 100) : fallback;
}

/**
 * Campaign section for live special-day discounts (ADR-055/056), shown automatically on the home
 * page, the programme list and programme pages. On a programme page (`current`) the section leads
 * with that programme's own price and lists other discounted programmes after it. `feature` is the
 * home page's showcase: a large discount figure, a live countdown and big programme cards.
 */
export function PromotionsSection({ promos, current = null, feature = false }: { promos: Promotion[]; current?: string | null; feature?: boolean }) {
  const promo = (current ? promos.find((p) => p.programs.some((x) => x.id === current)) : null) ?? promos[0];
  if (!promo) return null;
  const own = current ? promo.programs.find((x) => x.id === current) : undefined;
  const others = promos.flatMap((p) => p.programs.map((x) => ({ ...x, percent: p.percent }))).filter((x, i, all) => x.id !== current && all.findIndex((y) => y.id === x.id) === i);
  const cards = others.slice(0, feature ? 6 : 3);
  const deadline = promoDeadline(promo.endsAt);
  const scope = promo.allPrograms ? 'Tüm eğitimlerde' : 'Seçili eğitimlerde';
  const heading = own ? `Bu eğitimde *%${pctOff(own, promo.percent)} indirim*` : feature ? `${scope} *%${promo.percent}* indirim fırsatı` : `${scope} *%${promo.percent} indirim*`;
  // "23 Nisan" → "23 Nisan kampanyası"; a name that already says "kampanya" is used as it is.
  const campaign = /kampanya/i.test(promo.name) ? promo.name : `${promo.name} kampanyası`;
  const earlyNote = 'Kampanya süresince erken kayıt fiyatları yerine kampanya fiyatı geçerlidir.';
  const lead = own
    ? `${campaign} kapsamında kayıt ücreti ${own.regularMinor ? `${formatTl(own.regularMinor)} yerine ` : ''}${formatTl(own.amountMinor)}. Kampanyanın son günü: ${deadline}.`
    : `${campaign} kapsamında normal fiyatlar %${promo.percent} indirimli. ${earlyNote} Son gün: ${deadline}.`;
  // "Tüm eğitimler" sits under the cards (ADR-058); a programme page keeps its own sign-up button.
  const allLink = !own && !feature;

  return (
    <section id="kampanya" className={`cz-section cz-promo${feature ? ' cz-promo--feature' : ''}`} aria-labelledby="cz-promo-title">
      <div className="cz-container">
        <div className="cz-grid cz-grid--loose items-end">
          <div className="lg:col-span-7">
            <p className="cz-promo__tag" data-reveal>
              <Icon name="gift" size="sm" /> Kampanya · {promo.name}
            </p>
            <h2 id="cz-promo-title" className={`${feature ? 'cz-h1' : 'cz-h2'} mt-6`} data-reveal>
              <Accent text={heading} />
            </h2>
            <p className="cz-lead mt-5" data-reveal>
              {lead}
            </p>
            {feature ? (
              <Link href="#kampanya-egitimler" className="cz-btn cz-btn--light mt-8" data-track="cta" data-track-label={`Kampanya · ${promo.name}`}>
                İndirimli eğitimleri gör <Icon name="arrow" />
              </Link>
            ) : null}
          </div>
          <div className="lg:col-span-5 lg:text-right" data-reveal>
            {feature ? (
              <p className="cz-promo__figure" aria-hidden="true">
                <span>%</span>
                {promo.percent}
              </p>
            ) : null}
            <p className="cz-promo__deadline">
              <span className="cz-label">Son gün</span>
              <strong>{deadline}</strong>
            </p>
            <PromoCountdown endsAt={promo.endsAt} />
            {own ? (
              <Link href="#kayit" className="cz-btn cz-btn--light mt-5" data-track="cta" data-track-label={`Kampanya · ${promo.name}`}>
                İndirimli kayıt ol <Icon name="arrow" />
              </Link>
            ) : null}
          </div>
        </div>
        {cards.length ? (
          <>
            {own ? <p className="cz-label mt-14 opacity-80">Kampanyadaki diğer eğitimler</p> : null}
            <ul id={feature ? 'kampanya-egitimler' : undefined} className={`cz-promo__cards ${own ? 'mt-5' : feature ? 'mt-16' : 'mt-12'}`} role="list">
              {cards.map((c) => (
                <li key={c.id} data-reveal>
                  <Link href={`/egitimler/${c.slug}`} className="cz-promo__card">
                    {c.cover ? (
                      <CmsImage media={c.cover} sizes={feature ? '(min-width: 1024px) 30vw, 90vw' : '(min-width: 1024px) 26vw, 90vw'} className="cz-promo__img" />
                    ) : (
                      <span className="cz-promo__img cz-promo__img--empty" aria-hidden="true" />
                    )}
                    <span className="cz-promo__body">
                      <span className="cz-label">{KIND_LABEL[c.kind as keyof typeof KIND_LABEL] ?? 'Eğitim'}</span>
                      <span className="cz-promo__title">{c.title}</span>
                      <span className="cz-promo__price">
                        {c.regularMinor ? <s aria-label={`Normal fiyat ${formatTl(c.regularMinor)}`}>{formatTl(c.regularMinor)}</s> : null}
                        <strong>{formatTl(c.amountMinor)}</strong>
                        <span className="cz-promo__pct">−%{pctOff(c, c.percent)}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {feature && others.length > cards.length ? (
              <p className="mt-8 text-center">
                <Link href="/egitimler#kampanya" className="cz-btn cz-btn--light">
                  Kampanyadaki tüm eğitimler ({others.length}) <Icon name="arrow" />
                </Link>
              </p>
            ) : null}
          </>
        ) : null}
        {allLink ? (
          <p className="mt-10 text-center">
            <Link href="/egitimler" className="cz-btn cz-btn--light" data-track="cta" data-track-label={`Kampanya · ${promo.name}`}>
              Tüm eğitimler <Icon name="arrow" />
            </Link>
          </p>
        ) : null}
      </div>
    </section>
  );
}
