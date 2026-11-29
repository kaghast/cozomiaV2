import { type BlockData } from '@cozomia/validation';
import Link from 'next/link';
import { type CSSProperties } from 'react';
import { AddToCart } from '@/components/commerce/add-to-cart';
import { ContactForm } from '@/components/content/contact-form';
import { Accent } from '@/components/site/accent';
import { Icon } from '@/components/site/icon';
import { getForm } from '@/lib/cms';
import { getProgram } from '@/lib/commerce';
import { formatDate, KIND_LABEL, type PublicProgram } from '@/lib/commerce-types';

/*
 * Programme landing-page sections (ADR-040), from the design files
 * `_html/atolye-yazilimci-gibi-dusunmek.html` and `_html/solo-developer.html`: numbered agenda,
 * module accordion and the enrolment section (price card + information form).
 */

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const delay = (i: number, step = 0.08): CSSProperties => ({ ['--d' as string]: `${(i * step).toFixed(2)}s` });

export function AgendaBody({ data }: { data: BlockData<'AGENDA'> }) {
  return (
    <div className="cz-grid cz-grid--loose">
      {data.heading || data.intro ? (
        <div className="lg:col-span-5">
          {data.heading ? (
            <h2 className="cz-h2" data-reveal>
              <Accent text={data.heading} />
            </h2>
          ) : null}
          {data.intro ? (
            <p className="cz-lead mt-8" data-reveal style={delay(1, 0.1)}>
              {data.intro}
            </p>
          ) : null}
        </div>
      ) : null}
      <ol role="list" className={`cz-agenda ${data.heading || data.intro ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
        {data.items.map((item, i) => (
          <li key={i} data-reveal style={delay(i, 0.06)}>
            <span className="cz-roman" aria-hidden="true">
              {ROMAN[i] ?? i + 1}
            </span>
            <div>
              <h3 className="cz-h4">{item.title}</h3>
              {item.text ? <p className="cz-muted mt-3">{item.text}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ModulesBody({ data }: { data: BlockData<'MODULES'> }) {
  return (
    <>
      {data.heading || data.intro ? (
        <div className="cz-grid cz-grid--loose cz-mb-l items-end">
          {data.heading ? (
            <h2 className="cz-h2 lg:col-span-7" data-reveal>
              <Accent text={data.heading} />
            </h2>
          ) : null}
          {data.intro ? (
            <p className="cz-lead lg:col-span-5" data-reveal style={delay(1, 0.1)}>
              {data.intro}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="cz-modules">
        {data.items.map((m, i) => (
          <details key={i} className="cz-module" data-reveal>
            <summary>
              <span className="cz-label cz-accent">{m.code || `M${String(i + 1).padStart(2, '0')}`}</span>
              <span className="cz-module__title">
                {m.title}
                {m.tag ? <span className="cz-tag cz-tag--red">{m.tag}</span> : null}
              </span>
              {m.meta ? <span className="cz-module__hrs cz-label cz-muted">{m.meta}</span> : <span />}
              <span className="cz-plus">
                <Icon name="plus" size="sm" />
              </span>
            </summary>
            {m.text || m.href ? (
              <div className="cz-module__body">
                <p className="cz-muted">
                  {m.text}
                  {m.href ? (
                    <>
                      {' '}
                      <Link href={m.href} className="cz-accent underline-offset-4 hover:underline">
                        {m.linkLabel || 'Detaylar'} →
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
            ) : null}
          </details>
        ))}
      </div>
    </>
  );
}

/** Price card (live from the programme) + information form. */
export async function EnrollBody({ data, program }: { data: BlockData<'ENROLL'>; program?: PublicProgram | null }) {
  const p = program ?? (data.programSlug ? await getProgram(data.programSlug).catch(() => null) : null);
  const form = await getForm(data.formKey).catch(() => null);
  const next = p?.cohorts.find((c) => c.purchasable) ?? p?.cohorts[0] ?? null;
  return (
    <div className="cz-grid items-stretch">
      <div className="flex flex-col gap-[var(--cz-gap)] lg:col-span-5">
        <div className="cz-card flex flex-1 flex-col gap-7" data-reveal>
          <div>
            <p className="cz-label cz-muted">{data.label || (p ? KIND_LABEL[p.kind] : 'Program')}</p>
            <h3 className="cz-h3 mt-3">{data.title || p?.title || ''}</h3>
          </div>
          {data.items.length ? (
            <ul className="cz-checks">
              {data.items.map((it, i) => (
                <li key={i} className={it.gift ? 'is-gift' : undefined}>
                  <Icon name="tick" size="sm" />
                  {it.text}
                </li>
              ))}
            </ul>
          ) : null}
          {data.showMeta && p ? (
            <div className="cz-meta">
              <div>
                <p className="cz-label cz-muted">Başlangıç</p>
                <p className="mt-1.5 font-semibold">{next?.startsAt ? formatDate(next.startsAt) : 'Yakında'}</p>
              </div>
              <div>
                <p className="cz-label cz-muted">Kontenjan</p>
                <p className="mt-1.5 font-semibold">{next ? (next.seatsLeft === null ? 'Sınırlı' : next.seatsLeft ? `${next.seatsLeft} kişi` : 'Doldu') : 'Yakında'}</p>
              </div>
            </div>
          ) : null}
          <div className="mt-auto">
            {p ? <AddToCart program={p} /> : <p className="cz-muted">Kayıt bilgisi yakında.</p>}
            <p className="cz-secure mt-4">
              <Icon name="lock" size="sm" /> Güvenli ödeme · iyzico
            </p>
          </div>
        </div>
        {data.relatedTitle && data.relatedHref ? (
          <Link href={data.relatedHref} className="cz-card cz-card--dark flex items-center justify-between gap-5 no-underline" data-reveal style={delay(1)}>
            <div>
              {data.relatedLabel ? <p className="cz-label text-[var(--cz-red-soft,#e0675f)]">{data.relatedLabel}</p> : null}
              <p className="cz-h4 mt-3 text-paper">{data.relatedTitle}</p>
              {data.relatedText ? <p className="cz-muted mt-1.5 text-sm">{data.relatedText}</p> : null}
            </div>
            <span className="text-paper">
              <Icon name="arrow" />
            </span>
          </Link>
        ) : null}
      </div>
      <div className="cz-card lg:col-span-7" id="bilgi" data-reveal style={delay(1)}>
        <div className="flex items-center gap-3.5">
          <Icon name="chat" />
          <span className="cz-label cz-muted">Bilgi al</span>
        </div>
        <h3 className="cz-h3 mt-4">{data.formHeading || 'Sorularınızı yanıtlayalım.'}</h3>
        <p className="cz-muted mt-3 mb-8">{data.formIntro || 'Formu doldurun, program ve dönem tarihleriyle ilgili size dönüş yapalım.'}</p>
        {form ? (
          <ContactForm formKey={form.key} showCompany={data.formKey === 'corporate-training'} />
        ) : (
          <Link href="/iletisim" className="cz-link-arrow">
            İletişim sayfası <Icon name="arrow" size="xs" />
          </Link>
        )}
      </div>
    </div>
  );
}
