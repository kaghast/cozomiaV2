import { Module } from '@nestjs/common';
import { type Logger } from 'pino';
import { LOGGER } from '../../common/logging/logger.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { CrmModule } from '../crm/crm.module.js';
import { ChatService } from './chat.service.js';
import { InboxController, IysController, NotificationsController, PublicChatController, PushController, WhatsappWebhookController } from './communication.controllers.js';
import { ChatGateway, InboxGateway, UserGateway, VisitorGateway } from './communication.gateways.js';
import { InvitationsService } from './invitations.service.js';
import { createIysProvider, IYS_PROVIDER, IysService } from './iys.service.js';
import { NotificationsService } from './notifications.service.js';
import { PushService } from './push.service.js';
import { RealtimeService } from './realtime.service.js';
import { createWhatsappProvider, WHATSAPP_PROVIDER } from './whatsapp.provider.js';
import { WhatsappSender } from './whatsapp.sender.js';
import { WhatsappService } from './whatsapp.service.js';

const whatsappProvider = { provide: WHATSAPP_PROVIDER, inject: [APP_CONFIG, LOGGER], useFactory: (c: AppConfig, l: Logger) => createWhatsappProvider(c, l) };
const iysProvider = { provide: IYS_PROVIDER, inject: [APP_CONFIG], useFactory: (c: AppConfig) => createIysProvider(c) };

/** Phase 5 — live chat, WhatsApp, invitations, notification center, web push, İYS (ADR-034/035). */
@Module({
  imports: [CrmModule, AnalyticsModule],
  controllers: [PublicChatController, InboxController, NotificationsController, WhatsappWebhookController, PushController, IysController],
  providers: [
    RealtimeService,
    PushService,
    NotificationsService,
    ChatService,
    InvitationsService,
    whatsappProvider,
    WhatsappService,
    WhatsappSender,
    iysProvider,
    IysService,
    ChatGateway,
    InboxGateway,
    UserGateway,
    VisitorGateway,
  ],
  exports: [NotificationsService, RealtimeService],
})
export class CommunicationModule {}

/** Worker: notifications and push from jobs, WhatsApp delivery, the İYS sweep (realtime goes through the Redis emitter). */
@Module({
  providers: [RealtimeService, PushService, NotificationsService, whatsappProvider, WhatsappSender, iysProvider, IysService],
  exports: [NotificationsService],
})
export class CommunicationWorkerModule {}
