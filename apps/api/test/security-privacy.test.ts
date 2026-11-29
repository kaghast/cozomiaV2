import { COOKIES } from '@cozomia/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base32Encode, timeStep, totpAt, verifyTotp } from '../src/common/security/totp.js';
import { PrivacyRetention } from '../src/modules/privacy/retention.service.js';
import { cookieHeader, cookiesFrom, createHarness, createUser, type Harness, PASSWORD, webLogin } from './harness.js';

let h: Harness;
const api = (path: string) => `/api/v1${path}`;
type Who = { cookie: string; csrf: string };
const post = (who: Who, path: string) => h.http().post(api(path)).set('cookie', who.cookie).set('x-csrf-token', who.csrf);
const patch = (who: Who, path: string) => h.http().patch(api(path)).set('cookie', who.cookie).set('x-csrf-token', who.csrf);
const del = (who: Who, path: string) => h.http().delete(api(path)).set('cookie', who.cookie).set('x-csrf-token', who.csrf);
const get = (who: Who, path: string) => h.http().get(api(path)).set('cookie', who.cookie);
const login = (email: string, password = PASSWORD) => h.http().post(api('/auth/login')).send({ email, password });

beforeAll(async () => {
  h = await createHarness({ STAFF_MFA_REQUIRED: 'true' });
});
afterAll(async () => {
  await h.close();
});

describe('TOTP (RFC 6238)', () => {
  // RFC 6238 Appendix B, SHA-1 key "12345678901234567890" (last 6 digits of the 8-digit vectors).
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches the RFC test vectors', () => {
    expect(totpAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totpAt(secret, Math.floor(2000000000 / 30))).toBe('279037');
  });
  it('accepts ±1 step and refuses replays', () => {
    const now = 1111111109_000;
    const step = timeStep(now);
    expect(verifyTotp(secret, totpAt(secret, step - 1), { now })).toBe(step - 1);
    expect(verifyTotp(secret, totpAt(secret, step + 2), { now })).toBeNull();
    expect(verifyTotp(secret, totpAt(secret, step), { now, usedStep: step })).toBeNull();
  });
});

