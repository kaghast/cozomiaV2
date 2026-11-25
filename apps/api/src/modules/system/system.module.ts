import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { OutboxService } from './outbox.service.js';
import { HealthController, SystemAdminController } from './system.controllers.js';

@Global()
@Module({
  controllers: [HealthController, SystemAdminController],
  providers: [AuditService, OutboxService],
  exports: [AuditService, OutboxService],
})
export class SystemModule {}

/** Worker-side variant: services only, no HTTP controllers. */
@Global()
@Module({ providers: [AuditService, OutboxService], exports: [AuditService, OutboxService] })
export class SystemCoreModule {}
