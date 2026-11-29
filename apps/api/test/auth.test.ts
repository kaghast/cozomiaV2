import { COOKIES } from '@cozomia/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cookieHeader,
  cookiesFrom,
  createHarness,
  createUser,
  type Harness,
  mobileLogin,
  PASSWORD,
  tokenFromMail,
  webLogin,
} from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  h.mail.outbox.length = 0;
});

const registration = (email: string) => ({
  firstName: 'Ayşe',
  lastName: 'Yılmaz',
  email,
  password: PASSWORD,
  phone: '0532 682 07 17',
  acceptPrivacyNotice: true,
});

describe('Scenario 1 — registration', () => {
  it('registers, records consent, requires e-mail verification, then allows login', async () => {
    const email = 'ayse@example.com';
    await h.http().post('/api/v1/auth/register').send(registration(email)).expect(202);
    await h.jobs.drain();

    const user = await h.prisma.user.findFirstOrThrow({ where: { email }, include: { roles: { include: { role: true } } } });
    expect(user.status).toBe('PENDING');
    expect(user.passwordHash).not.toContain(PASSWORD);
    expect(user.roles.map((r) => r.role.key)).toEqual(['STUDENT']);
    const consents = await h.prisma.consentRecord.findMany({ where: { userId: user.id } });
    expect(consents.map((c) => [c.purpose, c.granted]).sort()).toEqual([
      ['COMMUNICATION_EMAIL', false],
      ['PRIVACY_NOTICE_ACK', true],
    ]);
    expect(await h.prisma.outboxEvent.count({ where: { type: 'identity.user.registered', aggregateId: user.id } })).toBe(1);

    const blocked = await h.http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(403);
    expect(blocked.body.code).toBe('EMAIL_NOT_VERIFIED');

    const token = tokenFromMail(h, email);
    await h.http().post('/api/v1/auth/verify-email').send({ token }).expect(200);
    // Single-use link.
    const reused = await h.http().post('/api/v1/auth/verify-email').send({ token }).expect(400);
    expect(reused.body.code).toBe('TOKEN_INVALID');

    await h.http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
  });

  it('does not reveal existing accounts and sends the owner a notice instead', async () => {
    await createUser(h, 'existing@example.com');
    const res = await h.http().post('/api/v1/auth/register').send(registration('Existing@Example.com')).expect(202);
    expect(res.body).toEqual({ data: { status: 'accepted' } });
    await h.jobs.drain();
    expect(h.mail.outbox.at(-1)?.subject).toContain('zaten bir hesabınız var');
    expect(await h.prisma.user.count({ where: { email: 'existing@example.com' } })).toBe(1);
  });

  it('rejects invalid input with field errors (problem+json)', async () => {
    const res = await h.http().post('/api/v1/auth/register').send({ email: 'x' }).expect(422);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.errors.map((e: { path: string }) => e.path)).toEqual(
      expect.arrayContaining(['email', 'password', 'firstName', 'acceptPrivacyNotice']),
    );
  });
});

