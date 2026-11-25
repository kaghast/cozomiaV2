import { COOKIES } from '@cozomia/shared';
import { Inject, type OnModuleDestroy } from '@nestjs/common';
import { type OnGatewayConnection, type OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { type Logger } from 'pino';
import { type Namespace, type Socket } from 'socket.io';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AccessService, AuthGuard, type AuthUser } from '../identity/index.js';
import { type PresenceEntry, PresenceService } from './presence.service.js';

const ROOM_BASIC = 'presence';
/** Same feed plus the linked CRM contact's name — only for viewers who may read CRM data. */
const ROOM_CRM = 'presence:crm';
const TICK_MS = 2_000;
const REAUTH_MS = 60_000;

export interface LiveVisitor extends Omit<PresenceEntry, 'authenticated'> {
  contact: { id: string; name: string } | null;
}

export interface LiveSnapshot {
  at: number;
  count: number;
  visitors: LiveVisitor[];
}

interface SocketData {
  token: string;
  via: AuthUser['via'];
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header?.split(';') ?? []) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/**
 * `/agent` namespace — staff realtime channel (ARCHITECTURE §6). Today: the live visitors feed
 * for `analytics.read`; the chat inbox joins it in Phase 5.
 *
 * Auth: access-token cookie (browser, sent with `withCredentials`) or `auth.token` (bearer).
 * Sockets are re-checked every minute, so logout, suspension or token expiry disconnects them;
 * the client refreshes its session and reconnects.
 *
 * Fan-out: each replica polls the shared presence store while it has watchers and pushes a
 * snapshot only when it changed — no cross-replica pub/sub needed for this feed.
 */
@WebSocketGateway({ namespace: '/agent' })
export class AgentGateway implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy {
  @WebSocketServer() private readonly ns!: Namespace;
  private tick?: NodeJS.Timeout;
  private reauth?: NodeJS.Timeout;
  private last = { basic: '', crm: '' };
  private busy = false;

  constructor(
    private readonly guard: AuthGuard,
    private readonly access: AccessService,
    private readonly presence: PresenceService,
    private readonly prisma: PrismaService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  afterInit() {
    this.tick = setInterval(() => void this.broadcast(), TICK_MS);
    this.reauth = setInterval(() => void this.revalidate(), REAUTH_MS);
    this.tick.unref();
    this.reauth.unref();
  }

  onModuleDestroy() {
    clearInterval(this.tick);
    clearInterval(this.reauth);
  }

  async handleConnection(socket: Socket) {
    const auth = socket.handshake.auth as { token?: unknown } | undefined;
    const bearer = typeof auth?.token === 'string' ? auth.token : undefined;
    const token = bearer ?? parseCookies(socket.handshake.headers.cookie)[COOKIES.access];
    const via: AuthUser['via'] = bearer ? 'bearer' : 'cookie';
    const user = token ? await this.guard.authenticate(token, via).catch(() => null) : null;
    if (!user || !this.access.can(user, ['analytics.read'])) {
      socket.emit('error:auth', { code: user ? 'FORBIDDEN' : 'UNAUTHENTICATED' });
      socket.disconnect(true);
      return;
    }
    (socket.data as SocketData) = { token: token!, via };
    const crm = this.access.can(user, ['crm.read']);
    await socket.join(crm ? ROOM_CRM : ROOM_BASIC);
    const snap = await this.snapshot();
    socket.emit('presence:snapshot', crm ? snap : redact(snap));
  }

  private async revalidate() {
    for (const socket of await this.ns.fetchSockets()) {
      const data = socket.data as SocketData | undefined;
      const user = data ? await this.guard.authenticate(data.token, data.via).catch(() => null) : null;
      if (!user || !this.access.can(user, ['analytics.read'])) {
        socket.emit('error:auth', { code: 'SESSION_EXPIRED' });
        socket.disconnect(true);
      }
    }
  }

  private async broadcast() {
    if (this.busy) return;
    const watchers = (this.ns.adapter.rooms.get(ROOM_BASIC)?.size ?? 0) + (this.ns.adapter.rooms.get(ROOM_CRM)?.size ?? 0);
    if (!watchers) return;
    this.busy = true;
    try {
      const snap = await this.snapshot();
      const basic = redact(snap);
      // Compare without the timestamp so an idle site sends nothing.
      const keyCrm = JSON.stringify(snap.visitors);
      const keyBasic = JSON.stringify(basic.visitors);
      if (keyCrm !== this.last.crm) this.ns.to(ROOM_CRM).emit('presence:snapshot', snap);
      if (keyBasic !== this.last.basic) this.ns.to(ROOM_BASIC).emit('presence:snapshot', basic);
      this.last = { crm: keyCrm, basic: keyBasic };
    } catch (err) {
      this.logger.warn({ err }, 'Presence broadcast failed');
    } finally {
      this.busy = false;
    }
  }

  async snapshot(): Promise<LiveSnapshot> {
    const entries = await this.presence.list();
    const linked = entries.length
      ? await this.prisma.visitor.findMany({
          where: { id: { in: entries.map((e) => e.visitorId) }, contactId: { not: null } },
          select: { id: true, contact: { select: { id: true, firstName: true, lastName: true, deletedAt: true } } },
        })
      : [];
    const contacts = new Map(linked.filter((v) => v.contact && !v.contact.deletedAt).map((v) => [v.id, { id: v.contact!.id, name: `${v.contact!.firstName} ${v.contact!.lastName}`.trim() }]));
    return {
      at: Date.now(),
      count: entries.length,
      visitors: entries.map(({ authenticated: _a, ...e }) => ({ ...e, contact: contacts.get(e.visitorId) ?? null })),
    };
  }
}

function redact(s: LiveSnapshot): LiveSnapshot {
  return { ...s, visitors: s.visitors.map((v) => ({ ...v, contact: null })) };
}

