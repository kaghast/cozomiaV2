import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { type Request } from 'express';
import { safeEqual } from '../security/crypto.js';

export const INTERNAL_TOKEN_HEADER = 'x-internal-token';

/**
 * Rate-limits by client IP. Server-side requests from the web app all originate from the web
 * container, so they would share one bucket; when such a request carries the shared
 * INTERNAL_API_TOKEN, the visitor IP it forwards in x-forwarded-for is used instead.
 * Untrusted callers cannot spoof x-forwarded-for this way.
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    return clientIp(req as unknown as Request);
  }
}

export function clientIp(req: Request): string {
  const secret = process.env.INTERNAL_API_TOKEN;
  const presented = req.headers[INTERNAL_TOKEN_HEADER];
  if (secret && secret.length >= 32 && typeof presented === 'string' && safeEqual(presented, secret)) {
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip ?? 'unknown';
}
