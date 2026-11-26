import { COOKIES, type PermissionKey } from '@cozomia/shared';
import { type OnModuleDestroy } from '@nestjs/common';
import { ConnectedSocket, MessageBody, type OnGatewayConnection, type OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { type Namespace, type Socket } from 'socket.io';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AccessService, AuthGuard, type AuthUser } from '../identity/index.js';
import { ChatService } from './chat.service.js';
import { NotificationsService } from './notifications.service.js';
import { RealtimeService, rooms } from './realtime.service.js';

export const CHAT_COOKIE = 'cz_chat';
const REAUTH_MS = 60_000;

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header?.split(';') ?? []) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

interface Handshake {
  token: string | null;
  via: AuthUser['via'];
  cookies: Record<string, string>;
  auth: Record<string, unknown>;
}

function handshake(socket: Socket): Handshake {
  const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
  const cookies = parseCookies(socket.handshake.headers.cookie);
  const bearer = typeof auth.token === 'string' ? auth.token : null;
  return { token: bearer ?? cookies[COOKIES.access] ?? null, via: bearer ? 'bearer' : 'cookie', cookies, auth };
}

function reject(socket: Socket, code: string) {
  socket.emit('error:auth', { code });
  socket.disconnect(true);
}

/** Periodically re-checks staff/user sockets so logout or suspension disconnects them. */
abstract class AuthedGateway implements OnGatewayInit, OnModuleDestroy {
  protected abstract readonly ns: Namespace;
  private timer?: NodeJS.Timeout;
  protected abstract readonly permission: PermissionKey | null;

  constructor(
    protected readonly guard: AuthGuard,
    protected readonly access: AccessService,
  ) {}

  afterInit() {
    this.timer = setInterval(() => void this.revalidate(), REAUTH_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  protected async authenticate(socket: Socket): Promise<AuthUser | null> {
    const h = handshake(socket);
    const user = h.token ? await this.guard.authenticate(h.token, h.via).catch(() => null) : null;
    if (!user) {
      reject(socket, 'UNAUTHENTICATED');
      return null;
    }
    if (this.permission && !this.access.can(user, [this.permission])) {
      reject(socket, 'FORBIDDEN');
      return null;
    }
    socket.data = { token: h.token, via: h.via, userId: user.id, name: user.email };
    return user;
  }

  private async revalidate() {
    for (const s of await this.ns.local.fetchSockets()) {
      const d = s.data as { token?: string; via?: AuthUser['via'] } | undefined;
      const user = d?.token ? await this.guard.authenticate(d.token, d.via ?? 'cookie').catch(() => null) : null;
      if (!user || (this.permission && !this.access.can(user, [this.permission]))) {
        s.emit('error:auth', { code: 'SESSION_EXPIRED' });
        s.disconnect(true);
      }
    }
  }
}

/** `/inbox` — agents with chat.handle: conversation list updates, new messages, typing. */
@WebSocketGateway({ namespace: '/inbox' })
export class InboxGateway extends AuthedGateway implements OnGatewayConnection {
  @WebSocketServer() protected readonly ns!: Namespace;
  protected readonly permission = 'chat.handle' as const;

  constructor(
    guard: AuthGuard,
    access: AccessService,
    private readonly realtime: RealtimeService,
    private readonly prisma: PrismaService,
  ) {
    super(guard, access);
  }

  override afterInit() {
    super.afterInit();
    this.realtime.register('/inbox', this.ns);
  }

  async handleConnection(socket: Socket) {
    const user = await this.authenticate(socket);
    if (!user) return;
    const profile = await this.prisma.userProfile.findUnique({ where: { userId: user.id }, select: { firstName: true } });
    socket.data.name = profile?.firstName || user.email;
    await socket.join([rooms.agents, rooms.user(user.id)]);
  }

  @SubscribeMessage('typing')
  typing(@ConnectedSocket() socket: Socket, @MessageBody() body: { conversationId?: unknown }) {
    if (typeof body?.conversationId !== 'string' || !socket.rooms.has(rooms.agents)) return;
    this.realtime.emit('/chat', rooms.conversation(body.conversationId), 'typing', { agent: (socket.data as { name?: string }).name ?? null });
    socket.to(rooms.agents).emit('typing', { conversationId: body.conversationId, from: 'agent', name: (socket.data as { name?: string }).name ?? null });
  }
}

/** `/user` — any signed-in user: notification bell updates. */
@WebSocketGateway({ namespace: '/user' })
export class UserGateway extends AuthedGateway implements OnGatewayConnection {
  @WebSocketServer() protected readonly ns!: Namespace;
  protected readonly permission = null;

  constructor(
    guard: AuthGuard,
    access: AccessService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {
    super(guard, access);
  }

  override afterInit() {
    super.afterInit();
    this.realtime.register('/user', this.ns);
  }

  async handleConnection(socket: Socket) {
    const user = await this.authenticate(socket);
    if (!user) return;
    await socket.join(rooms.user(user.id));
    socket.emit('notification:unread', { unread: await this.notifications.unreadCount(user.id) });
  }
}

/**
 * `/chat` — the website widget (or the app). Identifies the customer by the conversation cookie
 * (anonymous) or the login, and joins only that conversation's room.
 */
@WebSocketGateway({ namespace: '/chat' })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer() private readonly ns!: Namespace;

  constructor(
    private readonly guard: AuthGuard,
    private readonly chat: ChatService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit() {
    this.realtime.register('/chat', this.ns);
  }

  async handleConnection(socket: Socket) {
    const h = handshake(socket);
    const user = h.token ? await this.guard.authenticate(h.token, h.via).catch(() => null) : null;
    const chatToken = typeof h.auth.chatToken === 'string' ? h.auth.chatToken : (h.cookies[CHAT_COOKIE] ?? null);
    const conv = await this.chat.findForCustomer({ user, token: chatToken });
    if (!conv) return reject(socket, 'NO_CONVERSATION');
    socket.data = { conversationId: conv.id };
    await socket.join(rooms.conversation(conv.id));
  }

  @SubscribeMessage('typing')
  typing(@ConnectedSocket() socket: Socket) {
    const id = (socket.data as { conversationId?: string }).conversationId;
    if (id) this.realtime.emit('/inbox', rooms.agents, 'typing', { conversationId: id, from: 'customer' });
  }
}