describe('staff two-step verification', () => {
  let secret = '';
  let recovery: string[] = [];

  it('blocks admin routes for a staff account without 2FA, but not the account pages', async () => {
    await createUser(h, 'mfa-admin@example.com', ['ADMIN']);
    const s = await webLogin(h, 'mfa-admin@example.com');
    const blocked = await get(s, '/admin/users').expect(403);
    expect(blocked.body.code).toBe('MFA_REQUIRED');
    const me = await get(s, '/me').expect(200);
    expect(me.body.data).toMatchObject({ isStaff: true, mfaEnabled: false, mfaSetupRequired: true });
    await get(s, '/me/mfa').expect(200);
    // Learners are never asked.
    await createUser(h, 'mfa-student@example.com');
    const st = await webLogin(h, 'mfa-student@example.com');
    expect((await get(st, '/me').expect(200)).body.data.mfaSetupRequired).toBe(false);
  });

  it('enrols with a QR secret; the first code turns it on, other sessions end', async () => {
    const s = await webLogin(h, 'mfa-admin@example.com');
    const other = await webLogin(h, 'mfa-admin@example.com');
    const setup = await post(s, '/me/mfa/setup').expect(200);
    expect(setup.body.data.qrSvg).toContain('<svg');
    expect(setup.body.data.otpauthUri).toMatch(/^otpauth:\/\/totp\/Cozomia%3Amfa-admin%40example\.com\?secret=/);
    secret = String(setup.body.data.secret).replace(/\s/g, '');
    const stored = await h.prisma.userMfa.findFirstOrThrow();
    expect(stored.secret).not.toContain(secret); // encrypted at rest

    const wrong = await post(s, '/me/mfa/enable').send({ code: '000000' }).expect(422);
    expect(wrong.body.code).toBe('MFA_INVALID');
    const ok = await post(s, '/me/mfa/enable').send({ code: totpAt(secret, timeStep()) }).expect(200);
    recovery = ok.body.data.recoveryCodes;
    expect(recovery).toHaveLength(10);
    expect(recovery[0]).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);

    await get(other, '/me').expect(401); // signed out elsewhere
    await get(s, '/admin/users').expect(200); // this session continues
    expect(h.mail.outbox.some((m) => m.to === 'mfa-admin@example.com' && m.subject.includes('açıldı'))).toBe(true);
  });

  it('login asks for the code; wrong codes count, the right one signs in, codes are single-use', async () => {
    const first = await login('mfa-admin@example.com').expect(200);
    expect(first.body.data.mfaRequired).toBe(true);
    expect(first.headers['set-cookie']).toBeUndefined(); // no session before the second factor
    const challengeToken = first.body.data.challengeToken as string;

    await h.http().post(api('/auth/login/mfa')).send({ challengeToken, code: '123456' }).expect(422);
    // The enable step used the current step; the next one is still inside the ±1 window.
    const code = totpAt(secret, timeStep() + 1);
    const ok = await h.http().post(api('/auth/login/mfa')).send({ challengeToken, code }).expect(200);
    const jar = cookiesFrom(ok);
    await h.http().get(api('/admin/users')).set('cookie', cookieHeader(jar)).expect(200);

    // Same challenge cannot be used again, and the same code is refused on a new challenge.
    await h.http().post(api('/auth/login/mfa')).send({ challengeToken, code }).expect(401);
    const again = await login('mfa-admin@example.com').expect(200);
    await h.http().post(api('/auth/login/mfa')).send({ challengeToken: again.body.data.challengeToken, code }).expect(422);
  });

  it('five wrong codes burn the challenge', async () => {
    const r = await login('mfa-admin@example.com').expect(200);
    const challengeToken = r.body.data.challengeToken as string;
    for (let i = 0; i < 4; i++) await h.http().post(api('/auth/login/mfa')).send({ challengeToken, code: '111111' }).expect(422);
    await h.http().post(api('/auth/login/mfa')).send({ challengeToken, code: '111111' }).expect(401);
    await h.prisma.userMfa.updateMany({ data: { lastUsedStep: null } });
    await h.http().post(api('/auth/login/mfa')).send({ challengeToken, code: totpAt(secret, timeStep()) }).expect(401);
  });

  it('a recovery code works once', async () => {
    const r1 = await login('mfa-admin@example.com').expect(200);
    await h.http().post(api('/auth/login/mfa')).send({ challengeToken: r1.body.data.challengeToken, recoveryCode: recovery[0]!.toUpperCase() }).expect(200);
    const r2 = await login('mfa-admin@example.com').expect(200);
    await h.http().post(api('/auth/login/mfa')).send({ challengeToken: r2.body.data.challengeToken, recoveryCode: recovery[0] }).expect(422);
    expect(await h.prisma.mfaRecoveryCode.count({ where: { usedAt: null } })).toBe(9);
  });

  it('an administrator resets a lost authenticator; super admins are protected', async () => {
    await createUser(h, 'mfa-super@example.com', ['SUPER_ADMIN']);
    await createUser(h, 'mfa-admin2@example.com', ['ADMIN']);
    const target = await h.prisma.user.findFirstOrThrow({ where: { email: 'mfa-admin@example.com' } });
    const superUser = await h.prisma.user.findFirstOrThrow({ where: { email: 'mfa-super@example.com' } });
    // Give the second admin 2FA directly so it may use admin routes.
    const s2secret = base32Encode(Buffer.from('another-secret-12345'));
    const { encryptField, dataKey } = await import('../src/common/security/crypto.js');
    await h.prisma.userMfa.create({ data: { userId: (await h.prisma.user.findFirstOrThrow({ where: { email: 'mfa-admin2@example.com' } })).id, secret: encryptField(s2secret, dataKey({ HASH_PEPPER: 'test-pepper-test-pepper' })), enabledAt: new Date() } });
    const r = await login('mfa-admin2@example.com').expect(200);
    const done = await h.http().post(api('/auth/login/mfa')).send({ challengeToken: r.body.data.challengeToken, code: totpAt(s2secret, timeStep()) }).expect(200);
    const jar = cookiesFrom(done);
    const admin2 = { cookie: cookieHeader(jar), csrf: jar[COOKIES.csrf]! };

    await del(admin2, `/admin/users/${superUser.id}/mfa`).expect(403);
    const reset = await del(admin2, `/admin/users/${target.id}/mfa`).expect(200);
    expect(reset.body.data.mfaEnabled).toBe(false);
    const after = await login('mfa-admin@example.com').expect(200);
    expect(after.body.data.mfaRequired).toBeUndefined();
    expect(await h.prisma.auditLog.count({ where: { action: 'auth.mfa.reset', entityId: target.id } })).toBe(1);
  });
});

