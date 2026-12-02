import Link from 'next/link';
import { CmsImage } from '@/components/content/cms-image';
import { Accent } from '@/components/site/accent';
import { Icon } from '@/components/site/icon';
import { formatTl, KIND_LABEL } from '@/lib/commerce-types';
import { type Promotion, promoDeadline } from '@/lib/promotions';

const MAX_CARDS = 3;

/**
 * Campaign section for live special-day discounts (ADR-055), shown automatically on the home page,
 * the programme list and programme pages. On a programme page (`current`) the section leads with
 * that programme's own discount and lists other discounted programmes after it.
 */
export function PromotionsSection({ promos, current = null }: { promos: Promotion[]; current?: string | null }) {
  const promo = (current ? promos.find((p) => p.programs.some((x) => x.id === current)) : null) ?? promos[0];
  if (!promo) return null;
  const own = current ? promo.programs.find((x) => x.id === current) : undefined;
  const others = promos.flatMap((p) => p.programs.map((x) => ({ ...x, percent: p.percent }))).filter((x, i, all) => x.id !== current && all.findIndex((y) => y.id === x.id) === i);
  const cards = others.slice(0, MAX_CARDS);
  const deadline = promoDeadline(promo.endsAt);
  const heading = own ? `Bu eğitimde *%${promo.percent} indirim*` : `${promo.allPrograms ? 'Tüm eğitimlerde' : 'Seçili eğitimlerde'} *%${promo.percent} indirim*`;
  // "23 Nisan" → "23 Nisan kampanyası"; a name that already says "kampanya" is used as it is.
  const campaign = /kampanya/i.test(promo.name) ? promo.name : `${promo.name} kampanyası`;
  const lead = own
    ? `${campaign} kapsamında kayıt ücreti ${formatTl(own.regularMinor)} yerine ${formatTl(own.amountMinor)}. Kampanyanın son günü: ${deadline}.`
    : `${campaign} kapsamında normal fiyatlar %${promo.percent} indirimli. Erken kayıt fiyatlarına ek indirim uygulanmaz. Son gün: ${deadline}.`;

  return (
    <section id="kampanya" className="cz-section cz-promo" aria-labelledby="cz-promo-title">
      <div className="cz-container">
        <div className="cz-grid cz-grid--loose items-end">
          <div className="lg:col-span-7">
            <p className="cz-promo__tag" data-reveal>
              <Icon name="gift" size="sm" /> Kampanya · {promo.name}
            </p>
            <h2 id="cz-promo-title" className="cz-h2 mt-6" data-reveal>
              <Accent text={heading} />
            </h2>
            <p className="cz-lead mt-5" data-reveal>
              {lead}
            </p>
          </div>
          <div className="lg:col-span-5 lg:text-right" data-reveal>
            <p className="cz-promo__deadline">
              <span className="cz-label">Son gün</span>
              <strong>{deadline}</strong>
            </p>
            <Link href={own ? '#kayit' : '/egitimler'} className="cz-btn cz-btn--light mt-5" data-track="cta" data-track-label={`Kampanya · ${promo.name}`}>
              {own ? 'İndirimli kayıt ol' : 'Tüm eğitimler'} <Icon name="arrow" />
            </Link>
          </div>
        </div>
        {cards.length ? (
          <>
            {own ? <p className="cz-label mt-14 opacity-80">Kampanyadaki diğer eğitimler</p> : null}
            <ul className={`cz-promo__cards ${own ? 'mt-5' : 'mt-12'}`} role="list">
              {cards.map((c) => (
                <li key={c.id} data-reveal>
                  <Link href={`/egitimler/${c.slug}`} className="cz-promo__card">
                    {c.cover ? <CmsImage media={c.cover} sizes="(min-width: 1024px) 26vw, 90vw" className="cz-promo__img" /> : <span className="cz-promo__img cz-promo__img--empty" aria-hidden="true" />}
                    <span className="cz-promo__body">
                      <span className="cz-label">{KIND_LABEL[c.kind as keyof typeof KIND_LABEL] ?? 'Eğitim'}</span>
                      <span className="cz-promo__title">{c.title}</span>
                      <span className="cz-promo__price">
                        <s aria-label={`Normal fiyat ${formatTl(c.regularMinor)}`}>{formatTl(c.regularMinor)}</s>
                        <strong>{formatTl(c.amountMinor)}</strong>
                        <span className="cz-promo__pct">−%{c.percent}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </section>
  );
}
