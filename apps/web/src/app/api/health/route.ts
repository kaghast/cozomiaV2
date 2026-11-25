/** Container healthcheck for the web service (does not depend on the API being up). */
export function GET() {
  return Response.json({ status: 'ok' });
}
export const dynamic = 'force-dynamic';