describe('KVKK data requests', () => {
  let learner: Who;
  let learnerId = '';
  let privacyStaff: Who;

  beforeAll(async () => {
    const u = await createUser(h, 'kvkk-learner@example.com');
    learnerId = u.id;
    learner = await webLogin(h, 'kvkk-learner@example.com');
    const contact = await h.prisma.contact.create({ data: { userId: u.id, firstName: 'Ayşe', lastName: 'Yılmaz', email: 'kvkk-learner@example.com', phone: '+905551112233' } });
    await h.prisma.crmNote.create({ data: { contactId: contact.id, body: 'Ayşe Hanım kurumsal eğitim istiyor.' } });
    const conv = await h.prisma.conversation.create({ data: { userId: u.id, contactId: contact.id, customerName: 'Ayşe Yılmaz', customerEmail: 'kvkk-learner@example.com', status: 'CLOSED' } });
    await h.prisma.message.create({ data: { conversationId: conv.id, direction: 'IN', body: 'Telefonum 0555 111 22 33' } });
    const form = await h.prisma.formDefinition.findFirstOrThrow();
    await h.prisma.formSubmission.create({ data: { formId: form.id, name: 'Ayşe Yılmaz', email: 'kvkk-learner@example.com', message: 'Merhaba, bilgi almak istiyorum.', policyVersion: 'v1' } });

    // Privacy staff: role with privacy.manage, 2FA on (required in this harness).
    await h.prisma.role.create({ data: { key: 'DPO', name: 'KVKK sorumlusu', permissions: { create: [{ permission: { connect: { key: 'privacy.manage' } } }] } } });
    const dpo = await createUser(h, 'dpo@example.com', ['DPO', 'ADMIN']);
    const sec = base32Encode(Buffer.from('dpo-secret-123456789'));
    const { encryptField, dataKey } = await import('../src/common/security/crypto.js');
    await h.prisma.userMfa.create({ data: { userId: dpo.id, secret: encryptField(sec, dataKey({ HASH_PEPPER: 'test-pepper-test-pepper' })), enabledAt: new Date() } });
    const r = await login('dpo@example.com').expect(200);
    const ok = await h.http().post(api('/auth/login/mfa')).send({ challengeToken: r.body.data.challengeToken, code: totpAt(sec, timeStep()) }).expect(200);
    const jar = cookiesFrom(ok);
    privacyStaff = { cookie: cookieHeader(jar), csrf: jar[COOKIES.csrf]! };
  });

  it('export is generated at once and only the requester (or privacy staff) can download it', async () => {
    const r = await post(learner, '/me/data-requests').send({ type: 'EXPORT' }).expect(201);
    expect(r.body.data).toMatchObject({ type: 'EXPORT', status: 'COMPLETED', exportAvailable: true });
    const file = await get(learner, `/me/data-requests/${r.body.data.id}/export`).expect(200);
    expect(file.headers['content-disposition']).toContain('attachment');
    const data = JSON.parse(file.text);
    expect(data.account.email).toBe('kvkk-learner@example.com');
    expect(data.crmRecords[0].phone).toBe('+905551112233');
    expect(data.conversations[0].messages[0].body).toContain('0555');
    expect(data.formSubmissions).toHaveLength(1);

    const other = await createUser(h, 'kvkk-other@example.com').then(() => webLogin(h, 'kvkk-other@example.com'));
    await get(other, `/me/data-requests/${r.body.data.id}/export`).expect(404);
    await get(privacyStaff, `/privacy/data-requests/${r.body.data.id}/export`).expect(200);
    // Second copy within the hour is refused.
    await post(learner, '/me/data-requests').send({ type: 'EXPORT' }).expect(409);
  });

  it('erasure needs the password, is queued for staff and they are notified', async () => {
    await post(learner, '/me/data-requests').send({ type: 'ERASURE' }).expect(422);
    await post(learner, '/me/data-requests').send({ type: 'ERASURE', password: 'yanlis-sifre-123' }).expect(422);
    const r = await post(learner, '/me/data-requests').send({ type: 'ERASURE', password: PASSWORD, details: 'Hesabımı kapatın.' }).expect(201);
    expect(r.body.data.status).toBe('RECEIVED');
    const due = new Date(r.body.data.dueAt).getTime() - Date.now();
    expect(Math.round(due / 86400_000)).toBe(30);
    await post(learner, '/me/data-requests').send({ type: 'ERASURE', password: PASSWORD }).expect(409);

    const dpo = await h.prisma.user.findFirstOrThrow({ where: { email: 'dpo@example.com' } });
    expect(await h.prisma.notification.count({ where: { userId: dpo.id, type: 'PRIVACY_REQUEST' } })).toBe(1);
    await get(learner, '/privacy/data-requests').expect(403);
    const list = await get(privacyStaff, '/privacy/data-requests?status=RECEIVED').expect(200);
    expect(list.body.meta.open).toBeGreaterThanOrEqual(1);
    const detail = await get(privacyStaff, `/privacy/data-requests/${r.body.data.id}`).expect(200);
    expect(detail.body.data.subject).toMatchObject({ hasAccount: true, contacts: 1, anonymized: false });
    // ERASURE cannot be closed as "completed" without running the anonymization.
    await patch(privacyStaff, `/privacy/data-requests/${r.body.data.id}`).send({ status: 'COMPLETED', resolution: 'Tamam' }).expect(409);
  });

  it('anonymization replaces personal data everywhere and ends the account', async () => {
    const req = await h.prisma.dataRequest.findFirstOrThrow({ where: { type: 'ERASURE', userId: learnerId } });
    await post(privacyStaff, `/privacy/data-requests/${req.id}/erase`).send({ confirm: 'evet' }).expect(422);
    const res = await post(privacyStaff, `/privacy/data-requests/${req.id}/erase`).send({ confirm: 'ANONIMLESTIR' }).expect(200);
    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.data.summary).toMatchObject({ contacts: 1, messages: 1, formSubmissions: 1, notes: 1 });

    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: learnerId }, include: { profile: true } });
    expect(user.email).toMatch(/@anonymized\.invalid$/);
    expect(user.passwordHash).toBeNull();
    expect(user.deletedAt).not.toBeNull();
    expect(user.profile?.firstName).toBe('Anonim');
    const contact = await h.prisma.contact.findFirstOrThrow({ where: { userId: learnerId } });
    expect(contact).toMatchObject({ firstName: 'Anonim', email: null, phone: null });
    expect(contact.anonymizedAt).not.toBeNull();
    const msg = await h.prisma.message.findFirstOrThrow({ where: { conversation: { userId: learnerId } } });
    expect(msg.body).not.toContain('0555');
    const sub = await h.prisma.formSubmission.findFirstOrThrow({ where: { name: 'Anonim' } });
    expect(sub.email).toMatch(/\.invalid$/);
    expect(await h.prisma.formSubmission.count({ where: { email: 'kvkk-learner@example.com' } })).toBe(0);

    await get(learner, '/me').expect(401); // sessions ended
    await login('kvkk-learner@example.com').expect(401);
    // Final notice goes to the original address; the request no longer stores it.
    expect(h.mail.outbox.some((m) => m.to === 'kvkk-learner@example.com' && m.subject.includes('sonuçlandı'))).toBe(true);
    const stored = await h.prisma.dataRequest.findMany({ where: { userId: learnerId } });
    expect(stored.every((d) => d.email.endsWith('.invalid'))).toBe(true);
    expect(await h.prisma.auditLog.count({ where: { action: 'privacy.erasure.execute' } })).toBe(1);
  });

  it('staff logs a request received by e-mail and answers it', async () => {
    const r = await post(privacyStaff, '/privacy/data-requests').send({ email: 'Lead@Example.com', type: 'CORRECTION', details: 'Soyadım yanlış yazılmış.' }).expect(201);
    expect(r.body.data).toMatchObject({ email: 'lead@example.com', status: 'IN_PROGRESS' });
    await patch(privacyStaff, `/privacy/data-requests/${r.body.data.id}`).send({ status: 'COMPLETED' }).expect(422);
    const done = await patch(privacyStaff, `/privacy/data-requests/${r.body.data.id}`).send({ status: 'COMPLETED', resolution: 'Soyadınız düzeltildi.' }).expect(200);
    expect(done.body.data.completedAt).not.toBeNull();
    expect(h.mail.outbox.some((m) => m.to === 'lead@example.com' && m.text.includes('Soyadınız düzeltildi.'))).toBe(true);
  });
});

