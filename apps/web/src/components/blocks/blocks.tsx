import { Alert, Button, cn } from '@cozomia/ui';
import { BLOCK_SCHEMAS, type BlockData, type BlockType } from '@cozomia/validation';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode } from 'react';
import { CmsImage } from '@/components/content/cms-image';
import { ContactForm } from '@/components/content/contact-form';
import { RichText } from '@/components/content/rich-text';
import { VideoEmbed } from '@/components/content/video-embed';
import { PostCard } from '@/components/content/post-card';
import { type BlockDto, getForm, getPosts, type MediaDto } from '@/lib/cms';

type Media = Record<string, MediaDto>;

/** Renders a page's blocks. Invalid blocks are skipped publicly and flagged in preview. */
export function Blocks({ blocks, media, preview = false }: { blocks: BlockDto[]; media: Media; preview?: boolean }) {
  return (
    <>
      {blocks.map((block, i) => {
        const schema = BLOCK_SCHEMAS[block.type as BlockType];
        const parsed = schema?.safeParse(block.data);
        if (!schema || !parsed?.success) {
          return preview ? (
            <Section key={i}>
              <Alert tone="danger" title={`Geçersiz blok: ${block.type}`}>
                Bu blok yayında gösterilmez. Düzenleyicide alanları kontrol edin.
              </Alert>
            </Section>
          ) : null;
        }
        return <BlockSwitch key={i} type={block.type as BlockType} data={parsed.data} media={media} first={i === 0} />;
      })}
    </>
  );
}

function BlockSwitch({ type, data, media, first }: { type: BlockType; data: unknown; media: Media; first: boolean }) {
  switch (type) {
    case 'HERO':
      return <Hero data={data as BlockData<'HERO'>} media={media} first={first} />;
    case 'RICH_TEXT':
      return <RichTextBlock data={data as BlockData<'RICH_TEXT'>} />;
    case 'TEXT_IMAGE':
      return <TextImage data={data as BlockData<'TEXT_IMAGE'>} media={media} />;
    case 'FEATURE_CARDS':
      return <FeatureCards data={data as BlockData<'FEATURE_CARDS'>} />;
    case 'STATS':
      return <Stats data={data as BlockData<'STATS'>} />;
    case 'CTA':
      return <Cta data={data as BlockData<'CTA'>} />;
    case 'FAQ':
      return <Faq data={data as BlockData<'FAQ'>} />;
    case 'TESTIMONIALS':
      return <Testimonials data={data as BlockData<'TESTIMONIALS'>} />;
    case 'GALLERY':
      return <Gallery data={data as BlockData<'GALLERY'>} media={media} />;
    case 'VIDEO':
      return <Video data={data as BlockData<'VIDEO'>} />;
    case 'CONTACT_FORM':
      return <ContactFormBlock data={data as BlockData<'CONTACT_FORM'>} />;
    case 'POST_LIST':
      return <PostList data={data as BlockData<'POST_LIST'>} />;
  }
}

/* ───────────── layout helpers ───────────── */

export function Section({ children, className, tone = 'plain' }: { children: ReactNode; className?: string; tone?: 'plain' | 'sunken' }) {
  return (
    <section className={cn('py-14 md:py-20', tone === 'sunken' && 'bg-sunken', className)}>
      <div className="mx-auto max-w-6xl px-6">{children}</div>
    </section>
  );
}

function SectionHeading({ children, intro }: { children?: ReactNode; intro?: string }) {
  if (!children && !intro) return null;
  return (
    <div className="mb-10 max-w-2xl">
      {children ? <h2 className="font-display text-3xl font-medium md:text-4xl">{children}</h2> : null}
      {intro ? <p className="mt-4 text-lg leading-relaxed text-muted">{intro}</p> : null}
    </div>
  );
}

function CtaLink({ link, variant = 'primary', size = 'lg' }: { link: { label: string; href: string }; variant?: 'primary' | 'outline' | 'accent'; size?: 'md' | 'lg' }) {
  const external = /^https?:\/\//.test(link.href);
  return (
    <Button asChild variant={variant} size={size}>
      {external ? (
        <a href={link.href} rel="noopener noreferrer" target="_blank" data-track="cta">
          {link.label}
          <ArrowUpRight aria-hidden="true" />
        </a>
      ) : (
        <Link href={link.href} data-track="cta">
          {link.label}
        </Link>
      )}
    </Button>
  );
}

