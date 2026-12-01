import { COOKIES } from '@cozomia/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GOOGLE_TOKEN_URL } from '../src/modules/identity/google-oauth.service.js';
import { cookieHeader, cookiesFrom, createHarness, createUser, type Harness, PASSWORD } from './harness.js';

/*
 * "Sign in with Google" (ADR-053). Google's token endpoint is stubbed; everything else — state
 * cookie, PKCE, account creation/linking, session cookies, redirects — runs for real.
 */

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
let h: Harness;
let claims: Record<string, unknown> = {};
let tokenStatus = 200;
const realFetch = globalThis.fetch;

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (c: Record<string, unknown>) => `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(c)}.c2ln`;

beforeAll(async () => {
  h = await createHarness({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: 'test-secret', API_PUBLIC_URL: 'http://localhost:4000' });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) !== GOOGLE_TOKEN_URL) return realFetch(input, init);
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('code_verifier')).toBeTruthy();
    expect(body.get('redirect_uri')).toBe('http://localhost:4000/api/v1/auth/oauth/google/callback');
    if (tokenStatus !== 200) return new Response('{"error":"invalid_grant"}', { status: tokenStatus });
    return Response.json({ access_token: 'x', id_token: idToken(claims) });
  });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await h.close();
});
beforeEach(() => {
  tokenStatus = 200;
});

/** Starts the round trip and returns what the browser would carry back from Google. */
async function start(next?: string) {
  const res = await h.http().get(`/api/v1/auth/oauth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`).expect(302);
  const url = new URL(res.headers.location as string);
  expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
  const jar = cookiesFrom(res);
  expect(jar[COOKIES.oauth]).toBeTruthy();
  return { state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, cookie: cookieHeader({ [COOKIES.oauth]: jar[COOKIES.oauth]! }) };
}

async function signIn(profile: Record<string, unknown>, next?: string) {
  const s = await start(next);
  claims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 300, nonce: s.nonce, email_verified: true, ...profile };
  const res = await h.http().get(`/api/v1/auth/oauth/google/callback?code=abc&state=${s.state}`).set('cookie', s.cookie).expect(302);
  return { location: new URL(res.headers.location as string), cookies: cookiesFrom(res) };
}