describe('retention sweep', () => {
  it('deletes old closed chats, notifications and surplus restore points; keeps published snapshots', async () => {
    const old = new Date(Date.now() - 4 * 365 * 86400_000);
    const u = await createUser(h, 'retention@example.com');
    const oldConv = await h.prisma.conversation.create({ data: { userId: u.id, status: 'CLOSED', lastMessageAt: old } });
    const openConv = await h.prisma.conversation.create({ data: { userId: u.id, status: 'OPEN', lastMessageAt: old } });
    await h.prisma.message.create({ data: { conversationId: oldConv.id, direction: 'IN', body: 'eski' } });
    await h.prisma.notification.create({ data: { userId: u.id, type: 'CHAT_REPLY', title: 'eski', createdAt: old } });
    await h.prisma.notification.create({ data: { userId: u.id, type: 'CHAT_REPLY', title: 'yeni' } });
    const translationId = crypto.randomUUID();
    await h.prisma.contentRevision.create({ data: { entityType: 'PAGE', translationId, locale: 'tr', kind: 'PUBLISH', snapshot: {}, createdAt: old } });
    await h.prisma.contentRevision.createMany({
      data: Array.from({ length: 55 }, (_, i) => ({ entityType: 'PAGE' as const, translationId, locale: 'tr', kind: 'RESTORE_POINT' as const, snapshot: { i }, createdAt: new Date(Date.now() - i * 60_000) })),
    });

    const out = await h.app.get(PrivacyRetention).sweep();
    expect(out.conversations).toBe(1);
    expect(out.notifications).toBe(1);
    expect(out.contentRevisions).toBe(5); // 55 restore points, newest 50 kept
    expect(await h.prisma.conversation.findUnique({ where: { id: oldConv.id } })).toBeNull();
    expect(await h.prisma.conversation.findUnique({ where: { id: openConv.id } })).not.toBeNull();
    expect(await h.prisma.contentRevision.count({ where: { translationId, kind: 'PUBLISH' } })).toBe(1);
    expect(await h.prisma.contentRevision.count({ where: { translationId } })).toBe(51);
    // Published snapshots stay append-only.
    await expect(h.prisma.contentRevision.deleteMany({ where: { translationId, kind: 'PUBLISH' } })).rejects.toThrow();
  });
});
