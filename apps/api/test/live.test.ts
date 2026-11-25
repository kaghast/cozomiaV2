import { type AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin, webLogin } from './harness.js';

let h: Harness;
let base: string;
const sockets: Socket[] = [];

interface Snapshot {
  count: number;
  visitors: { visitorId: string; path: string; pageViews: number; source: string | null; device: string; contact: { name: string } | null }[];
}

function connect(opts: { token?: string; cookie?: string }) {
  const socket = io(`${base}/agent`, {
    transports: ['websocket'],
    reconnection: false,
    auth: opts.token ? { token: opts.token } : {},
    extraHeaders: opts.cookie ? { cookie: opts.cookie } : {},
  });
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

const view = (path: string, extra: Record<string, unknown> = {}) => ({ id: crypto.randomUUID(), type: 'page_view', path, ts: new Date().toISOString(), title: `Başlık ${path}`, ...extra });
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

beforeAll(async () => {
  h = await createHarness();
  await h.app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(h.app.getHttpServer().address() as AddressInfo).port}`;
  await createUser(h, 'crm@example.com', ['CRM_MANAGER']);
  await createUser(h, 'content@example.com', ['CONTENT_MANAGER']);
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await h.close();
});

describe('Realtime live visitors (/agent)', () => {
  it('refuses anonymous sockets and staff without analytics.read', async () => {
    const anon = connect({});
    expect(await next<{ code: string }>(anon, 'error:auth')).toEqual({ code: 'UNAUTHENTICATED' });
    const content = await mobileLogin(h, 'content@example.com');
    const denied = connect({ token: content.accessToken });
    expect(await next<{ code: string }>(denied, 'error:auth')).toEqual({ code: 'FORBIDDEN' });
  });

  it('streams visitors as they browse; heartbeats keep them live without storing events', async () => {
    const { cookie } = await webLogin(h, 'crm@example.com'); // browser-style cookie auth
    const socket = connect({ cookie });
    const initial = await next<Snapshot>(socket, 'presence:snapshot');
    expect(initial.count).toBe(0);

    const visitorId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const collect = (events: unknown[]) => h.http().post('/api/v1/collect').set('user-agent', UA).send({ visitorId, sessionId, consent: true, events }).expect(202);

    await collect([view('/egitimler', { utm: { source: 'instagram' } })]);
    const s1 = await next<Snapshot>(socket, 'presence:snapshot', (s) => s.count === 1);
    expect(s1.visitors[0]).toMatchObject({ visitorId, path: '/egitimler', pageViews: 1, source: 'instagram', device: 'MOBILE', contact: null });

    await collect([view('/iletisim')]);
    const s2 = await next<Snapshot>(socket, 'presence:snapshot', (s) => s.visitors[0]?.path === '/iletisim');
    expect(s2.visitors[0]).toMatchObject({ pageViews: 2, source: 'instagram' });

    const before = await h.prisma.analyticsEvent.count();
    await collect([{ id: crypto.randomUUID(), type: 'heartbeat', path: '/iletisim', ts: new Date().toISOString() }]);
    await h.jobs.drain();
    expect(await h.prisma.analyticsEvent.count()).toBe(before);
  });

  it('disconnects a socket once its session is logged out', async () => {
    const login = await mobileLogin(h, 'crm@example.com');
    const socket = connect({ token: login.accessToken });
    await next(socket, 'presence:snapshot');
    await h.http().post('/api/v1/auth/logout').set('authorization', `Bearer ${login.accessToken}`).set('x-client', 'mobile').send({ refreshToken: login.refreshToken }).expect(200);
    // Revalidation runs every minute; trigger it directly instead of waiting.
    const { AgentGateway } = await import('../src/modules/analytics/agent.gateway.js');
    const gone = next<{ code: string }>(socket, 'error:auth');
    await (h.app.get(AgentGateway) as unknown as { revalidate: () => Promise<void> }).revalidate();
    expect(await gone).toEqual({ code: 'SESSION_EXPIRED' });
  });
});