describe('Sign in with Google', () => {
  it('advertises the provider', async () => {
    const res = await h.http().get('/api/v1/auth/oauth/providers').expect(200);
    expect(res.body.data).toEqual({ google: true });
  });

  it('signs up a new user (active, verified, no password), then logs the same user in', async () => {
    const first = await signIn({ sub: 'g-1', email: 'Yeni@Gmail.com', given_name: 'Elif', family_name: 'Kaya' }, '/egitimler');
    expect(first.location.toString()).toBe('http://localhost:3000/giris/devam?next=%2Fegitimler&yeni=1');
    expect(first.cookies[COOKIES.access]).toBeTruthy();
    expect(first.cookies[COOKIES.refresh]).toBeTruthy();
    expect(first.cookies[COOKIES.oauth]).toBe(''); // state cookie cleared

    const user = await h.prisma.user.findFirstOrThrow({ where: { email: 'yeni@gmail.com' }, include: { profile: true, oauthAccounts: true, roles: { include: { role: true } } } });
    expect(user.status).toBe('ACTIVE');
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.passwordHash).toBeNull();
    expect([user.profile?.firstName, user.profile?.lastName]).toEqual(['Elif', 'Kaya']);
    expect(user.oauthAccounts.map((a) => [a.provider, a.providerAccountId])).toEqual([['google', 'g-1']]);
    expect(user.roles.map((r) => r.role.key)).toEqual(['STUDENT']);
    const consents = await h.prisma.consentRecord.findMany({ where: { userId: user.id } });
    expect(consents.map((c) => [c.purpose, c.granted]).sort()).toEqual([
      ['COMMUNICATION_EMAIL', false],
      ['PRIVACY_NOTICE_ACK', true],
    ]);

    const me = await h.http().get('/api/v1/me').set('cookie', cookieHeader({ [COOKIES.access]: first.cookies[COOKIES.access]! })).expect(200);
    expect(me.body.data.email).toBe('yeni@gmail.com');

    const again = await signIn({ sub: 'g-1', email: 'yeni@gmail.com' });
    expect(again.location.toString()).toBe('http://localhost:3000/giris/devam');
    expect(await h.prisma.user.count({ where: { email: 'yeni@gmail.com' } })).toBe(1);
  });

  it('links to an existing verified account and keeps its password', async () => {
    const existing = await createUser(h, 'mevcut@example.com');
    const res = await signIn({ sub: 'g-2', email: 'mevcut@example.com' });
    expect(res.location.pathname).toBe('/giris/devam');
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: existing.id }, include: { oauthAccounts: true } });
    expect(user.passwordHash).toBe(existing.passwordHash);
    expect(user.oauthAccounts).toHaveLength(1);
    await h.http().post('/api/v1/auth/login').send({ email: 'mevcut@example.com', password: PASSWORD }).expect(200);
  });

  it('takes over an unverified sign-up: activates it, drops its password (pre-hijacking defence)', async () => {
    await h.http().post('/api/v1/auth/register').send({ firstName: 'Biri', lastName: 'Başkası', email: 'kurban@gmail.com', password: PASSWORD, phone: '0532 682 07 17', acceptPrivacyNotice: true }).expect(202);
    const res = await signIn({ sub: 'g-3', email: 'kurban@gmail.com' });
    expect(res.location.pathname).toBe('/giris/devam');
    const user = await h.prisma.user.findFirstOrThrow({ where: { email: 'kurban@gmail.com' } });
    expect(user.status).toBe('ACTIVE');
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.passwordHash).toBeNull();
    expect(await h.prisma.verificationToken.count({ where: { userId: user.id, usedAt: null } })).toBe(0);
    await h.http().post('/api/v1/auth/login').send({ email: 'kurban@gmail.com', password: PASSWORD }).expect(401);
  });

  it('asks for the second step when two-step verification is on', async () => {
    const user = await createUser(h, 'mfa@example.com');
    await h.prisma.userMfa.create({ data: { userId: user.id, secret: 'x', enabledAt: new Date() } });
    const res = await signIn({ sub: 'g-4', email: 'mfa@example.com' }, '/hesabim');
    expect(res.location.pathname).toBe('/giris');
    expect(res.location.searchParams.get('next')).toBe('/hesabim');
    expect(res.location.hash).toMatch(/^#mfa=.+/);
    expect(res.cookies[COOKIES.access]).toBeUndefined();
  });

  it('refuses unverified Google e-mails, suspended accounts, and open redirects', async () => {
    const unverified = await signIn({ sub: 'g-5', email: 'dogrulanmamis@example.com', email_verified: false });
    expect(unverified.location.searchParams.get('hata')).toBe('google-unverified');
    expect(await h.prisma.user.count({ where: { email: 'dogrulanmamis@example.com' } })).toBe(0);

    const s = await createUser(h, 'askida@example.com');
    await h.prisma.user.update({ where: { id: s.id }, data: { status: 'SUSPENDED' } });
    const suspended = await signIn({ sub: 'g-6', email: 'askida@example.com' });
    expect(suspended.location.searchParams.get('hata')).toBe('google-suspended');
    expect(suspended.cookies[COOKIES.access]).toBeUndefined();

    const evil = await signIn({ sub: 'g-1', email: 'yeni@gmail.com' }, '//evil.example.com');
    expect(evil.location.toString()).toBe('http://localhost:3000/giris/devam');
  });

  it('rejects a callback without the matching state cookie, a wrong nonce, a cancelled consent, and a failed exchange', async () => {
    const s = await start();
    const noCookie = await h.http().get(`/api/v1/auth/oauth/google/callback?code=abc&state=${s.state}`).expect(302);
    expect(new URL(noCookie.headers.location as string).searchParams.get('hata')).toBe('google-expired');

    const forged = await h.http().get('/api/v1/auth/oauth/google/callback?code=abc&state=other').set('cookie', s.cookie).expect(302);
    expect(new URL(forged.headers.location as string).searchParams.get('hata')).toBe('google-expired');

    const tampered = cookieHeader({ [COOKIES.oauth]: `${Buffer.from(JSON.stringify({ state: 'x', nonce: 'n', verifier: 'v', next: null, exp: Date.now() + 60_000 })).toString('base64url')}.bad` });
    const t = await h.http().get('/api/v1/auth/oauth/google/callback?code=abc&state=x').set('cookie', tampered).expect(302);
    expect(new URL(t.headers.location as string).searchParams.get('hata')).toBe('google-expired');

    const s2 = await start();
    claims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 300, nonce: 'wrong', sub: 'g-9', email: 'nonce@example.com', email_verified: true };
    const badNonce = await h.http().get(`/api/v1/auth/oauth/google/callback?code=abc&state=${s2.state}`).set('cookie', s2.cookie).expect(302);
    expect(new URL(badNonce.headers.location as string).searchParams.get('hata')).toBe('google-failed');

    const s3 = await start();
    const cancelled = await h.http().get(`/api/v1/auth/oauth/google/callback?error=access_denied&state=${s3.state}`).set('cookie', s3.cookie).expect(302);
    expect(new URL(cancelled.headers.location as string).searchParams.get('hata')).toBe('google-cancelled');

    tokenStatus = 400;
    const s4 = await start();
    const failed = await h.http().get(`/api/v1/auth/oauth/google/callback?code=abc&state=${s4.state}`).set('cookie', s4.cookie).expect(302);
    expect(new URL(failed.headers.location as string).searchParams.get('hata')).toBe('google-failed');
    expect(await h.prisma.user.count({ where: { email: 'nonce@example.com' } })).toBe(0);
  });
});
