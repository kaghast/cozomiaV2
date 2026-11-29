import { describe, expect, it } from 'vitest';
import { BLOCK_DESCRIPTORS, BLOCK_SCHEMAS, BLOCK_TYPES, blockInputSchema, parseVideoUrl } from './blocks.js';
import { formSubmissionSchema, pageUpsertSchema, redirectUpsertSchema, slugify } from './cms.js';
import { readingMinutes, richTextExcerpt, richTextSchema } from './rich-text.js';

describe('slugify', () => {
  it('transliterates Turkish characters', () => {
    expect(slugify('Kurumsal Eğitim & Danışmanlık')).toBe('kurumsal-egitim-danismanlik');
    expect(slugify('  İletişim  ')).toBe('iletisim');
    expect(slugify('Şöyle Çok Güzel Ürün')).toBe('soyle-cok-guzel-urun');
  });
});

describe('rich text allow-list', () => {
  it('accepts a normal document', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Merhaba', marks: [{ type: 'link', attrs: { href: 'https://cozomia.com' } }] }] }] };
    expect(richTextSchema.safeParse(doc).success).toBe(true);
    expect(readingMinutes(doc as never)).toBe(1);
  });
  it('rejects unknown nodes and javascript: links', () => {
    expect(richTextSchema.safeParse({ type: 'doc', content: [{ type: 'iframe' }] }).success).toBe(false);
    const xss = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] };
    expect(richTextSchema.safeParse(xss).success).toBe(false);
  });
});

describe('blocks', () => {
  it('has a descriptor with valid defaults for every block type (except media-required ones)', () => {
    expect(BLOCK_DESCRIPTORS.map((d) => d.type).sort()).toEqual([...BLOCK_TYPES].sort());
    for (const d of BLOCK_DESCRIPTORS) {
      if (['TEXT_IMAGE', 'GALLERY', 'VIDEO', 'PROGRAM_SPOTLIGHT'].includes(d.type)) continue; // need media/url/programme from the editor
      expect(BLOCK_SCHEMAS[d.type].safeParse(d.defaults).success, d.type).toBe(true);
    }
  });
  it('accepts section chrome and keeps old block data valid', () => {
    // Blocks saved before the section fields existed still parse (defaults fill in).
    const old = BLOCK_SCHEMAS.FAQ.parse({ heading: 'SSS', items: [{ question: 'S', answer: 'C' }] });
    expect(old.background).toBe('plain');
    const ok = BLOCK_SCHEMAS.METHOD.safeParse({ eyebrow: 'Metodoloji', background: 'wash', anchor: 'metodoloji', items: [{ word: 'Anlayın' }] });
    expect(ok.success).toBe(true);
    expect(BLOCK_SCHEMAS.METHOD.safeParse({ anchor: 'Bad Anchor!', items: [{ word: 'x' }] }).success).toBe(false);
    expect(BLOCK_SCHEMAS.FEATURE_CARDS.parse({ items: [{ title: 'Kart' }] }).items[0]).toMatchObject({ tone: 'light', span: 'auto' });
  });
  it('validates block data by type and reports nested paths', () => {
    const bad = blockInputSchema.safeParse({ type: 'CTA', data: { heading: '', cta: { label: 'x', href: 'javascript:x' } } });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path.join('.'))).toEqual(expect.arrayContaining(['data.heading', 'data.cta.href']));
  });
  it('recognizes only YouTube/Vimeo URLs', () => {
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' });
    expect(parseVideoUrl('https://vimeo.com/76979871')).toEqual({ provider: 'vimeo', id: '76979871' });
    expect(parseVideoUrl('https://evil.example/video')).toBeNull();
  });
  it('limits blocks per page', () => {
    const blocks = Array.from({ length: 61 }, () => ({ type: 'CTA', data: { heading: 'a', cta: { label: 'b', href: '/c' } } }));
    expect(pageUpsertSchema.safeParse({ title: 't', slug: 't', blocks }).success).toBe(false);
  });
});

describe('forms and redirects', () => {
  it('requires privacy acknowledgement and a real message', () => {
    expect(formSubmissionSchema.safeParse({ name: 'Ali', email: 'a@b.co', message: 'kısa', privacyAck: true }).success).toBe(false);
    expect(formSubmissionSchema.safeParse({ name: 'Ali', email: 'a@b.co', message: 'yeterince uzun mesaj', privacyAck: true, phone: '0532 682 07 17' }).success).toBe(true);
  });
  it('rejects open redirects to other protocols and self-loops', () => {
    expect(redirectUpsertSchema.safeParse({ fromPath: '/a', toPath: '//evil.com' }).success).toBe(false);
    expect(redirectUpsertSchema.safeParse({ fromPath: '/a', toPath: '/a' }).success).toBe(false);
    expect(redirectUpsertSchema.safeParse({ fromPath: '/eski', toPath: '/yeni' }).success).toBe(true);
  });
});

describe('richTextExcerpt', () => {
  it('uses leading paragraphs only and cuts at a word boundary', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Birinci paragraf burada. ' + 'kelime '.repeat(60) }] },
        { type: 'heading', content: [{ type: 'text', text: 'Başlık' }] },
      ],
    };
    const out = richTextExcerpt(doc as never, 80);
    expect(out.endsWith('…')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(81);
    expect(out).not.toContain('Başlık');
    expect(richTextExcerpt({ content: [{ type: 'heading', content: [{ type: 'text', text: 'X' }] }] } as never)).toBe('');
  });
});
