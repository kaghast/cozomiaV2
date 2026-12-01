import { createHash, createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { decodeJwt } from 'jose';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { randomToken, safeEqual } from '../../common/security/crypto.js';

export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
/** How long the visitor may spend on Google's pages before the round trip expires. */
export const OAUTH_STATE_TTL_MS = 10 * 60_000;

/** What the browser keeps (signed, HttpOnly cookie) between leaving for Google and coming back. */
export interface OAuthState {
  state: string;
  nonce: string;
  verifier: string;
  /** Same-site relative path to open after login, or null for the default landing page. */
  next: string | null;
  /** Expiry, epoch ms. */
  exp: number;
}

export interface GoogleProfile {
  subject: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
}

/** Failure reasons the web login page explains (`/giris?hata=google-<reason>`). */
export type GoogleFailure = 'cancelled' | 'expired' | 'failed' | 'unverified';

export class GoogleAuthError extends Error {
  constructor(readonly reason: GoogleFailure, message: string) {
    super(message);
  }
}

/** Only same-site relative paths are accepted as redirect targets (no open redirect). */
export function safeNext(next: unknown): string | null {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && next.length <= 512 ? next : null;
}

/**
 * "Sign in with Google" — OpenID Connect authorization code flow with PKCE (ADR-053).
 * The id_token comes straight from Google's token endpoint over TLS in exchange for our client
 * secret, so its issuer is established by TLS (OIDC Core §3.1.3.7); audience, issuer, expiry and
 * nonce are still checked.
 */
@Injectable()
export class GoogleOAuthService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get enabled(): boolean {
    return Boolean(this.config.GOOGLE_CLIENT_ID && this.config.GOOGLE_CLIENT_SECRET);
  }

  get redirectUri(): string {
    return `${this.config.API_PUBLIC_URL.replace(/\/$/, '')}/api/v1/auth/oauth/google/callback`;
  }

  /** A fresh round trip: Google's consent URL plus the state to keep in the browser. */
  begin(next: string | null): { url: string; state: OAuthState } {
    const state: OAuthState = { state: randomToken(24), nonce: randomToken(24), verifier: randomToken(48), next, exp: Date.now() + OAUTH_STATE_TTL_MS };
    const url = new URL(GOOGLE_AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: this.config.GOOGLE_CLIENT_ID!,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: state.state,
      nonce: state.nonce,
      code_challenge: createHash('sha256').update(state.verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return { url: url.toString(), state };
  }

  /** Signed with JWT_SECRET so a cookie planted from a sibling subdomain cannot steer the flow. */
  sealState(state: OAuthState): string {
    const body = Buffer.from(JSON.stringify(state)).toString('base64url');
    return `${body}.${this.mac(body)}`;
  }

  openState(raw: string | undefined): OAuthState | null {
    if (!raw) return null;
    const [body, mac] = raw.split('.');
    if (!body || !mac || !safeEqual(mac, this.mac(body))) return null;
    try {
      const state = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OAuthState;
      return state.exp > Date.now() ? state : null;
    } catch {
      return null;
    }
  }

  /** Exchanges the authorization code and returns the verified Google profile. */
  async complete(code: string, state: OAuthState): Promise<GoogleProfile> {
    let res: Response;
    try {
      res = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          code,
          client_id: this.config.GOOGLE_CLIENT_ID!,
          client_secret: this.config.GOOGLE_CLIENT_SECRET!,
          redirect_uri: this.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: state.verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new GoogleAuthError('failed', 'Google token endpoint unreachable');
    }
    if (!res.ok) throw new GoogleAuthError('failed', `Google token exchange failed (${res.status})`);
    const body = (await res.json().catch(() => ({}))) as { id_token?: string };
    if (!body.id_token) throw new GoogleAuthError('failed', 'Google response without id_token');

    let claims: Record<string, unknown>;
    try {
      claims = decodeJwt(body.id_token);
    } catch {
      throw new GoogleAuthError('failed', 'Malformed id_token');
    }
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!GOOGLE_ISSUERS.has(String(claims.iss)) || !aud.includes(this.config.GOOGLE_CLIENT_ID)) throw new GoogleAuthError('failed', 'id_token issuer/audience mismatch');
    if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() - 60_000) throw new GoogleAuthError('failed', 'id_token expired');
    if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, state.nonce)) throw new GoogleAuthError('failed', 'id_token nonce mismatch');
    if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') throw new GoogleAuthError('failed', 'id_token without subject/email');

    const name = typeof claims.name === 'string' ? claims.name.trim() : '';
    const given = typeof claims.given_name === 'string' ? claims.given_name.trim() : '';
    const family = typeof claims.family_name === 'string' ? claims.family_name.trim() : '';
    const [first, ...rest] = name.split(/\s+/);
    return {
      subject: claims.sub,
      email: claims.email.trim().toLowerCase(),
      emailVerified: claims.email_verified === true || claims.email_verified === 'true',
      firstName: (given || first || claims.email.split('@')[0]!).slice(0, 80),
      lastName: (family || rest.join(' ')).slice(0, 80),
    };
  }

  private mac(body: string): string {
    return createHmac('sha256', this.config.JWT_SECRET).update(`oauth-state:${body}`).digest('base64url');
  }
}
