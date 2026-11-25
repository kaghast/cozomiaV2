import { z } from 'zod';

/**
 * Rich text = TipTap/ProseMirror JSON restricted to an allow-list of nodes and marks.
 * Stored as structured JSON (never HTML) and rendered node-by-node on the public site,
 * so content can't carry scripts, iframes, inline event handlers or styles (SECURITY.md T7).
 */

export const RICH_NODE_TYPES = [
  'doc',
  'paragraph',
  'heading',
  'text',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'hardBreak',
  'horizontalRule',
] as const;

export const RICH_MARK_TYPES = ['bold', 'italic', 'underline', 'strike', 'code', 'link'] as const;

/** http(s), mailto, tel, or a site-relative path. Rejects javascript:, data: etc. */
export const safeHrefSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(v), 'Bağlantı http(s)://, mailto:, tel: veya / ile başlamalı.');

const markSchema = z.object({
  type: z.enum(RICH_MARK_TYPES),
  attrs: z.object({ href: safeHrefSchema.optional() }).catchall(z.unknown()).optional(),
});

export interface RichNode {
  type: (typeof RICH_NODE_TYPES)[number];
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  text?: string;
  marks?: z.infer<typeof markSchema>[];
}

const nodeSchema: z.ZodType<RichNode> = z.lazy(() =>
  z.object({
    type: z.enum(RICH_NODE_TYPES),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(nodeSchema).max(2000).optional(),
    text: z.string().max(20_000).optional(),
    marks: z.array(markSchema).max(10).optional(),
  }),
);

export const richTextSchema = z
  .object({ type: z.literal('doc'), content: z.array(nodeSchema).max(2000).default([]) })
  .refine((doc) => JSON.stringify(doc).length <= 400_000, 'İçerik çok uzun.');

export type RichTextDoc = z.infer<typeof richTextSchema>;

export const emptyRichText = (): RichTextDoc => ({ type: 'doc', content: [] });

/** Plain text of a document (excerpts, reading time, search). */
export function richTextToPlain(doc: { content?: RichNode[] } | null | undefined): string {
  const out: string[] = [];
  const walk = (n: RichNode) => {
    if (n.text) out.push(n.text);
    n.content?.forEach(walk);
    if (['paragraph', 'heading', 'listItem', 'blockquote'].includes(n.type)) out.push('\n');
  };
  doc?.content?.forEach(walk);
  return out.join('').replace(/\n{2,}/g, '\n').trim();
}

/** ~200 words per minute, minimum 1. */
export function readingMinutes(doc: { content?: RichNode[] }): number {
  const words = richTextToPlain(doc).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/**
 * Automatic excerpt: text of the leading paragraphs only (no headings/lists), cut at a word
 * boundary with an ellipsis.
 */
export function richTextExcerpt(doc: { content?: RichNode[] } | null | undefined, max = 220): string {
  const paras: string[] = [];
  for (const n of doc?.content ?? []) {
    if (n.type !== 'paragraph') {
      if (paras.length) break;
      continue;
    }
    paras.push(richTextToPlain({ content: [n] }));
    if (paras.join(' ').length >= max) break;
  }
  const text = paras.join(' ').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : max).replace(/[,.;:]$/, '')}…`;
}
