import { COOKIES } from '@cozomia/shared';
import { type CookieOptions, type Response } from 'express';
import { type AppConfig } from '../../config/env.js';
import { randomToken } from '../../common/security/crypto.js';
import { type IssuedTokens } from './auth.service.js';

/**
 * Refresh cookie path is '/' so the web app's proxy can refresh expired sessions during
 * server-side navigation. It stays HttpOnly + SameSite=Lax (+ Secure in production).
 */
export const REFRESH_COOKIE_PATH = '/';

function base(config: AppConfig): CookieOptions {
  return {
    secure: config.cookieSecure,
    sameSite: 'lax',
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
  };
}

export function setAuthCookies(res: Response, config: AppConfig, tokens: IssuedTokens): void {
  const b = base(config);
  res.cookie(COOKIES.access, tokens.accessToken, { ...b, httpOnly: true, path: '/', expires: tokens.accessTokenExpiresAt });
  res.cookie(COOKIES.refresh, tokens.refreshToken, {
    ...b,
    httpOnly: true,
    path: REFRESH_COOKIE_PATH,
    expires: tokens.refreshTokenExpiresAt,
  });
  // Double-submit CSRF token: readable by the web app, echoed in the x-csrf-token header.
  res.cookie(COOKIES.csrf, randomToken(24), { ...b, httpOnly: false, path: '/', expires: tokens.refreshTokenExpiresAt });
}

export function clearAuthCookies(res: Response, config: AppConfig): void {
  const b = base(config);
  res.clearCookie(COOKIES.access, { ...b, path: '/' });
  res.clearCookie(COOKIES.refresh, { ...b, path: REFRESH_COOKIE_PATH });
  res.clearCookie(COOKIES.csrf, { ...b, path: '/' });
}
