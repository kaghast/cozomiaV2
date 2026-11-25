import { Injectable } from '@nestjs/common';
import { RedisService } from '../../common/redis/redis.module.js';

/** A visitor counts as "on the site" for this long after their last signal (heartbeat every 30 s). */
export const PRESENCE_TTL_MS = 90_000;

export interface PresenceEntry {
  visitorId: string;
  sessionId: string;
  path: string;
  title: string | null;
  device: string;
  browser: string | null;
  source: string | null;
  /** First signal of this session seen by presence. */
  since: number;
  lastSeen: number;
  pageViews: number;
  authenticated: boolean;
}

export interface PresenceSignal {
  visitorId: string;
  sessionId: string;
  path: string;
  title?: string | null;
  device: string;
  browser: string | null;
  /** Referrer host / utm source of the session's first page view, if this batch has it. */
  source?: string | null;
  pageViews: number;
  authenticated: boolean;
  at: number;
}

const HASH = 'presence:visitors';
const ZSET = 'presence:seen';

/**
 * Who is on the site right now. Stored in Redis (shared by every api replica) when configured,
 * in process memory otherwise (dev/test). Holds only the pseudonymous visitor id and coarse
 * technical data, and only for visitors who accepted analytics.
 */
@Injectable()
export class PresenceService {
  private readonly memory = new Map<string, PresenceEntry>();
  private version = 0;

  constructor(private readonly redis: RedisService) {}

  /** Bumped on every change seen by this process; lets the gateway skip idle broadcasts. */
  get localVersion() {
    return this.version;
  }

  async touch(s: PresenceSignal): Promise<void> {
    const prev = await this.get(s.visitorId);
    const sameSession = prev?.sessionId === s.sessionId;
    const entry: PresenceEntry = {
      visitorId: s.visitorId,
      sessionId: s.sessionId,
      path: s.path,
      title: s.title ?? (sameSession && prev.path === s.path ? prev.title : null),
      device: s.device,
      browser: s.browser,
      source: sameSession ? prev.source : (s.source ?? null),
      since: sameSession ? prev.since : s.at,
      lastSeen: s.at,
      pageViews: (sameSession ? prev.pageViews : 0) + s.pageViews,
      authenticated: s.authenticated || (sameSession && prev.authenticated),
    };
    this.version++;
    const client = this.redis.client;
    if (!client) {
      this.memory.set(entry.visitorId, entry);
      return;
    }
    await client.multi().hset(HASH, entry.visitorId, JSON.stringify(entry)).zadd(ZSET, entry.lastSeen, entry.visitorId).exec();
  }

  /** Visitors seen within the TTL, most recent first. Expired entries are pruned on read. */
  async list(now = Date.now()): Promise<PresenceEntry[]> {
    const cutoff = now - PRESENCE_TTL_MS;
    const client = this.redis.client;
    if (!client) {
      for (const [id, e] of this.memory) if (e.lastSeen < cutoff) this.memory.delete(id);
      return [...this.memory.values()].sort((a, b) => b.lastSeen - a.lastSeen);
    }
    const expired = await client.zrangebyscore(ZSET, '-inf', `(${cutoff}`);
    if (expired.length) await client.multi().zrem(ZSET, ...expired).hdel(HASH, ...expired).exec();
    const ids = await client.zrevrangebyscore(ZSET, '+inf', cutoff, 'LIMIT', 0, 500);
    if (!ids.length) return [];
    const raw = await client.hmget(HASH, ...ids);
    return raw.flatMap((r) => (r ? [JSON.parse(r) as PresenceEntry] : []));
  }

  private async get(visitorId: string): Promise<PresenceEntry | undefined> {
    const client = this.redis.client;
    if (!client) return this.memory.get(visitorId);
    const raw = await client.hget(HASH, visitorId);
    return raw ? (JSON.parse(raw) as PresenceEntry) : undefined;
  }
}
