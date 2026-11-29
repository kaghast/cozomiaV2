import { Module } from '@nestjs/common';
import { CommunicationModule, CommunicationWorkerModule } from '../communication/communication.module.js';
import { MyDataRequestsController, PrivacyAdminController } from './privacy.controllers.js';
import { PrivacyService } from './privacy.service.js';
import { PrivacyRetention } from './retention.service.js';

/** KVKK data subject requests and retention (ADR-036). */
@Module({
  imports: [CommunicationModule],
  controllers: [MyDataRequestsController, PrivacyAdminController],
  providers: [PrivacyService, PrivacyRetention],
})
export class PrivacyModule {}

/** Worker: the retention sweep. */
@Module({ imports: [CommunicationWorkerModule], providers: [PrivacyService, PrivacyRetention] })
export class PrivacyWorkerModule {}
