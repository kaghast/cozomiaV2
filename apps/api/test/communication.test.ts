import { type AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificationsService } from '../src/modules/communication/notifications.service.js';
import { cookieHeader, cookiesFrom, createHarness, createUser, type Harness, webLogin } from './harness.js';

let h: Harness;
let base: string;
const sockets: Socket[] = [];
let agent: Awaited<ReturnType<typeof webLogin>>;
let agent2: Awaited<ReturnType<typeof webLogin>>;
let agentId: string;
let agent2Id: string;

function connect(ns: '/chat' | '/inbox' | '/user', cookie?: string) {
  const socket = io(`${base}${ns}`, { transports: ['websocket'], reconnection: false, forceNew: true, extraHeaders: cookie ? { cookie } : {} });
  sockets.push(socket);
  return socket;
}

const next = <T>(socket: Socket, event: string, match: (v: T) => boolean = () => true, timeoutMs = 8_000) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    const on = (v: T) => {
      if (!match(v)) return;
      clearTimeout(t);
      socket.off(event, on);
      resolve(v);
    };
    socket.on(event, on);
  });

const connected = (s: Socket) => new Promise<void>((resolve, reject) => {
  if (s.connected) return resolve();
  s.once('connect', () => setTimeout(resolve, 150)); // let the server finish joining rooms
  s.once('connect_error', reject);
});

const api = (path: string) => `/api/v1${path}`;

