/**
 * Headers for web-server → API calls: the visitor's IP plus the shared secret that tells
 * the API to trust it (per-visitor rate limiting and session metadata). Server-only values.
 */
export function internalHeaders(incoming: Headers): Record<string, string> {
  const token = process.env.INTERNAL_API_TOKEN;
  const ip = incoming.get('x-forwarded-for')?.split(',')[0]?.trim() || incoming.get('x-real-ip') || '';
  return {
    ...(token ? { 'x-internal-token': token } : {}),
    ...(ip ? { 'x-forwarded-for': ip } : {}),
    'user-agent': incoming.get('user-agent') ?? 'cozomia-web',
  };
}