describe('Scenario 2 — login and logout', () => {
  it('web login sets HttpOnly cookies; /me works; logout revokes the session', async () => {
    await createUser(h, 'web@example.com');
    const { jar, csrf, cookie } = await webLogin(h, 'web@example.com');
    expect(jar[COOKIES.access]).toBeTruthy();
    expect(jar[COOKIES.refresh]).toBeTruthy();

    const me = await h.http().get('/api/v1/me').set('cookie', cookie).expect(200);
    expect(me.body.data.email).toBe('web@example.com');
    expect(me.body.data.roles).toEqual(['STUDENT']);

    // CSRF is enforced for cookie-authenticated mutations.
    const noCsrf = await h.http().post('/api/v1/auth/logout').set('cookie', cookie).send({}).expect(403);
    expect(noCsrf.body.code).toBe('CSRF_FAILED');

    await h.http().post('/api/v1/auth/logout').set('cookie', cookie).set('x-csrf-token', csrf).send({}).expect(200);
    // The (still unexpired) access token no longer works because its session family is revoked.
    await h.http().get('/api/v1/me').set('cookie', cookie).expect(401);
  });

  it('rejects wrong passwords and unknown users identically', async () => {
    await createUser(h, 'known@example.com');
    const a = await h.http().post('/api/v1/auth/login').send({ email: 'known@example.com', password: 'yanlisParola1' }).expect(401);
    const b = await h.http().post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'yanlisParola1' }).expect(401);
    expect(a.body.code).toBe('INVALID_CREDENTIALS');
    expect(b.body.title).toBe(a.body.title);
  });

  it('mobile login returns tokens in the body and accepts bearer auth', async () => {
    await createUser(h, 'mobile@example.com');
    const t = await mobileLogin(h, 'mobile@example.com');
    await h.http().get('/api/v1/me').set('authorization', `Bearer ${t.accessToken}`).expect(200);
  });

  it('suspended users cannot log in', async () => {
    const u = await createUser(h, 'suspended@example.com');
    await h.prisma.user.update({ where: { id: u.id }, data: { status: 'SUSPENDED' } });
    const res = await h.http().post('/api/v1/auth/login').send({ email: 'suspended@example.com', password: PASSWORD }).expect(403);
    expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('Refresh token rotation', () => {
  it('rotates on use and revokes the whole family when an old token is replayed', async () => {
    await createUser(h, 'rotate@example.com');
    const first = await mobileLogin(h, 'rotate@example.com');

    const r1 = await h.http().post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: first.refreshToken }).expect(200);
    const second = r1.body.data as { refreshToken: string; accessToken: string };
    expect(second.refreshToken).not.toBe(first.refreshToken);

    // Simulate an attacker replaying the first token after the grace window.
    await h.prisma.session.updateMany({
      where: { rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });
    const replay = await h.http().post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: first.refreshToken }).expect(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');

    // The legitimate (newer) token is revoked as well.
    await h.http().post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: second.refreshToken }).expect(401);
    await h.http().get('/api/v1/me').set('authorization', `Bearer ${second.accessToken}`).expect(401);
  });

  it('web refresh uses the cookie and requires the CSRF header', async () => {
    await createUser(h, 'webrefresh@example.com');
    const { csrf, jar } = await webLogin(h, 'webrefresh@example.com');
    const cookie = cookieHeader(jar);
    await h.http().post('/api/v1/auth/refresh').set('cookie', cookie).send({}).expect(403);
    const res = await h.http().post('/api/v1/auth/refresh').set('cookie', cookie).set('x-csrf-token', csrf).send({}).expect(200);
    expect(cookiesFrom(res)[COOKIES.refresh]).not.toBe(jar[COOKIES.refresh]);
  });
});

describe('Password reset', () => {
  it('resets via e-mailed single-use link and signs out all sessions', async () => {
    await createUser(h, 'forgot@example.com');
    const session = await mobileLogin(h, 'forgot@example.com');

    await h.http().post('/api/v1/auth/password/forgot').send({ email: 'forgot@example.com' }).expect(202);
    await h.http().post('/api/v1/auth/password/forgot').send({ email: 'unknown@example.com' }).expect(202);
    await h.jobs.drain();
    const token = tokenFromMail(h, 'forgot@example.com');

    await h.http().post('/api/v1/auth/password/reset').send({ token, password: 'yepyeniParola42' }).expect(200);
    await h.http().get('/api/v1/me').set('authorization', `Bearer ${session.accessToken}`).expect(401);
    await h.http().post('/api/v1/auth/login').send({ email: 'forgot@example.com', password: PASSWORD }).expect(401);
    await h.http().post('/api/v1/auth/login').send({ email: 'forgot@example.com', password: 'yepyeniParola42' }).expect(200);

    const audit = await h.prisma.auditLog.findFirst({ where: { action: 'auth.password.reset' } });
    expect(audit).toBeTruthy();
  });

  it('lets a seeded passwordless admin set a password through reset', async () => {
    const admin = await h.prisma.user.create({
      data: { email: 'seedadmin@example.com', status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
    await h.http().post('/api/v1/auth/login').send({ email: admin.email, password: 'herhangiBir1' }).expect(401);
    await h.http().post('/api/v1/auth/password/forgot').send({ email: admin.email }).expect(202);
    await h.jobs.drain();
    await h.http().post('/api/v1/auth/password/reset').send({ token: tokenFromMail(h, admin.email), password: 'yoneticiParola9' }).expect(200);
    await h.http().post('/api/v1/auth/login').send({ email: admin.email, password: 'yoneticiParola9' }).expect(200);
  });
});

describe('Rate limiting', () => {
  it('throttles repeated login attempts from one IP with 429 problem+json', async () => {
    const previous = process.env.AUTH_RATE_LIMIT;
    process.env.AUTH_RATE_LIMIT = '3';
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await h.http().post('/api/v1/auth/login').set('x-forwarded-for', '203.0.113.9').send({ email: 'brute@example.com', password: 'yanlisParola1' });
        statuses.push(res.status);
        if (res.status === 429) expect(res.body.code).toBe('RATE_LIMITED');
      }
      expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
    } finally {
      process.env.AUTH_RATE_LIMIT = previous;
    }
  });
});
