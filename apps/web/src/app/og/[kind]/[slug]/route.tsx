import { ImageResponse } from 'next/og';
import { getCollectionEntry, getPage, getSite } from '@/lib/cms';
import { getProgram } from '@/lib/commerce';

export const revalidate = 300;

/** Product pages built in code (ADR-050). */
const LABS_PAGES: Record<string, { title: string; summary: string }> = {
  personaloop: { title: 'PersonaLoop', summary: 'Persona oluşturun. İnsanları simüle edin. Davranışı anlayın.' },
};

const KINDS: Record<string, { label: string; load: (slug: string) => Promise<{ title: string; summary?: string | null } | null> }> = {
  sayfa: { label: '', load: async (s) => (await getPage(s)) },
  labs: { label: 'Cozomia Labs', load: async (s) => LABS_PAGES[s] ?? null },
  egitim: { label: 'Eğitim', load: async (s) => (await getProgram(s)) },
  proje: { label: 'Proje', load: async (s) => (await getCollectionEntry('PROJECT', s)) },
  etkinlik: { label: 'Etkinlik', load: async (s) => (await getCollectionEntry('EVENT', s)) },
};

/**
 * Generated Open Graph card (1200×630) for content without its own share image. The text is
 * read from the published content by slug — the URL cannot inject arbitrary text.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; slug: string }> }) {
  const { kind, slug } = await params;
  const k = KINDS[kind];
  if (!k || !/^[a-z0-9-]{1,200}$/.test(slug)) return new Response('Not found', { status: 404 });
  const [site, item] = await Promise.all([getSite(), k.load(slug).catch(() => null)]);
  if (!item) return new Response('Not found', { status: 404 });
  const title = item.title.length > 110 ? `${item.title.slice(0, 107)}…` : item.title;

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '72px 80px', background: '#f6f5f1', color: '#1c1c1c' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 30 }}>
          <span style={{ fontWeight: 700 }}>{site.settings.siteName}</span>
          {k.label ? <span style={{ color: '#6b6b6b' }}>· {k.label}</span> : null}
        </div>
        <div style={{ display: 'flex', fontSize: title.length > 60 ? 64 : 80, lineHeight: 1.1, letterSpacing: -1.5, maxWidth: 1000 }}>{title}</div>
        <div style={{ display: 'flex', height: 10, width: 160, background: '#4f46e5', borderRadius: 5 }} />
      </div>
    ),
    { width: 1200, height: 630, headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } },
  );
}
