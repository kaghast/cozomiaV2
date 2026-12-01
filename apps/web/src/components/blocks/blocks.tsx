import { Alert, cn } from '@cozomia/ui';
import { BLOCK_SCHEMAS, type BlockData, type BlockType } from '@cozomia/validation';
import Link from 'next/link';
import { type CSSProperties, type ReactNode } from 'react';
import { CmsImage } from '@/components/content/cms-image';
import { ContactForm } from '@/components/content/contact-form';
import { PostCard } from '@/components/content/post-card';
import { RichText } from '@/components/content/rich-text';
import { VideoEmbed } from '@/components/content/video-embed';
import { Accent } from '@/components/site/accent';
import { Icon } from '@/components/site/icon';
import { type BlockDto, type CollectionEntry, getCollection, getForm, getPosts, type MediaDto } from '@/lib/cms';
import { getProgram } from '@/lib/commerce';
import { DELIVERY_LABEL, formatTl, KIND_LABEL, type PublicProgram } from '@/lib/commerce-types';
import { AgendaBody, ContentUpdatesBody, EnrollBody, GiftShowcaseSection, ModulesBody } from './program-blocks';

/*
 * CMS page blocks rendered in the site design (`_html/`): numbered section heads, wash/dark
 * sections, bento cards, method list, steps, marquee… Every section and its order comes from
 * the CMS; this file only decides how each block type looks.
 */

type Media = Record<string, MediaDto>;
type Bg = 'plain' | 'wash' | 'dark' | 'red';
interface Chrome {
  num: string | null;
  tight: boolean;
}
interface SectionData {
  eyebrow?: string;
  background?: 'plain' | 'wash' | 'dark';
  anchor?: string;
}

const NO_CHROME = new Set<BlockType>(['HERO', 'MARQUEE']);

function backgroundOf(type: BlockType, data: Record<string, unknown>): Bg | null {
  if (NO_CHROME.has(type)) return null;
  if (type === 'CTA' || type === 'GIFT_SHOWCASE') return type === 'CTA' && data.tone === 'accent' ? 'red' : 'dark';
  return (data.background as Bg | undefined) ?? 'plain';
}

/** Renders a page's blocks. Invalid blocks are skipped publicly and flagged in preview. */
/** `program`: set on a programme landing page — ENROLL uses it for the live price, dates and cart (ADR-040). */
export function Blocks({ blocks, media, preview = false, program = null }: { blocks: BlockDto[]; media: Media; preview?: boolean; program?: PublicProgram | null }) {
  let counter = 0;
  let prevBg: Bg | null = null;
  return (
    <>
      {blocks.map((block, i) => {
        const schema = BLOCK_SCHEMAS[block.type as BlockType];
        const parsed = schema?.safeParse(block.data);
        if (!schema || !parsed?.success) {
          return preview ? (
            <div key={i} className="cz-container py-10">
              <Alert tone="danger" title={`Geçersiz blok: ${block.type}`}>
                Bu blok yayında gösterilmez. Düzenleyicide alanları kontrol edin.
              </Alert>
            </div>
          ) : null;
        }
        const type = block.type as BlockType;
        const data = parsed.data as Record<string, unknown>;
        const bg = backgroundOf(type, data);
        // Consecutive sections on the same background share their padding (as in the design).
        const tight = bg !== null && bg === prevBg && bg !== 'dark' && bg !== 'red';
        prevBg = bg;
        const num = data.eyebrow && !NO_CHROME.has(type) ? String(++counter).padStart(2, '0') : null;
        return <BlockSwitch key={i} type={type} data={data} media={media} first={i === 0} chrome={{ num, tight }} program={program} />;
      })}
    </>
  );
}

