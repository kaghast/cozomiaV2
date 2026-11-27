import { type PermissionKey } from '@cozomia/shared';
import { Emitter } from '@socket.io/redis-emitter';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { type Redis } from 'ioredis';
import { type Namespace } from 'socket.io';
import { RedisService } from '../../common/redis/redis.module.js';

export type RealtimeNamespace = '/chat' | '/inbox' | '/user' | '/visitor';
export type InboxChannel = 'WEB_CHAT' | 'WHATSAPP';
export const INBOX_CHANNELS: InboxChannel[] = ['WEB_CHAT', 'WHATSAPP'];
/** Which permission lets an agent see a channel's conversations (ADR-035). */
export const INBOX_PERMISSION: Record<InboxChannel, PermissionKey> = { WEB_CHAT: 'chat.handle', WHATSAPP: 'whatsapp.handle' };

/**
 * One way to push realtime events from anywhere (HTTP handlers, jobs, the worker process).
 * In the API process gateways register their namespace and emits go through Socket.IO (with the
 * Redis adapter, every replica's sockets receive them). In the worker there is no Socket.IO
 * server, so emits go through the Redis emitter; without Redis they are dropped (clients also
 * re-fetch on reconnect/focus, so nothing is lost — only delayed).
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly namespaces = new Map<RealtimeNamespace, Namespace>();
  private emitter: Emitter | null = null;
  private emitterClient: Redis | null = null;

  constructor(private readonly redis: RedisService) {}

  register(name: RealtimeNamespace, ns: Namespace) {
    this.namespaces.set(name, ns);
  }

  emit(name: RealtimeNamespace, room: string | string[], event: string, payload: unknown) {
    const ns = this.namespaces.get(name);
    if (ns) {
      ns.to(room).emit(event, payload);
      return;
    }
    const emitter = this.workerEmitter();
    emitter?.of(name).to(room).emit(event, payload);
  }

  /** Sockets in a room across all replicas (needs the adapter for cross-replica counts). */
  async count(name: RealtimeNamespace, room: string): Promise<number> {
    const ns = this.namespaces.get(name);
    if (!ns) return 0;
    return (await ns.in(room).fetchSockets()).length;
  }

  private workerEmitter() {
    if (this.emitter || !this.redis.client) return this.emitter;
    this.emitterClient = this.redis.duplicate();
    this.emitter = new Emitter(this.emitterClient);
    return this.emitter;
  }

  onModuleDestroy() {
    this.emitterClient?.disconnect();
  }
}

export const rooms = {
  user: (id: string) => `user:${id}`,
  conversation: (id: string) => `conv:${id}`,
  /** Agents allowed to handle a channel. */
  agents: (channel: InboxChannel) => `agents:${channel}`,
  /** A site visitor's widget (proactive invitations). */
  visitor: (visitorId: string) => `visitor:${visitorId}`,
};
