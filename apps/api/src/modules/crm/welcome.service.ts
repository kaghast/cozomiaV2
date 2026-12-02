import { Inject, Injectable } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { LOGGER } from '../../common/logging/logger.js';
import { MailJobs } from '../../common/mail/mail.service.js';
import { welcomeMail } from '../../common/mail/templates.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { ActivityService } from './activity.service.js';

export const WELCOME_ACTIVITY = 'WELCOME_EMAIL_SENT';

/**
 * Welcome e-mail for a contact who left their address on any site form or in live chat (ADR-056).
 * Sent once per contact (the timeline entry is the marker), never to people who already have an
 * account (they got the sign-up mails) and never to blocked or deleted contacts.
 */
@Injectable()
export class WelcomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly mail: MailJobs,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async send(contactId: string, source: { kind: 'form'; title: string } | { kind: 'chat' }) {
    try {
      const contact = await this.prisma.contact.findUnique({ where: { id: contactId }, select: { id: true, email: true, firstName: true, userId: true, deletedAt: true } });
      if (!contact?.email || contact.deletedAt || contact.userId) return false;
      if (await this.prisma.crmActivity.count({ where: { contactId, type: WELCOME_ACTIVITY } })) return false;
      // Marker first: a retry or a parallel submission never mails twice.
      await this.activity.record({ contactId, type: WELCOME_ACTIVITY, channel: 'EMAIL', metadata: { source: source.kind === 'form' ? source.title : 'Canlı destek' } });
      const origin = this.config.WEB_ORIGIN.replace(/\/$/, '');
      const first = /\S+@\S+/.test(contact.firstName) ? '' : contact.firstName;
      await this.mail.queue(welcomeMail(contact.email, first, source, { programs: `${origin}/egitimler`, site: origin }));
      return true;
    } catch (err) {
      // A welcome is a courtesy: never fail the form or the chat because of it.
      this.logger.warn({ err, contactId }, 'Welcome e-mail not queued');
      return false;
    }
  }
}