function BlockSwitch({ type, data, media, first, chrome, program }: { type: BlockType; data: unknown; media: Media; first: boolean; chrome: Chrome; program: PublicProgram | null }) {
  switch (type) {
    case 'HERO':
      return <Hero data={data as BlockData<'HERO'>} media={media} first={first} />;
    case 'RICH_TEXT':
      return <RichTextBlock data={data as BlockData<'RICH_TEXT'>} chrome={chrome} />;
    case 'TEXT_IMAGE':
      return <TextImage data={data as BlockData<'TEXT_IMAGE'>} media={media} chrome={chrome} />;
    case 'FEATURE_CARDS':
      return <FeatureCards data={data as BlockData<'FEATURE_CARDS'>} chrome={chrome} />;
    case 'FEATURE_LIST':
      return <FeatureList data={data as BlockData<'FEATURE_LIST'>} chrome={chrome} />;
    case 'METHOD':
      return <Method data={data as BlockData<'METHOD'>} chrome={chrome} />;
    case 'STEPS':
      return <Steps data={data as BlockData<'STEPS'>} chrome={chrome} />;
    case 'MARQUEE':
      return <Marquee data={data as BlockData<'MARQUEE'>} />;
    case 'STATS':
      return <Stats data={data as BlockData<'STATS'>} chrome={chrome} />;
    case 'PROGRAM_SPOTLIGHT':
      return <ProgramSpotlight data={data as BlockData<'PROGRAM_SPOTLIGHT'>} media={media} chrome={chrome} />;
    case 'CTA':
      return <Cta data={data as BlockData<'CTA'>} chrome={chrome} />;
    case 'FAQ':
      return <Faq data={data as BlockData<'FAQ'>} chrome={chrome} />;
    case 'TESTIMONIALS':
      return <Testimonials data={data as BlockData<'TESTIMONIALS'>} chrome={chrome} />;
    case 'GALLERY':
      return <Gallery data={data as BlockData<'GALLERY'>} media={media} chrome={chrome} />;
    case 'VIDEO':
      return <Video data={data as BlockData<'VIDEO'>} chrome={chrome} />;
    case 'CONTACT_FORM':
      return <ContactFormBlock data={data as BlockData<'CONTACT_FORM'>} chrome={chrome} />;
    case 'POST_LIST':
      return <PostList data={data as BlockData<'POST_LIST'>} chrome={chrome} />;
    case 'COLLECTION_LIST':
      return <CollectionList data={data as BlockData<'COLLECTION_LIST'>} chrome={chrome} />;
    case 'AGENDA':
      return (
        <Section data={data as BlockData<'AGENDA'>} chrome={chrome}>
          <AgendaBody data={data as BlockData<'AGENDA'>} />
        </Section>
      );
    case 'MODULES':
      return (
        <Section data={data as BlockData<'MODULES'>} chrome={chrome}>
          <ModulesBody data={data as BlockData<'MODULES'>} />
        </Section>
      );
    case 'GIFT_SHOWCASE':
      return <GiftShowcaseSection data={data as BlockData<'GIFT_SHOWCASE'>} num={chrome.num} program={program} />;
    case 'CONTENT_UPDATES':
      return (
        <Section data={data as BlockData<'CONTENT_UPDATES'>} chrome={chrome}>
          <ContentUpdatesBody data={data as BlockData<'CONTENT_UPDATES'>} />
        </Section>
      );
    case 'ENROLL':
      return (
        <Section data={data as BlockData<'ENROLL'>} chrome={chrome}>
          <EnrollBody data={data as BlockData<'ENROLL'>} program={program} />
        </Section>
      );
  }
}

/* ───────────── layout helpers ───────────── */

const BG_CLASS: Record<Bg, string> = { plain: '', wash: 'cz-section--wash', dark: 'cz-section--dark', red: 'cz-section--dark bg-accent!' };

/** A page section: optional numbered head ("01 — Label ———"), background, anchor. */
export function Section({ data, chrome, children, className, decoration }: { data: SectionData & { tone?: string }; chrome: Chrome; children: ReactNode; className?: string; decoration?: ReactNode }) {
  const bg: Bg = 'tone' in data && data.tone !== undefined ? (data.tone === 'accent' ? 'red' : 'dark') : (data.background ?? 'plain');
  return (
    <section id={data.anchor} className={cn('cz-section', BG_CLASS[bg], chrome.tight && 'cz-section--tight-top', className)}>
      {decoration}
      <div className="cz-container relative">
        {chrome.num && data.eyebrow ? <SecHead num={chrome.num} label={data.eyebrow} /> : null}
        {children}
      </div>
    </section>
  );
}

export function SecHead({ num, label }: { num: string; label: string }) {
  return (
    <div className="cz-sec-head">
      <span className="cz-label" data-reveal>
        {num}
      </span>
      <span className="cz-label" data-reveal>
        {label}
      </span>
      <span className="cz-rule" data-reveal />
    </div>
  );
}

export function Heading({ text, as: As = 'h2', className, style }: { text?: string; as?: 'h1' | 'h2' | 'h3'; className?: string; style?: CSSProperties }) {
  if (!text) return null;
  return (
    <As className={cn('cz-h2', className)} data-reveal style={style}>
      <Accent text={text} />
    </As>
  );
}

