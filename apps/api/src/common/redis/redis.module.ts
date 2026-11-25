import {
  Global,
  Inject,
  Injectable,
  Module,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

/**
 * Optional Redis connection. `client` is null when REDIS_URL is unset (local dev without
 * Docker, unit tests); production config validation makes REDIS_URL mandatory.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis | null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.client = config.REDIS_URL
      ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false })
      : null;
  }

  /** New dedicated connection (BullMQ workers need their own blocking connection). */
  duplicate(): Redis {
    if (!this.config.REDIS_URL) throw new Error('REDIS_URL is not configured');
    return new Redis(this.config.REDIS_URL, { maxRetriesPerRequest: null });
  }

  /** 'disabled' when Redis is not configured (dev/test inline mode). */
  async ping(): Promise<boolean | 'disabled'> {
    if (!this.client) return 'disabled';
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async onModuleDestroy() {
    await this.client?.quit().catch(() => undefined);
  }
}

@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