/* ───────────── blocks ───────────── */

function Hero({ data, media, first }: { data: BlockData<'HERO'>; media: Media; first: boolean }) {
  const image = data.mediaId ? media[data.mediaId] : undefined;
  const split = data.layout === 'split' && image;
  const Heading = first ? 'h1' : 'h2';
  return (
    <section className="border-b border-line">
      <div className={cn('mx-auto grid max-w-6xl gap-12 px-6 py-20 md:py-28', split && 'md:grid-cols-[1.1fr_1fr] md:items-center')}>
        <div>
          {data.eyebrow ? <p className="text-sm font-medium uppercase tracking-[0.18em] text-muted">{data.eyebrow}</p> : null}
          <Heading className="font-display mt-5 text-5xl leading-[1.04] font-medium text-balance md:text-7xl">{data.title}</Heading>
          {data.lead ? <p className="mt-7 max-w-2xl text-lg leading-relaxed text-muted text-pretty">{data.lead}</p> : null}
          {data.primaryCta || data.secondaryCta ? (
            <div className="mt-10 flex flex-wrap gap-3">
              {data.primaryCta ? <CtaLink link={data.primaryCta} /> : null}
              {data.secondaryCta ? <CtaLink link={data.secondaryCta} variant="outline" /> : null}
            </div>
          ) : null}
        </div>
        {split ? <CmsImage media={image} priority={first} sizes="(min-width: 768px) 45vw, 100vw" className="rounded-lg" /> : null}
      </div>
    </section>
  );
}

function RichTextBlock({ data }: { data: BlockData<'RICH_TEXT'> }) {
  return (
    <Section>
      <div className="max-w-3xl">
        {data.heading ? <h2 className="font-display mb-6 text-3xl font-medium">{data.heading}</h2> : null}
        <RichText doc={data.body} />
      </div>
    </Section>
  );
}

function TextImage({ data, media }: { data: BlockData<'TEXT_IMAGE'>; media: Media }) {
  return (
    <Section>
      <div className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <div className={cn(data.imagePosition === 'left' && 'md:order-2')}>
          {data.heading ? <h2 className="font-display mb-6 text-3xl font-medium">{data.heading}</h2> : null}
          <RichText doc={data.body} />
        </div>
        <CmsImage media={media[data.mediaId]} sizes="(min-width: 768px) 50vw, 100vw" className="rounded-lg" />
      </div>
    </Section>
  );
}

