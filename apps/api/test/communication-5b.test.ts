import { createHmac } from 'node:crypto';
import { type AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PresenceService } from '../src/modules/analytics/presence.service.js';
import { IYS_PROVIDER, type FakeIysProvider, IysService } from '../src/modules/communication/iys.service.js';
import { NotificationsService } from '../src/modules/communication/notifications.service.js';
import { PushService } from '../src/modules/communication/push.service.js';
import { type FakeWhatsappProvider, WHATSAPP_PROVIDER, WhatsappSendError } from '../src/modules/communication/whatsapp.provider.js';
import { createHarness, createUser, type Harness, WA_APP_SECRET, WA_PHONE_ID, WA_VERIFY_TOKEN, webLogin } from './harness.js';

let h: Harness;
let base: string;
let wa: FakeWhatsappProvider;
const sockets: Socket[] = [];
let agent: Awaited<ReturnType<typeof webLogin>>;
let admin: Awaited<ReturnType<typeof webLogin>>;
let chatOnly: Awaited<ReturnType<typeof webLogin>>;

const api = (path: string) => `/api/v1${path}`;
const as = (who: { cookie: string; csrf: string }, req: ReturnType<ReturnType<Harness['http']>['post']>) => req.set('cookie', who.cookie).set('x-csrf-token', who.csrf);

function connect(ns: string, opts: { cookie?: string; auth?: Record<string, unknown> } = {}) {
  const s = io(`${base}${ns}`, { transports: ['websocket'], reconnection: false, forceNew: true, extraHeaders: opts.cookie ? { cookie: opts.cookie } : {}, auth: opts.auth });
  sockets.push(s);
  return s;
}
const connected = (s: Socket) =>
  new Promise<void>((resolve, reject) => {
    if (s.connected) return resolve();
    s.once('connect', () => setTimeout(resolve, 150));
    s.once('connect_error', reject);
  });
const next = <T>(s: Socket, event: string, timeoutMs = 8_000) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    s.once(event, (v: T) => {
      clearTimeout(t);
      resolve(v);
    });
  });

/** Signed Meta webhook delivery. */
function webhook(value: Record<string, unknown>, secret = WA_APP_SECRET) {
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: WA_PHONE_ID }, ...value } }] }] });
  const sig = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
  return h.http().post(api('/webhooks/whatsapp')).set('content-type', 'application/json').set('x-hub-signature-256', sig).send(raw);
}
const ts = () => String(Math.floor(Date.now() / 1000));
const inboundText = (from: string, id: string, body: string, name = 'Mehmet Demir') => webhook({ contacts: [{ wa_id: from, profile: { name } }], messages: [{ from, id, timestamp: ts(), type: 'text', text: { body } }] });

