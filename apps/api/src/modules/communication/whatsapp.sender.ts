import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Logger } from 'pino';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RealtimeService, rooms } from './realtime.service.js';
import { WHATSAPP_PROVIDER, WHATSAPP_SEND_JOB, type WhatsappProvider, WhatsappSendError } from './whatsapp.provider.js';

const ATTEMPTS = 4;

/**
 * Delivers QUEUED outbound WhatsApp messages (api in inline-jobs mode, the worker otherwise).
 * Final errors (invalid number, template rejected, window closed…) mark the message FAILED with
 * Meta's reason; transient ones are retried with backoff. Agents see the status live.
 */
@Injectable()
export class WhatsappSender implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly realtime: RealtimeService,
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsappProvider,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit() {
    this.jobs.register<{ messageId: string }>({ queue: 'system', name: WHATSAPP_SEND_JOB, attempts: ATTEMPTS, logCompleted: false, handler: (p, job) => this.deliver(p.messageId, job.attempt) });
  }

  async deliver(messageId: string, attempt: number) {
    const m = await this.prisma.message.findUnique({ where: { id: messageId }, include: { conversation: { select: { externalThreadId: true } } } });
    if (!m || m.status !== 'QUEUED' || !m.conversation.externalThreadId) return;
    const to = m.conversation.externalThreadId;
    const tpl = (m.meta as { template?: { name: string; language: string; params: string[] } } | null)?.template;
    try {
      const r = tpl ? await this.provider.sendTemplate(to, tpl.name, tpl.language, tpl.params) : await this.provider.sendText(to, m.body);
      await this.prisma.message.update({ where: { id: m.id }, data: { status: 'SENT', externalId: r.externalId, error: null } });
      this.emit(m.conversationId, m.id, 'SENT', null);
    } catch (err) {
      const final = !(err instanceof WhatsappSendError) || !err.retryable || attempt >= ATTEMPTS;
      if (!final) throw err;
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 480);
      this.logger.warn({ messageId, error }, 'WhatsApp message failed');
      await this.prisma.message.update({ where: { id: m.id }, data: { status: 'FAILED', error } });
      this.emit(m.conversationId, m.id, 'FAILED', error);
    }
  }

  private emit(conversationId: string, messageId: string, status: string, error: string | null) {
    this.realtime.emit('/inbox', rooms.agents('WHATSAPP'), 'message:status', { conversationId, messageId, status, error });
  }
}