/** Heading on the left, intro on the right (design "grid--loose items-end"). */
function HeadRow({ heading, intro }: { heading?: string; intro?: string }) {
  if (!heading && !intro) return null;
  if (!intro) return <Heading text={heading} className="cz-mb-l max-w-[15em]" />;
  return (
    <div className="cz-grid cz-grid--loose cz-mb-l items-end">
      <Heading text={heading} className="lg:col-span-7" />
      <p className="cz-lead lg:col-span-5" data-reveal style={{ ['--d' as string]: '.1s' }}>
        {intro}
      </p>
    </div>
  );
}

function isExternal(href: string) {
  return /^https?:\/\//.test(href);
}

function CtaLink({ link, variant = 'red', arrow = false }: { link: { label: string; href: string }; variant?: 'red' | 'ghost' | 'light' | 'white'; arrow?: boolean }) {
  const cls = `cz-btn cz-btn--${variant}`;
  const inner = (
    <>
      {link.label}
      {arrow ? <Icon name="arrow" /> : null}
    </>
  );
  return isExternal(link.href) ? (
    <a href={link.href} rel="noopener noreferrer" target="_blank" data-track="cta" className={cls}>
      {inner}
    </a>
  ) : (
    <Link href={link.href} data-track="cta" className={cls}>
      {inner}
    </Link>
  );
}

const delay = (i: number, step = 0.08): CSSProperties => ({ ['--d' as string]: `${(i * step).toFixed(2)}s` });

/* ───────────── HERO ───────────── */