beforeAll(async () => {
  h = await createHarness();
  await h.app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(h.app.getHttpServer().address() as AddressInfo).port}`;
  agentId = (await createUser(h, 'agent@example.com', ['SUPPORT_AGENT'])).id;
  agent2Id = (await createUser(h, 'agent2@example.com', ['SUPPORT_AGENT'])).id;
  await createUser(h, 'content@example.com', ['CONTENT_MANAGER']);
  await createUser(h, 'learner@example.com', ['STUDENT']);
  agent = await webLogin(h, 'agent@example.com');
  agent2 = await webLogin(h, 'agent2@example.com');
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await h.close();
});

describe('Scenario 14 — live chat', () => {
  let conversationId = '';
  let visitorCookie = '';
  let inbox: Socket;

  it('refuses the agent channel without chat.handle and nobody online means e-mail is required', async () => {
    const content = await webLogin(h, 'content@example.com');
    const denied = connect('/inbox', content.cookie);
    expect(await next<{ code: string }>(denied, 'error:auth')).toEqual({ code: 'FORBIDDEN' });
    await h.http().get(api('/inbox/conversations')).set('cookie', content.cookie).expect(403);

    const status = await h.http().get(api('/chat/status')).expect(200);
    expect(status.body.data).toMatchObject({ enabled: true, online: false });
    await h.http().post(api('/chat/conversation')).send({ name: 'Ayşe', message: 'Merhaba' }).expect(400);
  });

  it('a visitor starts a chat; the agent sees it live and a CRM contact is created', async () => {
    inbox = connect('/inbox', agent.cookie);
    await connected(inbox);
    expect((await h.http().get(api('/chat/status')).expect(200)).body.data.online).toBe(true);

    const upsert = next<{ id: string; status: string; unread: number; customerName: string }>(inbox, 'conversation:upsert');
    const res = await h.http().post(api('/chat/conversation')).send({ name: 'Ayşe Yılmaz', email: 'ayse@example.com', message: 'Veri görselleştirme atölyesi ne zaman başlıyor?', path: '/egitimler' }).expect(201);
    const jar = cookiesFrom(res);
    expect(jar.cz_chat).toMatch(/^[\w-]{40,}$/);
    visitorCookie = cookieHeader({ cz_chat: jar.cz_chat! });
    expect(res.body.data.chatToken).toBeUndefined(); // only native apps get the token in the body
    conversationId = res.body.data.id;
    expect(res.body.data.messages).toHaveLength(1);

    const summary = await upsert;
    expect(summary).toMatchObject({ id: conversationId, status: 'OPEN', unread: 1, customerName: 'Ayşe Yılmaz' });

    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'ayse@example.com' } });
    expect(contact.leadSource).toBe('Canlı destek');
    expect(await h.prisma.crmActivity.count({ where: { contactId: contact.id, type: 'CHAT_STARTED' } })).toBe(1);
    // Every agent got an in-app notification.
    expect(await h.prisma.notification.count({ where: { type: 'CHAT_NEW', userId: { in: [agentId, agent2Id] } } })).toBe(2);
  });

  it('only the token holder can read or write the conversation', async () => {
    expect((await h.http().get(api('/chat/conversation')).expect(200)).body.data).toBeNull();
    expect((await h.http().get(api('/chat/conversation')).set('x-chat-token', 'x'.repeat(43)).expect(200)).body.data).toBeNull();
    await h.http().post(api('/chat/conversation/messages')).send({ body: 'izinsiz' }).expect(404);
    const mine = await h.http().get(api('/chat/conversation')).set('cookie', visitorCookie).expect(200);
    expect(mine.body.data.id).toBe(conversationId);
  });

  it('agent reply reaches the visitor live; internal notes never do; status and assignment follow', async () => {
    const visitor = connect('/chat', visitorCookie);
    await connected(visitor);
    const typing = next<{ agent: string }>(visitor, 'typing');
    inbox.emit('typing', { conversationId });
    expect((await typing).agent).toBe('Test');

    const got = next<{ from: string; body: string }>(visitor, 'message:new');
    await h.http().post(api(`/inbox/conversations/${conversationId}/messages`)).set('cookie', agent.cookie).set('x-csrf-token', agent.csrf).send({ body: 'Merhaba Ayşe, yeni dönem 15 Ocak’ta başlıyor.' }).expect(201);
    expect(await got).toMatchObject({ from: 'agent', body: 'Merhaba Ayşe, yeni dönem 15 Ocak’ta başlıyor.' });

    await h.http().post(api(`/inbox/conversations/${conversationId}/messages`)).set('cookie', agent.cookie).set('x-csrf-token', agent.csrf).send({ body: 'Kurumsal fiyat da sorabilir', internal: true }).expect(201);

    const detail = (await h.http().get(api(`/inbox/conversations/${conversationId}`)).set('cookie', agent.cookie).expect(200)).body.data;
    expect(detail.status).toBe('PENDING');
    expect(detail.assignee.id).toBe(agentId);
    expect(detail.messages.map((m: { direction: string }) => m.direction)).toEqual(['IN', 'OUT', 'NOTE']);

    const view = (await h.http().get(api('/chat/conversation')).set('cookie', visitorCookie).expect(200)).body.data;
    expect(view.messages.map((m: { body: string }) => m.body)).not.toContain('Kurumsal fiyat da sorabilir');
    expect(view.agent).toBe('Test');

    // Customer writes back → OPEN again; the agent's unread counter rises.
    await h.http().post(api('/chat/conversation/messages')).set('cookie', visitorCookie).send({ body: 'Teşekkürler, kayıt nasıl yapılıyor?' }).expect(201);
    const list = (await h.http().get(api('/inbox/conversations?assigned=me')).set('cookie', agent.cookie).expect(200)).body.data;
    expect(list[0]).toMatchObject({ id: conversationId, status: 'OPEN', unread: 1 }); // the reply marked earlier ones read
    await h.http().post(api(`/inbox/conversations/${conversationId}/read`)).set('cookie', agent.cookie).set('x-csrf-token', agent.csrf).expect(204);
    expect((await h.http().get(api('/inbox/conversations')).set('cookie', agent.cookie).expect(200)).body.data[0].unread).toBe(0);
  });

  it('a visitor who is not watching gets one reply e-mail per 15 minutes', async () => {
    for (const s of sockets.filter((s) => (s as unknown as { nsp: string }).nsp === '/chat')) s.disconnect();
    await new Promise((r) => setTimeout(r, 200));
    const before = h.mail.outbox.filter((m) => m.to === 'ayse@example.com').length;
    for (const body of ['Kayıt için Eğitimler sayfasından dönem seçebilirsiniz.', 'Ek olarak taksit seçeneği de var.'])
      await h.http().post(api(`/inbox/conversations/${conversationId}/messages`)).set('cookie', agent.cookie).set('x-csrf-token', agent.csrf).send({ body }).expect(201);
    const mails = h.mail.outbox.filter((m) => m.to === 'ayse@example.com').slice(before);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain('Kayıt için Eğitimler sayfasından');
    expect(mails[0]!.text).toContain('/egitimler?sohbet=1');
  });

  it('transfer notifies the new agent live; closing is shown to the customer; writing again reopens', async () => {
    const bell = connect('/user', agent2.cookie);
    const unread = await next<{ unread: number }>(bell, 'notification:unread');
    expect(unread.unread).toBe(1); // the CHAT_NEW one
    const pushed = next<{ notification: { type: string; link: string } }>(bell, 'notification:new');
    await h.http().put(api(`/inbox/conversations/${conversationId}`)).set('cookie', agent.cookie).set('x-csrf-token', agent.csrf).send({ assigneeId: agent2Id, tags: ['Fiyat', 'atölye'] }).expect(200);
    const n = await pushed;
    expect(n.notification).toMatchObject({ type: 'CHAT_ASSIGNED', link: `/yonetim/gelen-kutusu?c=${conversationId}` });
    expect(h.mail.outbox.some((m) => m.to === 'agent2@example.com' && m.subject.includes('aktarıldı'))).toBe(true);

    const closed = (await h.http().put(api(`/inbox/conversations/${conversationId}`)).set('cookie', agent2.cookie).set('x-csrf-token', agent2.csrf).send({ status: 'CLOSED' }).expect(200)).body.data;
    expect(closed).toMatchObject({ status: 'CLOSED', tags: ['fiyat', 'atölye'] });
    const view = (await h.http().get(api('/chat/conversation')).set('cookie', visitorCookie).expect(200)).body.data;
    expect(view.status).toBe('CLOSED');
    expect(view.messages.at(-1)).toMatchObject({ from: 'system' });
    // Staff-only system lines (transfer) stay hidden.
    expect(view.messages.some((m: { body: string }) => m.body.includes('aktardı'))).toBe(false);

    await h.http().post(api('/chat/conversation/messages')).set('cookie', visitorCookie).send({ body: 'Bir sorum daha var.' }).expect(201);
    expect((await h.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } })).status).toBe('OPEN');
  });

  it('canned responses are managed by chat.manage and listed for agents', async () => {
    await h.http().post(api('/inbox/canned')).set('cookie', agent.cookie).set('x-csrf-token', agent.csrf).send({ title: 'Kayıt', shortcut: 'kayit', body: 'Kayıt için…' }).expect(403);
    await createUser(h, 'admin@example.com', ['ADMIN']);
    const admin = await webLogin(h, 'admin@example.com');
    await h.http().post(api('/inbox/canned')).set('cookie', admin.cookie).set('x-csrf-token', admin.csrf).send({ title: 'Kayıt', shortcut: 'kayit', body: 'Kayıt için Eğitimler sayfasını ziyaret edin.' }).expect(201);
    await h.http().post(api('/inbox/canned')).set('cookie', admin.cookie).set('x-csrf-token', admin.csrf).send({ title: 'Tekrar', shortcut: 'kayit', body: 'x' }).expect(409);
    const list = (await h.http().get(api('/inbox/canned')).set('cookie', agent.cookie).expect(200)).body.data;
    expect(list.map((c: { shortcut: string }) => c.shortcut)).toEqual(['kayit']);
  });
});

describe('Notification center', () => {
  it('lists, counts and marks notifications read', async () => {
    const page = (await h.http().get(api('/me/notifications')).set('cookie', agent2.cookie).expect(200)).body.data;
    expect(page.unread).toBe(2);
    expect(page.items.map((n: { type: string }) => n.type)).toEqual(['CHAT_ASSIGNED', 'CHAT_NEW']);
    const r = await h.http().post(api('/me/notifications/read')).set('cookie', agent2.cookie).set('x-csrf-token', agent2.csrf).send({ all: true }).expect(201);
    expect(r.body.data.unread).toBe(0);
  });

  it('respects per-event preferences; locked channels cannot be turned off', async () => {
    const learner = await webLogin(h, 'learner@example.com');
    const learnerId = (await h.prisma.user.findFirstOrThrow({ where: { email: 'learner@example.com' } })).id;
    const prefs = (await h.http().get(api('/me/notification-preferences')).set('cookie', learner.cookie).expect(200)).body.data;
    expect(prefs.map((p: { eventKey: string }) => p.eventKey)).not.toContain('CHAT_NEW'); // staff-only events hidden
    expect(prefs.find((p: { eventKey: string }) => p.eventKey === 'ORDER_PAID').channels).toContainEqual({ channel: 'EMAIL', locked: true, enabled: true });

    await h.http().put(api('/me/notification-preferences')).set('cookie', learner.cookie).set('x-csrf-token', learner.csrf).send({
      items: [
        { eventKey: 'LMS_ANNOUNCEMENT', channel: 'EMAIL', enabled: false },
        { eventKey: 'ORDER_PAID', channel: 'EMAIL', enabled: false },
      ],
    }).expect(200);

    const svc = h.app.get(NotificationsService);
    const mail = (subject: string) => ({ to: 'learner@example.com', subject, html: '<p>x</p>', text: 'x' });
    await svc.notify({ userId: learnerId, event: 'LMS_ANNOUNCEMENT', title: 'Duyuru', mail: mail('Duyuru e-postası') });
    await svc.notify({ userId: learnerId, event: 'ORDER_PAID', title: 'Ödeme', mail: mail('Ödeme e-postası') });
    const subjects = h.mail.outbox.filter((m) => m.to === 'learner@example.com').map((m) => m.subject);
    expect(subjects).toEqual(['Ödeme e-postası']);
    expect(await h.prisma.notification.count({ where: { userId: learnerId } })).toBe(2); // in-app copies of both
  });
});
