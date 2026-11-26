import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module.js';
import { ChatService } from './chat.service.js';
import { InboxController, NotificationsController, PublicChatController } from './communication.controllers.js';
import { ChatGateway, InboxGateway, UserGateway } from './communication.gateways.js';
import { NotificationsService } from './notifications.service.js';
import { RealtimeService } from './realtime.service.js';

/** Phase 5A — live chat, agent inbox, notification center (ADR-034). */
@Module({
  imports: [CrmModule],
  controllers: [PublicChatController, InboxController, NotificationsController],
  providers: [RealtimeService, NotificationsService, ChatService, ChatGateway, InboxGateway, UserGateway],
  exports: [NotificationsService, RealtimeService],
})
export class CommunicationModule {}

/** Worker: notifications from jobs (realtime pushes go through the Redis emitter). */
@Module({ providers: [RealtimeService, NotificationsService], exports: [NotificationsService] })
export class CommunicationWorkerModule {}
