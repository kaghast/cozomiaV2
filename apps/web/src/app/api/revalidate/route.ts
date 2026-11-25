import { revalidateTag } from 'next/cache';
import { timingSafeEqual } from 'node:crypto';

/**
 * Called by the API (background job) after content is published/changed. Authenticated with
 * the shared INTERNAL_API_TOKEN; never exposed to browsers.
 */
export async function POST(req: Request) {
  const expected = process.env.INTERNAL_API_TOKEN;
  const presented = req.headers.get('x-internal-token') ?? '';
  if (!expected || expected.length < 32 || presented.length !== expected.length || !timingSafeEqual(Buffer.from(presented), Buffer.from(expected))) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  revalidateTag('cms', { expire: 0 });
  return Response.json({ revalidated: true, at: new Date().toISOString() });
}
