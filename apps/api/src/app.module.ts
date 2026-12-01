import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { type Logger } from 'pino';
import { ConfigModule } from './config/config.module.js';
import { type AppConfig } from './config/env.js';
import { JobsModule } from './common/jobs/jobs.service.js';
import { LoggingModule } from './common/logging/logger.js';
import { MailModule } from './common/mail/mail.service.js';
import { PrismaModule } from './common/prisma/prisma.service.js';
import { RedisModule, RedisService } from './common/redis/redis.module.js';
import { StorageModule } from './common/storage/storage.service.js';
import { RedisThrottlerStorage } from './common/throttle/redis-throttler.storage.js';
import { ClientIpThrottlerGuard } from './common/throttle/throttler.guard.js';
import { AnalyticsModule, AnalyticsWorkerModule } from './modules/analytics/analytics.module.js';
import { CmsModule, CmsWorkerModule } from './modules/cms/cms.module.js';
import { CommerceModule, CommerceWorkerModule } from './modules/commerce/commerce.module.js';
import { CommunicationModule, CommunicationWorkerModule } from './modules/communication/communication.module.js';
import { PrivacyModule, PrivacyWorkerModule } from './modules/privacy/privacy.module.js';
import { CrmModule } from './modules/crm/crm.module.js';
import { LmsModule, LmsWorkerModule } from './modules/lms/lms.module.js';
import { AuthGuard, IdentityCoreModule, IdentityModule } from './modules/identity/index.js';
import { SystemCoreModule, SystemModule } from './modules/system/index.js';

/** Infrastructure shared by the HTTP app and the worker. */
function coreImports(config: AppConfig, logger: Logger) {
  return [
    ConfigModule.forRoot(config),
    LoggingModule.forRoot(logger),
    PrismaModule,
    RedisModule,
    JobsModule,
    MailModule,
    StorageModule,
  ];
}

@Module({})
export class AppModule {
  static forRoot(config: AppConfig, logger: Logger): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ...coreImports(config, logger),
        ThrottlerModule.forRootAsync({
          inject: [RedisService],
          useFactory: (redis: RedisService) => ({
            throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
            ...(redis.client ? { storage: new RedisThrottlerStorage(redis.client) } : {}),
          }),
        }),
        SystemModule,
        IdentityModule,
        CmsModule,
        CrmModule,
        AnalyticsModule,
        CommerceModule,
        LmsModule,
        CommunicationModule,
        PrivacyModule,
      ],
      providers: [
        // Order matters: rate limiting runs before authentication.
        { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
        { provide: APP_GUARD, useExisting: AuthGuard },
      ],
    };
  }
}

/**
 * Worker process: no HTTP controllers. Modules whose services register job handlers or
 * outbox subscribers must be imported here as well.
 */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, logger: Logger): DynamicModule {
    return {
      module: WorkerModule,
      imports: [...coreImports(config, logger), SystemCoreModule, IdentityCoreModule, CmsWorkerModule, AnalyticsWorkerModule, CommerceWorkerModule, LmsWorkerModule, CommunicationWorkerModule, PrivacyWorkerModule],
    };
  }
}