function FeatureCards({ data }: { data: BlockData<'FEATURE_CARDS'> }) {
  const cols = { '2': 'md:grid-cols-2', '3': 'md:grid-cols-3', '4': 'md:grid-cols-2 lg:grid-cols-4' }[data.columns];
  return (
    <Section>
      <SectionHeading intro={data.intro}>{data.heading}</SectionHeading>
      <ul className={cn('grid gap-px overflow-hidden rounded-lg border border-line bg-line', cols)}>
        {data.items.map((item, i) => {
          const inner = (
            <>
              <span className="font-mono text-xs text-subtle">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-6 text-lg font-semibold tracking-tight">{item.title}</h3>
              {item.text ? <p className="mt-3 leading-relaxed text-muted">{item.text}</p> : null}
            </>
          );
          return (
            <li key={i} className="bg-surface">
              {item.href ? (
                <Link href={item.href} className="block h-full p-7 transition-colors hover:bg-sunken">
                  {inner}
                </Link>
              ) : (
                <div className="h-full p-7">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Stats({ data }: { data: BlockData<'STATS'> }) {
  return (
    <Section tone="sunken">
      <SectionHeading>{data.heading}</SectionHeading>
      <dl className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
        {data.items.map((s, i) => (
          // dt must precede dd in markup; CSS order shows the number first.
          <div key={i} className="flex flex-col border-t border-line-strong pt-5">
            <dt className="order-2 mt-3 font-medium">{s.label}</dt>
            <dd className="order-1 font-display text-5xl font-medium tabular-nums">{s.value}</dd>
            {s.note ? <dd className="order-3 mt-1 text-sm text-muted">{s.note}</dd> : null}
          </div>
        ))}
      </dl>
    </Section>
  );
}

function Cta({ data }: { data: BlockData<'CTA'> }) {
  const accent = data.tone === 'accent';
  return (
    <section className={cn('py-16 md:py-20', accent ? 'bg-accent text-accent-contrast' : 'bg-ink text-paper')}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-8 px-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-medium md:text-4xl">{data.heading}</h2>
          {data.text ? <p className="mt-4 text-lg leading-relaxed opacity-80">{data.text}</p> : null}
        </div>
        <Button asChild size="lg" variant="outline" className="border-transparent bg-paper text-ink hover:bg-paper/90">
          <Link href={data.cta.href} data-track="cta">
            {data.cta.label}
          </Link>
        </Button>
      </div>
    </section>
  );
}

function Faq({ data }: { data: BlockData<'FAQ'> }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: data.items.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })),
  };
  return (
    <Section>
      <SectionHeading>{data.heading}</SectionHeading>
      <div className="max-w-3xl divide-y divide-line border-y border-line">
        {data.items.map((item, i) => (
          <details key={i} className="group py-5">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-lg font-medium [&::-webkit-details-marker]:hidden">
              {item.question}
              <span aria-hidden="true" className="mt-1 text-muted transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-muted">{item.answer}</p>
          </details>
        ))}
      </div>
      <JsonLd data={jsonLd} />
    </Section>
  );
}

function Testimonials({ data }: { data: BlockData<'TESTIMONIALS'> }) {
  return (
    <Section tone="sunken">
      <SectionHeading>{data.heading}</SectionHeading>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {data.items.map((t, i) => (
          <figure key={i} className="flex flex-col justify-between rounded-lg border border-line bg-surface p-7">
            <blockquote className="font-display text-xl leading-snug">“{t.quote}”</blockquote>
            <figcaption className="mt-6 text-sm">
              <span className="font-medium">{t.name}</span>
              {t.role ? <span className="block text-muted">{t.role}</span> : null}
            </figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

function Gallery({ data, media }: { data: BlockData<'GALLERY'>; media: Media }) {
  return (
    <Section>
      <SectionHeading>{data.heading}</SectionHeading>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((item, i) => (
          <figure key={i}>
            <CmsImage media={media[item.mediaId]} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="aspect-[4/3] rounded-md object-cover" />
            {item.caption ? <figcaption className="mt-2 text-sm text-muted">{item.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
    </Section>
  );
}

function Video({ data }: { data: BlockData<'VIDEO'> }) {
  return (
    <Section>
      <div className="max-w-4xl">
        <SectionHeading>{data.heading}</SectionHeading>
        <VideoEmbed url={data.url} title={data.heading ?? data.caption ?? 'Video'} />
        {data.caption ? <p className="mt-3 text-sm text-muted">{data.caption}</p> : null}
      </div>
    </Section>
  );
}

async function ContactFormBlock({ data }: { data: BlockData<'CONTACT_FORM'> }) {
  const form = await getForm(data.formKey);
  if (!form) return null;
  return (
    <Section>
      <div className="grid gap-10 md:grid-cols-[1fr_1.6fr] md:gap-16">
        <div>
          <h2 className="font-display text-3xl font-medium">{data.heading ?? form.title}</h2>
          {data.intro ? <p className="mt-4 leading-relaxed text-muted">{data.intro}</p> : null}
        </div>
        <ContactForm formKey={form.key} showCompany={form.key === 'corporate-training'} />
      </div>
    </Section>
  );
}

async function PostList({ data }: { data: BlockData<'POST_LIST'> }) {
  const posts = await getPosts({ pageSize: Number(data.limit), category: data.categorySlug });
  if (!posts.data.length) return null;
  return (
    <Section>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-3xl font-medium md:text-4xl">{data.heading ?? 'Yazılar'}</h2>
        <Link href="/blog" className="text-sm font-medium underline underline-offset-4">
          Tüm yazılar
        </Link>
      </div>
      <div className="grid gap-8 md:grid-cols-3">
        {posts.data.map((p) => (
          <PostCard key={p.slug} post={p} />
        ))}
      </div>
    </Section>
  );
}

/** Structured data; `<` is escaped so content can't close the script element. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
