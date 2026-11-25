/** Public API base URL used by the browser. */
export const API_PUBLIC_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * API base URL for server-side requests. In Docker this is the internal service address
 * (http://api:4000) — never localhost, which would point at the web container itself.
 */
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? API_PUBLIC_URL;

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
