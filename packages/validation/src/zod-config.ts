import { z } from 'zod';

/**
 * In the browser, Zod would probe `new Function('')` to decide whether it can JIT-compile object
 * parsers. The site's CSP forbids eval, so the probe is blocked and reported as a CSP violation on
 * every page (Lighthouse “issues logged”). Run jitless there; the server keeps the fast path.
 */
if (typeof (globalThis as { window?: unknown }).window !== 'undefined') z.config({ jitless: true });