beforeAll(async () => {
  h = await createHarness();
  await h.app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(h.app.getHttpServer().address() as AddressInfo).port}`;
  wa = h.app.get(WHATSAPP_PROVIDER);
  await createUser(h, 'wa-agent@example.com', ['SUPPORT_AGENT']);
  await createUser(h, 'admin@example.com', ['ADMIN']);
  // A role that may answer web chat but not WhatsApp.
  await h.prisma.role.create({ data: { key: 'CHAT_ONLY', name: 'Yalnız canlı destek', permissions: { create: [{ permission: { connect: { key: 'chat.handle' } } }] } } });
  await createUser(h, 'chat-only@example.com', ['CHAT_ONLY']);
  agent = await webLogin(h, 'wa-agent@example.com');
  admin = await webLogin(h, 'admin@example.com');
  chatOnly = await webLogin(h, 'chat-only@example.com');
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await h.close();
});

describe('Scenario 15 — WhatsApp Cloud API', () => {
  let conversationId = '';
  let existingContactId = '';

  it('verifies the webhook subscription and rejects unsigned deliveries', async () => {
    const ok = await h.http().get(api('/webhooks/whatsapp')).query({ 'hub.mode': 'subscribe', 'hub.verify_token': WA_VERIFY_TOKEN, 'hub.challenge': 'abc123' }).expect(200);
    expect(ok.text).toBe('abc123');
    await h.http().get(api('/webhooks/whatsapp')).query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'x' }).expect(403);
    await h.http().post(api('/webhooks/whatsapp')).send({ object: 'whatsapp_business_account', entry: [] }).expect(401);
    await webhook({ messages: [] }, 'not-the-secret').expect(401);
  });

  it('an inbound message opens a WhatsApp conversation matched to the CRM contact by phone', async () => {
    existingContactId = (await h.prisma.contact.create({ data: { firstName: 'Mehmet', lastName: 'Demir', phone: '0532 111 22 33', email: 'mehmet@example.com' } })).id;
    await inboundText('905321112233', 'wamid.in.1', 'Merhaba, kurumsal eğitim için fiyat alabilir miyim?').expect(200);

    const list = (await h.http().get(api('/inbox/conversations')).set('cookie', agent.cookie).expect(200)).body.data as { id: string; channel: string; status: string; contact: { id: string } | null; customerPhone: string }[];
    const conv = list.find((c) => c.channel === 'WHATSAPP')!;
    expect(conv).toMatchObject({ status: 'OPEN', customerPhone: '+905321112233', contact: { id: existingContactId } });
    conversationId = conv.id;
    const activity = await h.prisma.crmActivity.findFirst({ where: { contactId: existingContactId, type: 'WHATSAPP_STARTED' } });
    expect(activity?.channel).toBe('WHATSAPP');

    // Redelivery of the same message id is ignored.
    await inboundText('905321112233', 'wamid.in.1', 'Merhaba, kurumsal eğitim için fiyat alabilir miyim?').expect(200);
    expect(await h.prisma.message.count({ where: { conversationId } })).toBe(1);
  });

  it('a new number becomes a new WhatsApp lead; media is described, not downloaded', async () => {
    await webhook({ contacts: [{ wa_id: '905559998877', profile: { name: 'Zeynep Ak' } }], messages: [{ from: '905559998877', id: 'wamid.in.img', timestamp: ts(), type: 'image', image: { id: 'media-1', caption: 'Broşür' } }] }).expect(200);
    const conv = await h.prisma.conversation.findFirstOrThrow({ where: { externalThreadId: '905559998877' }, include: { contact: true, messages: true } });
    expect(conv.contact).toMatchObject({ firstName: 'Zeynep', lastName: 'Ak', phone: '+905559998877', leadSource: 'WhatsApp' });
    expect(conv.messages[0]).toMatchObject({ body: '[Görsel] Broşür', meta: { waType: 'image', mediaId: 'media-1' } });
  });

  it('WhatsApp threads are visible only to agents with whatsapp.handle', async () => {
    const list = (await h.http().get(api('/inbox/conversations')).set('cookie', chatOnly.cookie).expect(200)).body.data as { channel: string }[];
    expect(list.every((c) => c.channel === 'WEB_CHAT')).toBe(true);
    await h.http().get(api(`/inbox/conversations/${conversationId}`)).set('cookie', chatOnly.cookie).expect(404);
    await as(chatOnly, h.http().post(api(`/inbox/conversations/${conversationId}/messages`))).send({ body: 'x' }).expect(404);
  });

  it('an agent reply inside the 24 h window is delivered and its statuses tracked', async () => {
    const res = await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/messages`))).send({ body: 'Merhaba Mehmet Bey, ekip büyüklüğünüzü paylaşır mısınız?' }).expect(201);
    expect(res.body.data.status).toBe('QUEUED');
    await h.jobs.drain();
    expect(wa.sent.at(-1)).toMatchObject({ to: '905321112233', type: 'text', body: 'Merhaba Mehmet Bey, ekip büyüklüğünüzü paylaşır mısınız?' });
    const msg = await h.prisma.message.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(msg).toMatchObject({ status: 'SENT', externalId: wa.sent.at(-1)!.externalId });

    await webhook({ statuses: [{ id: msg.externalId, status: 'delivered', timestamp: ts(), recipient_id: '905321112233' }] }).expect(200);
    await webhook({ statuses: [{ id: msg.externalId, status: 'read', timestamp: ts(), recipient_id: '905321112233' }] }).expect(200);
    // A late "delivered" never moves the status back.
    await webhook({ statuses: [{ id: msg.externalId, status: 'delivered', timestamp: ts(), recipient_id: '905321112233' }] }).expect(200);
    expect((await h.prisma.message.findUniqueOrThrow({ where: { id: msg.id } })).status).toBe('READ');
    expect((await h.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } })).status).toBe('PENDING');
  });

  it('a provider rejection marks the message failed with the reason', async () => {
    wa.failNext = new WhatsappSendError('Recipient phone number not in allowed list', false, 131030);
    const res = await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/messages`))).send({ body: 'Deneme' }).expect(201);
    await h.jobs.drain();
    expect(await h.prisma.message.findUniqueOrThrow({ where: { id: res.body.data.id } })).toMatchObject({ status: 'FAILED', error: 'Recipient phone number not in allowed list' });
  });

  it('after 24 h only approved templates can be sent; marketing ones need WhatsApp consent', async () => {
    await h.prisma.conversation.update({ where: { id: conversationId }, data: { lastInboundAt: new Date(Date.now() - 25 * 3600_000) } });
    const closed = await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/messages`))).send({ body: 'Merhaba?' }).expect(409);
    expect(closed.body.code).toBe('WHATSAPP_WINDOW_CLOSED');
    await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/messages`))).send({ body: 'Müşteriye şablonla dönülecek', internal: true }).expect(201);
    expect((await h.http().get(api(`/inbox/conversations/${conversationId}`)).set('cookie', agent.cookie).expect(200)).body.data.windowEndsAt).toBeTruthy();

    await as(agent, h.http().post(api('/inbox/whatsapp/templates/sync'))).expect(403); // needs whatsapp.manage
    const synced = (await as(admin, h.http().post(api('/inbox/whatsapp/templates/sync'))).expect(201)).body.data as { name: string; status: string }[];
    expect(synced).toHaveLength(3);
    const approved = (await h.http().get(api('/inbox/whatsapp/templates')).set('cookie', agent.cookie).expect(200)).body.data as { id: string; name: string; category: string; paramCount: number }[];
    expect(approved.map((t) => t.name).sort()).toEqual(['gorusme_hatirlatma', 'yeni_program_duyurusu']);
    const utility = approved.find((t) => t.category === 'UTILITY')!;
    const marketing = approved.find((t) => t.category === 'MARKETING')!;

    await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/template`))).send({ templateId: utility.id, params: ['Mehmet'] }).expect(400);
    const sent = await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/template`))).send({ templateId: utility.id, params: ['Mehmet', 'kurumsal eğitim talebiniz'] }).expect(201);
    expect(sent.body.data).toMatchObject({ body: 'Merhaba Mehmet, kurumsal eğitim talebiniz için size ulaşmak istedik. Bu mesaja yanıt vererek görüşmeye devam edebilirsiniz.', template: 'gorusme_hatirlatma' });
    await h.jobs.drain();
    expect(wa.sent.at(-1)).toMatchObject({ type: 'template', template: { name: 'gorusme_hatirlatma', language: 'tr', params: ['Mehmet', 'kurumsal eğitim talebiniz'] } });

    const noConsent = await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/template`))).send({ templateId: marketing.id, params: ['Mehmet', 'Veri Görselleştirme'] }).expect(409);
    expect(noConsent.body.code).toBe('CONSENT_REQUIRED');
    await h.prisma.consentRecord.create({ data: { contactId: existingContactId, purpose: 'COMMUNICATION_WHATSAPP', granted: true, policyVersion: 'test', source: 'FORM' } });
    await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/template`))).send({ templateId: marketing.id, params: ['Mehmet', 'Veri Görselleştirme'] }).expect(201);
  });

  it('"DUR" withdraws WhatsApp marketing consent and blocks marketing templates again', async () => {
    await inboundText('905321112233', 'wamid.in.stop', 'DUR').expect(200);
    const latest = await h.prisma.consentRecord.findFirstOrThrow({ where: { contactId: existingContactId, purpose: 'COMMUNICATION_WHATSAPP' }, orderBy: { createdAt: 'desc' } });
    expect(latest).toMatchObject({ granted: false, source: 'WHATSAPP' });
    const marketing = await h.prisma.whatsappTemplate.findFirstOrThrow({ where: { category: 'MARKETING' } });
    await as(agent, h.http().post(api(`/inbox/conversations/${conversationId}/template`))).send({ templateId: marketing.id, params: ['Mehmet', 'X'] }).expect(409);
  });

  it('an agent can start a WhatsApp conversation with a CRM contact using a template', async () => {
    const contact = await h.prisma.contact.create({ data: { firstName: 'Elif', lastName: 'Kara', phone: '+90 533 444 55 66' } });
    const noPhone = await h.prisma.contact.create({ data: { firstName: 'Can', email: 'can@example.com' } });
    const tpl = await h.prisma.whatsappTemplate.findFirstOrThrow({ where: { name: 'gorusme_hatirlatma' } });
    await as(agent, h.http().post(api('/inbox/whatsapp/conversations'))).send({ contactId: noPhone.id, templateId: tpl.id, params: ['Can', 'X'] }).expect(400);
    const res = await as(agent, h.http().post(api('/inbox/whatsapp/conversations'))).send({ contactId: contact.id, templateId: tpl.id, params: ['Elif', 'başvurunuz'] }).expect(201);
    expect(res.body.data).toMatchObject({ channel: 'WHATSAPP', status: 'PENDING', customerPhone: '+905334445566', contact: { id: contact.id } });
    await h.jobs.drain();
    expect(wa.sent.at(-1)).toMatchObject({ to: '905334445566', type: 'template' });
  });
});

describe('Proactive chat invitations', () => {
  const visitor = '0190a0a0-0000-7000-8000-000000000001';
  const visitor2 = '0190a0a0-0000-7000-8000-000000000002';
  let ruleId = '';

  it('rules are managed with chat.manage and published to the widget only while an agent is online', async () => {
    await as(agent, h.http().post(api('/inbox/invitation-rules'))).send({ name: 'Eğitimler', message: 'Size uygun programı birlikte seçelim mi?', pagePatterns: ['/egitimler/*'] }).expect(403);
    const rule = await as(admin, h.http().post(api('/inbox/invitation-rules'))).send({ name: 'Eğitimler', message: 'Size uygun programı birlikte seçelim mi?', pagePatterns: ['/egitimler/*'], delaySeconds: 15, minPageViews: 2, maxPerDay: 1, cooldownHours: 24 }).expect(201);
    ruleId = rule.body.data.id;
    expect((await h.http().get(api('/chat/status')).expect(200)).body.data.invitationRules).toEqual([]);

    const inbox = connect('/inbox', { cookie: agent.cookie });
    await connected(inbox);
    expect((await h.http().get(api('/chat/status')).expect(200)).body.data.invitationRules).toEqual([{ id: ruleId, delaySeconds: 15, pagePatterns: ['/egitimler/*'], minPageViews: 2 }]);
  });

  it('claims respect page, page views, pending invitations and the cooldown', async () => {
    const claim = (body: Record<string, unknown>) => h.http().post(api('/chat/invitations')).send({ visitorId: visitor, ruleId, ...body }).expect(201);
    expect((await claim({ path: '/iletisim', pageViews: 3 })).body.data).toBeNull();
    expect((await claim({ path: '/egitimler/veri', pageViews: 1 })).body.data).toBeNull();
    const inv = (await claim({ path: '/egitimler/veri', pageViews: 2 })).body.data;
    expect(inv).toMatchObject({ message: 'Size uygun programı birlikte seçelim mi?' });
    expect((await claim({ path: '/egitimler/veri', pageViews: 5 })).body.data).toBeNull(); // one pending at a time

    await h.http().post(api(`/chat/invitations/${inv.id}/respond`)).send({ visitorId: visitor2, action: 'DISMISSED' }).expect(404);
    await h.http().post(api(`/chat/invitations/${inv.id}/respond`)).send({ visitorId: visitor, action: 'DISMISSED' }).expect(204);
    expect((await claim({ path: '/egitimler/veri', pageViews: 5 })).body.data).toBeNull(); // cooldown
  });

  it('answering an invitation starts a chat that opens with the invitation', async () => {
    const inv = (await h.http().post(api('/chat/invitations')).send({ visitorId: visitor2, ruleId, path: '/egitimler/a', pageViews: 2 }).expect(201)).body.data;
    const res = await h.http().post(api('/chat/conversation')).send({ name: 'Deniz', email: 'deniz@example.com', message: 'Evet, yardımcı olur musunuz?', path: '/egitimler/a', visitorId: visitor2, invitationId: inv.id }).expect(201);
    expect(res.body.data.messages.map((m: { from: string; body: string }) => [m.from, m.body])).toEqual([
      ['system', 'Size uygun programı birlikte seçelim mi?'],
      ['customer', 'Evet, yardımcı olur musunuz?'],
    ]);
    expect(await h.prisma.chatInvitation.findUniqueOrThrow({ where: { id: inv.id } })).toMatchObject({ status: 'ACCEPTED', conversationId: res.body.data.id });
    const stats = (await h.http().get(api('/inbox/invitation-rules')).set('cookie', admin.cookie).expect(200)).body.data;
    expect(stats.rules[0].stats).toEqual({ sent: 2, accepted: 1, dismissed: 1 });
  });

  it('an agent invites a visitor who is on the site; the widget receives it live', async () => {
    const v = '0190a0a0-0000-7000-8000-000000000003';
    await as(agent, h.http().post(api('/inbox/invitations'))).send({ visitorId: v, message: 'Merhaba!' }).expect(403); // SUPPORT_AGENT lacks analytics.read
    await as(admin, h.http().post(api('/inbox/invitations'))).send({ visitorId: v, message: 'Merhaba!' }).expect(404); // not on the site
    await h.app.get(PresenceService).touch({ visitorId: v, sessionId: '0190a0a0-0000-7000-8000-0000000000aa', path: '/', device: 'DESKTOP', browser: 'Chrome', pageViews: 1, authenticated: false, at: Date.now() });
    const widget = connect('/visitor', { auth: { visitorId: v } });
    await connected(widget);
    const got = next<{ id: string; message: string; agent: string }>(widget, 'invitation');
    await as(admin, h.http().post(api('/inbox/invitations'))).send({ visitorId: v, message: 'Merhaba! Yardımcı olabilir miyim?' }).expect(201);
    expect(await got).toMatchObject({ message: 'Merhaba! Yardımcı olabilir miyim?', agent: 'Test' });
    await as(admin, h.http().post(api('/inbox/invitations'))).send({ visitorId: v, message: 'Tekrar' }).expect(409);
  });

  it('accepting a personal invitation starts the chat at once, assigned to the inviting agent (ADR-056)', async () => {
    const v = '0190a0a0-0000-7000-8000-000000000004';
    await h.app.get(PresenceService).touch({ visitorId: v, sessionId: '0190a0a0-0000-7000-8000-0000000000ab', path: '/egitimler', device: 'DESKTOP', browser: 'Chrome', pageViews: 1, authenticated: false, at: Date.now() });
    const inv = (await as(admin, h.http().post(api('/inbox/invitations'))).send({ visitorId: v, message: 'Programları birlikte inceleyelim mi?' }).expect(201)).body.data;
    await h.http().post(api(`/chat/invitations/${inv.id}/accept`)).send({ visitorId: visitor2 }).expect(404); // someone else's invitation

    const res = await h.http().post(api(`/chat/invitations/${inv.id}/accept`)).send({ visitorId: v, path: '/egitimler' }).expect(201);
    expect(res.body.data).toMatchObject({ status: 'OPEN', name: null, hasEmail: false, agent: 'Test' });
    expect(res.body.data.messages.map((m: { from: string; body: string }) => [m.from, m.body])).toEqual([['system', 'Programları birlikte inceleyelim mi?']]);
    const conv = await h.prisma.conversation.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(conv.assigneeId).not.toBeNull();
    expect(await h.prisma.chatInvitation.findUniqueOrThrow({ where: { id: inv.id } })).toMatchObject({ status: 'ACCEPTED', conversationId: conv.id });
    await h.http().post(api(`/chat/invitations/${inv.id}/accept`)).send({ visitorId: v }).expect(404); // used

    // The visitor writes, then leaves name and e-mail inside the thread → CRM contact + welcome.
    const chatCookie = (res.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]).join('; ');
    await h.http().post(api('/chat/conversation/messages')).set('cookie', chatCookie).send({ body: 'Merhaba, UX eğitimi için bilgi alabilir miyim?' }).expect(201);
    h.mail.outbox.length = 0;
    await h.http().post(api('/chat/conversation/contact')).send({ name: 'Selin Kaya', email: 'selin@example.com' }).expect(404); // no thread without the cookie
    const saved = await h.http().post(api('/chat/conversation/contact')).set('cookie', chatCookie).send({ name: 'Selin Kaya', email: 'selin@example.com' }).expect(201);
    expect(saved.body.data).toMatchObject({ name: 'Selin Kaya', hasEmail: true });
    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'selin@example.com' } });
    expect(contact).toMatchObject({ firstName: 'Selin', lastName: 'Kaya' });
    expect((await h.prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })).contactId).toBe(contact.id);
    await h.jobs.drain();
    const welcome = h.mail.outbox.filter((m) => m.to === 'selin@example.com');
    expect(welcome).toHaveLength(1);
    expect(welcome[0]!.text).toContain('Merhaba Selin');
  });
});

describe('Web push', () => {
  const sub = { endpoint: 'https://push.example.com/send/abc', keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };

  it('a signed-in user subscribes a browser and receives notifications as push', async () => {
    expect((await h.http().get(api('/push/config')).expect(200)).body.data).toMatchObject({ enabled: true, publicKey: expect.any(String) });
    const learner = await createUser(h, 'push-learner@example.com', ['STUDENT']);
    const s = await webLogin(h, 'push-learner@example.com');
    await as(s, h.http().post(api('/me/push-subscriptions'))).send({ endpoint: 'http://insecure.example.com/x', keys: sub.keys }).expect(422);
    await as(s, h.http().post(api('/me/push-subscriptions'))).send(sub).expect(204);
    expect((await h.http().get(api('/me/push-subscriptions')).set('cookie', s.cookie).expect(200)).body.data.count).toBe(1);

    const push = h.app.get(PushService);
    const sent: { endpoint: string; payload: string }[] = [];
    push.transport = { send: async (x, payload) => (sent.push({ endpoint: x.endpoint, payload }), 201) };
    const notifications = h.app.get(NotificationsService);
    await notifications.notify({ userId: learner.id, event: 'LMS_ANNOUNCEMENT', title: 'Yeni duyuru', body: 'Ders saati değişti', link: '/hesabim/egitimlerim' });
    await h.jobs.drain();
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!.payload)).toEqual({ title: 'Yeni duyuru', body: 'Ders saati değişti', url: '/hesabim/egitimlerim' });

    // Push can be turned off per event.
    const prefs = (await h.http().get(api('/me/notification-preferences')).set('cookie', s.cookie).expect(200)).body.data as { eventKey: string; channels: { channel: string }[] }[];
    expect(prefs.find((p) => p.eventKey === 'LMS_ANNOUNCEMENT')!.channels.map((c) => c.channel)).toEqual(['IN_APP', 'EMAIL', 'PUSH']);
    await h.http().put(api('/me/notification-preferences')).set('cookie', s.cookie).set('x-csrf-token', s.csrf).send({ items: [{ eventKey: 'LMS_ANNOUNCEMENT', channel: 'PUSH', enabled: false }] }).expect(200);
    await notifications.notify({ userId: learner.id, event: 'LMS_ANNOUNCEMENT', title: 'İkinci duyuru' });
    await h.jobs.drain();
    expect(sent).toHaveLength(1);

    // A subscription the push service reports gone is removed.
    push.transport = { send: async () => Promise.reject(Object.assign(new Error('Gone'), { statusCode: 410 })) };
    await notifications.notify({ userId: learner.id, event: 'CERTIFICATE_ISSUED', title: 'Sertifikanız hazır' });
    await h.jobs.drain();
    expect(await h.prisma.pushSubscription.count({ where: { userId: learner.id } })).toBe(0);
  });
});

describe('İYS consent registration', () => {
  it('registers e-mail/WhatsApp consents, sends withdrawals only after an approval, skips missing recipients', async () => {
    const iys = h.app.get(IysService);
    const fake = h.app.get<FakeIysProvider>(IYS_PROVIDER);
    const c = await h.prisma.contact.create({ data: { firstName: 'İrem', email: 'irem@example.com', phone: '0544 222 33 44' } });
    const noPhone = await h.prisma.contact.create({ data: { firstName: 'Ali', email: 'ali@example.com' } });
    const t0 = Date.now() - 60_000;
    await h.prisma.consentRecord.createMany({
      data: [
        { contactId: c.id, purpose: 'COMMUNICATION_EMAIL', granted: true, policyVersion: 't', source: 'FORM', createdAt: new Date(t0) },
        { contactId: c.id, purpose: 'COMMUNICATION_EMAIL', granted: false, policyVersion: 't', source: 'PORTAL', createdAt: new Date(t0 + 1000) },
        { contactId: c.id, purpose: 'COMMUNICATION_WHATSAPP', granted: false, policyVersion: 't', source: 'WHATSAPP', createdAt: new Date(t0 + 2000) },
        { contactId: noPhone.id, purpose: 'COMMUNICATION_SMS', granted: true, policyVersion: 't', source: 'FORM', createdAt: new Date(t0 + 3000) },
        { contactId: c.id, purpose: 'ANALYTICS', granted: true, policyVersion: 't', source: 'BANNER', createdAt: new Date(t0 + 4000) },
      ],
    });
    await iys.sync();
    const mine = fake.sent.filter((x) => x.recipient === 'irem@example.com' || x.recipient === '+905442223344' || x.recipient === 'ali@example.com');
    expect(mine.map((x) => [x.type, x.status, x.recipient, x.source])).toEqual([
      ['EPOSTA', 'ONAY', 'irem@example.com', 'HS_WEB'],
      ['EPOSTA', 'RET', 'irem@example.com', 'HS_WEB'],
    ]);
    expect(mine[0]!.consentDate).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

    const overview = (await h.http().get(api('/system/iys')).set('cookie', admin.cookie).expect(200)).body.data;
    expect(overview).toMatchObject({ provider: 'fake', waiting: 0 });
    expect(overview.counts.SKIPPED).toBeGreaterThanOrEqual(2); // WhatsApp RET without approval, SMS without phone
    await h.http().get(api('/system/iys')).set('cookie', agent.cookie).expect(403);

    const before = fake.sent.length;
    expect(await iys.sync()).toBe(0); // nothing new
    expect(fake.sent.length).toBe(before);
  });
});