function Hero({ data, media, first }: { data: BlockData<'HERO'>; media: Media; first: boolean }) {
  const image = data.mediaId ? media[data.mediaId] : undefined;
  const layout = data.layout === 'split' && !image ? 'text' : data.layout;
  const As = first ? 'h1' : 'h2';
  const long = data.title.replace(/[*|]/g, '').length > 48;
  return (
    <section className="cz-hero">
      {data.sideLabel ? (
        <span className="cz-hero-vert cz-label" aria-hidden="true">
          {data.sideLabel}
        </span>
      ) : null}
      <div className="cz-container">
        <div className="cz-grid cz-grid--loose items-center">
          <div className={layout === 'text' ? 'lg:col-span-10' : 'lg:col-span-7'}>
            {data.eyebrow ? (
              <div className="cz-hero-eyebrow" data-reveal>
                <span className="cz-dot-red" />
                <span className="cz-label">{data.eyebrow}</span>
              </div>
            ) : null}
            <As className={long ? 'cz-h1' : 'cz-display'} data-reveal style={delay(1, 0.12)}>
              <Accent text={data.title} />
            </As>
            {data.lead ? (
              <p className="cz-lead" data-reveal style={delay(2, 0.13)}>
                {data.lead}
              </p>
            ) : null}
            {data.primaryCta || data.secondaryCta ? (
              <div className="cz-hero-actions" data-reveal style={delay(3, 0.13)}>
                {data.primaryCta ? <CtaLink link={data.primaryCta} arrow /> : null}
                {data.secondaryCta ? <CtaLink link={data.secondaryCta} variant="ghost" /> : null}
              </div>
            ) : null}
          </div>
          {layout === 'split' && image ? (
            <div className="lg:col-span-5" data-reveal style={delay(2, 0.13)}>
              <div className="cz-media">
                <CmsImage media={image} priority={first} sizes="(min-width: 1024px) 40vw, 100vw" className="aspect-[4/5] w-full object-cover" />
              </div>
            </div>
          ) : null}
          {layout === 'orbit' ? (
            <div className="lg:col-span-5" data-reveal style={delay(2, 0.13)}>
              <OrbitVisual labels={(data.visualLabels ?? '').split(',').map((s) => s.trim()).filter(Boolean)} />
            </div>
          ) : null}
        </div>
        {data.stats?.length ? (
          <dl className="cz-stats mt-[clamp(3.5rem,2rem+4vw,6rem)]">
            {data.stats.map((s, i) => (
              <div key={i} data-reveal style={delay(i)}>
                <dt className="cz-label order-2">{s.label}</dt>
                {/* Numbers big (30, +12); words such as “Çevrimiçi canlı” or a date at heading size. */}
                <dd className={/^[+-]?\d[\d.,]*$/.test(s.value.trim()) ? 'cz-num order-1' : 'cz-h3 order-1 mb-2'}>{s.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}

/** Brand illustration: three overlapping rings, a breathing red orb and a slow ensō. */
export function OrbitVisual({ labels }: { labels: string[] }) {
  const [a, b, c] = [labels[0] ?? '', labels[1] ?? '', labels[2] ?? ''];
  const mono = { fontFamily: 'var(--cz-font-mono)' };
  return (
    <div className="cz-hero-visual" aria-hidden="true">
      <svg viewBox="0 0 400 400" className="absolute inset-0 size-full overflow-visible">
        <g fill="none" stroke="currentColor" strokeWidth=".8">
          <circle cx="150" cy="160" r="120" />
          <circle cx="250" cy="160" r="120" />
          <circle cx="200" cy="250" r="120" />
        </g>
        <g fontSize="11" letterSpacing="1.6" fill="var(--cz-ink-muted)" style={mono}>
          <text x="66" y="110">
            {a.toLocaleUpperCase('tr')}
          </text>
          <text x="282" y="110">
            {b.toLocaleUpperCase('tr')}
          </text>
          <text x="200" y="345" textAnchor="middle">
            {c.toLocaleUpperCase('tr')}
          </text>
        </g>
      </svg>
      <div className="cz-orb cz-orb--breathe" style={{ left: '38.5%', top: '36.5%', width: '23%', height: '23%' }} />
      <svg viewBox="0 0 200 200" className="cz-enso" style={{ inset: '-6%', width: '112%', height: '112%' }}>
        <circle cx="100" cy="100" r="96" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth=".35" strokeDasharray="470 133" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* ───────────── text ───────────── */

function RichTextBlock({ data, chrome }: { data: BlockData<'RICH_TEXT'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <div className="cz-grid cz-grid--loose">
        {data.heading ? <Heading text={data.heading} className="lg:col-span-5" /> : null}
        <div className={cn(data.heading ? 'lg:col-span-7' : 'lg:col-span-8 lg:col-start-3')} data-reveal>
          <RichText doc={data.body} />
        </div>
      </div>
    </Section>
  );
}

function TextImage({ data, media, chrome }: { data: BlockData<'TEXT_IMAGE'>; media: Media; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <div className="cz-grid cz-grid--loose items-center">
        <div className={cn('lg:col-span-6', data.imagePosition === 'left' && 'lg:order-2')} data-reveal>
          {data.heading ? <Heading text={data.heading} className="mb-8" /> : null}
          <RichText doc={data.body} />
        </div>
        <div className="cz-media lg:col-span-6" data-reveal style={delay(1)}>
          <CmsImage media={media[data.mediaId]} sizes="(min-width: 1024px) 50vw, 100vw" className="w-full object-cover" />
        </div>
      </div>
    </Section>
  );
}

/* ───────────── cards ───────────── */

const SPAN: Record<'2' | '3' | '4', Record<'auto' | 'half' | 'wide' | 'full', string>> = {
  '2': { auto: 'md:col-span-6', half: 'md:col-span-6', wide: 'md:col-span-12', full: 'md:col-span-12' },
  '3': { auto: 'md:col-span-6 lg:col-span-4', half: 'md:col-span-6', wide: 'md:col-span-12 lg:col-span-8', full: 'md:col-span-12' },
  '4': { auto: 'md:col-span-6 lg:col-span-3', half: 'md:col-span-6', wide: 'md:col-span-12 lg:col-span-6', full: 'md:col-span-12' },
};
const TONE = { light: '', dark: 'cz-card--dark', red: 'cz-card--red' } as const;

function FeatureCards({ data, chrome }: { data: BlockData<'FEATURE_CARDS'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <HeadRow heading={data.heading} intro={data.intro} />
      <ul className="cz-grid" role="list">
        {data.items.map((item, i) => {
          const tags = (item.tags ?? '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
          const wholeCard = item.href && !item.linkLabel;
          return (
            <li
              key={i}
              className={cn('cz-card cz-card--split cz-card--mid', TONE[item.tone], SPAN[data.columns][item.span], (item.href || item.icon) && 'cz-card--hover', tags.length && 'cz-division')}
              data-reveal
              style={delay(i % 3)}
            >
              {item.icon || item.tag ? (
                <div className="cz-card-top">
                  {item.icon ? <Icon name={item.icon} size="lg" /> : <span />}
                  {item.tag ? <span className={cn('cz-tag', item.tone === 'light' && 'cz-tag--red')}>{item.tag}</span> : null}
                </div>
              ) : null}
              <div>
                {item.value ? (
                  <div className="cz-num" style={{ fontSize: 'clamp(4rem,3rem + 3vw,5.5rem)' }}>
                    {item.value}
                    {item.valueUnit ? <small>{item.valueUnit}</small> : null}
                  </div>
                ) : null}
                <h3 className={item.value ? 'cz-h4 mt-4' : tags.length ? 'cz-division__name' : 'cz-h3'}>
                  {wholeCard ? (
                    <Link href={item.href!} className="cz-card-link">
                      <Accent text={item.title} />
                    </Link>
                  ) : (
                    <Accent text={item.title} />
                  )}
                </h3>
                {item.text ? <p className="cz-muted mt-4 max-w-[30em]">{item.text}</p> : null}
                {tags.length ? (
                  <ul role="list">
                    {tags.map((t) => (
                      <li key={t} className="cz-tag">
                        {t}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.href && item.linkLabel ? (
                  <Link href={item.href} className="cz-link-arrow cz-card-link mt-8">
                    {item.linkLabel} <Icon name="arrow" size="xs" />
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function FeatureList({ data, chrome }: { data: BlockData<'FEATURE_LIST'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <div className="cz-grid cz-grid--loose">
        <Heading text={data.heading} className="lg:col-span-6" />
        <div className="flex flex-col gap-10 lg:col-span-6">
          {data.lead ? (
            <p className="cz-lead" data-reveal>
              {data.lead}
            </p>
          ) : null}
          {data.items.map((f, i) => (
            <div key={i} className="cz-feature" data-reveal style={delay(i)}>
              {f.icon ? <Icon name={f.icon} /> : <span className="cz-dot-red mt-2" />}
              <div>
                <h3 className="cz-h4">{f.title}</h3>
                {f.text ? <p className="cz-muted">{f.text}</p> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

function Method({ data, chrome }: { data: BlockData<'METHOD'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <div className="cz-grid cz-grid--loose">
        {data.heading || data.intro ? (
          <div className="lg:col-span-5">
            <Heading text={data.heading} />
            {data.intro ? (
              <p className="cz-lead mt-8" data-reveal style={delay(1, 0.1)}>
                {data.intro}
              </p>
            ) : null}
          </div>
        ) : null}
        <ol className={cn('cz-method', data.heading || data.intro ? 'lg:col-span-7' : 'lg:col-span-12')}>
          {data.items.map((m, i) => (
            <li key={i} data-reveal style={delay(i, 0.06)}>
              <span className="cz-method__word">{m.word}</span>
              {m.text ? <p className="cz-muted">{m.text}</p> : null}
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}

function Steps({ data, chrome }: { data: BlockData<'STEPS'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <HeadRow heading={data.heading} intro={data.intro} />
      <ol className="cz-flow" style={{ ['--steps' as string]: data.items.length }}>
        {data.items.map((s, i) => (
          <li key={i} className="cz-step" data-reveal style={delay(i)}>
            <div className="cz-step__node">{s.icon ? <Icon name={s.icon} /> : <span className="cz-label">{String(i + 1).padStart(2, '0')}</span>}</div>
            <div>
              <p className="cz-label">Adım {String(i + 1).padStart(2, '0')}</p>
              <h3 className="cz-h4">{s.title}</h3>
              {s.text ? <p className="cz-muted">{s.text}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Marquee({ data }: { data: BlockData<'MARQUEE'> }) {
  const words = data.items
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);
  const run = (k: string) =>
    words.map((w, i) => (
      <span key={`${k}${i}`} className="inline-flex gap-14">
        <span>{w}</span>
        <span className="cz-sep">●</span>
      </span>
    ));
  return (
    <div className="cz-marquee">
      <p className="sr-only">{words.join(', ')}</p>
      <div className="cz-marquee__track" aria-hidden="true">
        {run('a')}
        {run('b')}
      </div>
    </div>
  );
}

function Stats({ data, chrome }: { data: BlockData<'STATS'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <Heading text={data.heading} className="cz-mb-l max-w-[15em]" />
      <dl className="cz-stats">
        {data.items.map((s, i) => (
          <div key={i} data-reveal style={delay(i)}>
            <dt className="cz-label order-2">{s.label}</dt>
            <dd className="cz-num order-1">{s.value}</dd>
            {s.note ? <dd className="cz-muted order-3 mt-2 text-sm">{s.note}</dd> : null}
          </div>
        ))}
      </dl>
    </Section>
  );
}

/** A catalogue programme featured on a CMS page; title/summary/cover/price come from the catalogue. */
async function ProgramSpotlight({ data, media, chrome }: { data: BlockData<'PROGRAM_SPOTLIGHT'>; media: Media; chrome: Chrome }) {
  const p = await getProgram(data.programSlug).catch(() => null);
  if (!p) return null;
  const image = (data.mediaId ? media[data.mediaId] : undefined) ?? p.cover ?? undefined;
  const href = `/egitimler/${p.slug}`;
  return (
    <Section data={data} chrome={chrome}>
      <div className="cz-grid">
        {image ? (
          <div className="cz-media lg:col-span-6" data-reveal>
            <CmsImage media={image} sizes="(min-width: 1024px) 50vw, 100vw" className="size-full min-h-[320px] object-cover" />
          </div>
        ) : (
          <div className="cz-ph lg:col-span-6" data-reveal style={{ minHeight: 480 }}>
            <span className="cz-label">
              {KIND_LABEL[p.kind]} · {DELIVERY_LABEL[p.delivery]}
            </span>
          </div>
        )}
        <div className="cz-card cz-card--split lg:col-span-6" data-reveal style={delay(1)}>
          <div className="cz-card-top">
            <span className="cz-tag cz-tag--red">{data.tag ?? `${KIND_LABEL[p.kind]} · ${DELIVERY_LABEL[p.delivery]}`}</span>
            <Icon name="code" size="lg" />
          </div>
          <div>
            <h3 className="cz-h1" style={{ fontSize: 'clamp(2.25rem,1.6rem + 2.6vw,4rem)' }}>
              <Accent text={data.heading ?? p.title} />
            </h3>
            {(data.text ?? p.summary) ? <p className="cz-lead mt-4">{data.text ?? p.summary}</p> : null}
          </div>
          {data.stats?.length ? (
            <dl className="grid grid-cols-3 border-t border-[var(--cz-line-soft)]">
              {data.stats.map((s, i) => (
                <div key={i} className={cn('flex flex-col pt-5', i && 'border-l border-[var(--cz-line-soft)] pl-4')}>
                  <dt className="cz-label cz-muted order-2 mt-3">{s.label}</dt>
                  <dd className={cn('cz-num order-1', i === data.stats!.length - 1 && data.stats!.length > 1 && 'cz-accent')} style={{ fontSize: '2.5rem' }}>
                    {s.value}
                    {s.unit ? <small>{s.unit}</small> : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Link href={href} className="cz-btn cz-btn--red" data-track="cta">
              Programı incele <Icon name="arrow" />
            </Link>
            {p.purchasable ? (
              <Link href={`${href}#kayit`} className="cz-btn cz-btn--ghost">
                Kayıt ol{p.fromMinor !== null ? ` · ${formatTl(p.fromMinor)}` : ''}
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </Section>
  );
}

function Cta({ data, chrome }: { data: BlockData<'CTA'>; chrome: Chrome }) {
  const red = data.tone === 'accent';
  return (
    <Section
      data={data}
      chrome={chrome}
      decoration={red ? null : <div className="cz-orb" aria-hidden="true" style={{ right: -160, top: -120, width: 420, height: 420, opacity: 0.9 }} />}
    >
      <div className="cz-grid cz-grid--loose items-end">
        <div className="lg:col-span-7">
          {data.tag ? (
            <span className="cz-tag cz-tag--dark mb-6 inline-flex" data-reveal>
              {data.tag}
            </span>
          ) : null}
          <Heading text={data.heading} />
          {data.text ? (
            <p className="cz-lead mt-8" data-reveal style={delay(1, 0.1)}>
              {data.text}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end" data-reveal style={delay(2, 0.1)}>
          <CtaLink link={data.cta} variant={red ? 'white' : 'red'} arrow />
          {data.secondaryCta ? <CtaLink link={data.secondaryCta} variant="light" /> : null}
        </div>
      </div>
    </Section>
  );
}

export function Faq({ data, chrome }: { data: Pick<BlockData<'FAQ'>, 'heading' | 'items'> & SectionData; chrome: Chrome }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: data.items.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })),
  };
  return (
    <Section data={data} chrome={chrome}>
      <div className="cz-grid cz-grid--loose">
        {data.heading ? <Heading text={data.heading} className="lg:col-span-4" style={{ fontSize: 'var(--cz-fs-h3)' }} /> : null}
        <div className={cn('cz-faq', data.heading ? 'lg:col-span-8' : 'lg:col-span-10')} data-reveal>
          {data.items.map((item, i) => (
            <details key={i}>
              <summary>
                {item.question}
                <span className="cz-plus shrink-0">
                  <Icon name="plus" size="sm" />
                </span>
              </summary>
              <div>
                <p className="cz-muted whitespace-pre-line">{item.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
      <JsonLd data={jsonLd} />
    </Section>
  );
}

export function Quotes({ items }: { items: { quote: string; name: string; role?: string | null; cover?: MediaDto | null }[] }) {
  return (
    <ul className="cz-grid" role="list">
      {items.map((t, i) => (
        <li key={i} className="cz-card cz-card--split md:col-span-6 lg:col-span-4" data-reveal style={delay(i % 3)}>
          <blockquote className="cz-h3" style={{ fontWeight: 500 }}>
            “{t.quote}”
          </blockquote>
          <p className="flex items-center gap-3 text-sm">
            {t.cover ? <CmsImage media={t.cover} alt="" sizes="48px" className="size-12 rounded-full object-cover" /> : <span className="cz-dot-red" />}
            <span>
              <span className="font-semibold">{t.name}</span>
              {t.role ? <span className="cz-muted block">{t.role}</span> : null}
            </span>
          </p>
        </li>
      ))}
    </ul>
  );
}

function Testimonials({ data, chrome }: { data: BlockData<'TESTIMONIALS'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <Heading text={data.heading} className="cz-mb-l max-w-[15em]" />
      <Quotes items={data.items} />
    </Section>
  );
}

function Gallery({ data, media, chrome }: { data: BlockData<'GALLERY'>; media: Media; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <Heading text={data.heading} className="cz-mb-l max-w-[15em]" />
      <div className="cz-grid">
        {data.items.map((item, i) => (
          <figure key={i} className="md:col-span-6 lg:col-span-4" data-reveal style={delay(i % 3)}>
            <div className="cz-media">
              <CmsImage media={media[item.mediaId]} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" />
            </div>
            {item.caption ? <figcaption className="cz-muted mt-3 text-sm">{item.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
    </Section>
  );
}

function Video({ data, chrome }: { data: BlockData<'VIDEO'>; chrome: Chrome }) {
  return (
    <Section data={data} chrome={chrome}>
      <Heading text={data.heading} className="cz-mb-l max-w-[15em]" />
      <div className="cz-media max-w-5xl" data-reveal>
        <VideoEmbed url={data.url} title={data.heading ?? data.caption ?? 'Video'} />
      </div>
      {data.caption ? <p className="cz-muted mt-3 text-sm">{data.caption}</p> : null}
    </Section>
  );
}

async function ContactFormBlock({ data, chrome }: { data: BlockData<'CONTACT_FORM'>; chrome: Chrome }) {
  const form = await getForm(data.formKey);
  if (!form) return null;
  const dark = data.background === 'dark';
  return (
    <Section data={data} chrome={chrome} decoration={dark ? <div className="cz-orb" aria-hidden="true" style={{ right: -160, top: -120, width: 420, height: 420, opacity: 0.9 }} /> : null}>
      <div className="cz-grid cz-grid--loose">
        <div className="flex flex-col gap-8 lg:col-span-5">
          <Heading text={data.heading ?? form.title} />
          {data.intro ? (
            <p className="cz-lead" data-reveal>
              {data.intro}
            </p>
          ) : null}
        </div>
        <div className="cz-card text-ink lg:col-span-7" data-reveal style={delay(1, 0.1)}>
          <ContactForm
            formKey={form.key}
            showCompany={data.showCompany || form.key === 'corporate-training'}
            topics={(data.topics ?? '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)}
          />
        </div>
      </div>
    </Section>
  );
}

function ListHead({ heading, intro, href, label }: { heading?: string; intro?: string; href: string; label: string }) {
  return (
    <div className="cz-grid cz-grid--loose cz-mb-l items-end">
      <div className="lg:col-span-8">
        <Heading text={heading} />
        {intro ? <p className="cz-lead mt-6">{intro}</p> : null}
      </div>
      <Link href={href} className="cz-link-arrow lg:col-span-4 lg:justify-self-end">
        {label} <Icon name="arrow" size="xs" />
      </Link>
    </div>
  );
}

async function PostList({ data, chrome }: { data: BlockData<'POST_LIST'>; chrome: Chrome }) {
  const posts = await getPosts({ pageSize: Number(data.limit), category: data.categorySlug });
  if (!posts.data.length) return null;
  return (
    <Section data={data} chrome={chrome}>
      <ListHead heading={data.heading ?? 'Yazılar'} href="/blog" label="Tüm yazılar" />
      <div className="cz-grid gap-y-12">
        {posts.data.map((p, i) => (
          <div key={p.slug} className="md:col-span-6 lg:col-span-4" data-reveal style={delay(i % 3)}>
            <PostCard post={p} />
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Published collection entries; layout per kind. Empty collections render nothing. */
async function CollectionList({ data, chrome }: { data: BlockData<'COLLECTION_LIST'>; chrome: Chrome }) {
  const items = await getCollection(data.kind, data.group, data.limit === 'all' ? undefined : Number(data.limit));
  if (!items.length) return null;
  switch (data.kind) {
    case 'FAQ':
      return <Faq data={{ ...data, items: items.map((i) => ({ question: i.title, answer: String(i.data.answer ?? '') })) }} chrome={chrome} />;
    case 'TESTIMONIAL':
      return (
        <Section data={data} chrome={chrome}>
          <HeadRow heading={data.heading} intro={data.intro} />
          <Quotes items={items.map((t) => ({ quote: String(t.data.quote), name: t.title, role: (t.data.role as string | undefined) ?? null, cover: t.cover }))} />
        </Section>
      );
    case 'EVENT':
      return (
        <Section data={data} chrome={chrome}>
          <ListHead heading={data.heading ?? 'Yaklaşan etkinlikler'} intro={data.intro} href="/etkinlikler" label="Tüm etkinlikler" />
          <EventRows items={items} />
        </Section>
      );
    case 'PROJECT':
    case 'SERVICE':
      return (
        <Section data={data} chrome={chrome}>
          <HeadRow heading={data.heading} intro={data.intro} />
          <EntryCards items={items} />
        </Section>
      );
  }
}

const eventFmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const dayFmt = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', timeZone: 'Europe/Istanbul' });
const monFmt = new Intl.DateTimeFormat('tr-TR', { month: 'short', timeZone: 'Europe/Istanbul' });

export function EventRows({ items }: { items: CollectionEntry[] }) {
  return (
    <ul className="cz-rows" role="list">
      {items.map((e) => {
        const at = e.startsAt ? new Date(e.startsAt) : null;
        return (
          <li key={e.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-5 py-8" data-reveal>
            {at ? (
              <time dateTime={e.startsAt!}>
                <span className="cz-num block text-5xl text-accent">{dayFmt.format(at)}</span>
                <span className="cz-label cz-muted mt-2 block">{monFmt.format(at)}</span>
              </time>
            ) : (
              <span />
            )}
            <div className="min-w-0">
              <h3 className="cz-h3">
                {e.path ? (
                  <Link href={e.path} className="hover:text-accent">
                    {e.title}
                  </Link>
                ) : (
                  e.title
                )}
              </h3>
              <p className="cz-label cz-muted mt-3">{[at ? eventFmt.format(at) : null, e.data.isOnline ? 'Çevrim içi' : (e.data.location as string | undefined)].filter(Boolean).join(' · ')}</p>
              {e.summary ? <p className="cz-muted mt-3 max-w-[46em]">{e.summary}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function EntryCards({ items }: { items: CollectionEntry[] }) {
  return (
    <ul className="cz-grid gap-y-12" role="list">
      {items.map((p, i) => {
        const href = p.path ?? (p.data.href as string | undefined) ?? null;
        return (
          <li key={p.id} className="cz-card cz-card--split cz-card--hover md:col-span-6 lg:col-span-4" data-reveal style={delay(i % 3)}>
            {p.cover ? (
              <div className="cz-media -mx-[clamp(1.5rem,1rem+1.6vw,2.5rem)] -mt-[clamp(1.5rem,1rem+1.6vw,2.5rem)] rounded-b-none">
                <CmsImage media={p.cover} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[16/10] w-full object-cover" />
              </div>
            ) : null}
            <div>
              {p.kind === 'PROJECT' && (p.data.client || p.data.year) ? <p className="cz-label cz-accent">{[p.data.client, p.data.year].filter(Boolean).join(' · ') as string}</p> : null}
              <h3 className="cz-h3 mt-3">
                {href ? (
                  <Link href={href} className="cz-card-link">
                    {p.title}
                  </Link>
                ) : (
                  p.title
                )}
              </h3>
              {p.summary ? <p className="cz-muted mt-3">{p.summary}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Structured data; `<` is escaped so content can't close the script element. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
