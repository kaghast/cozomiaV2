import { Global, Inject, Injectable, Module, type OnModuleInit } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { JobsService } from '../jobs/jobs.service.js';
import { LOGGER } from '../logging/logger.js';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Transport-agnostic mail sender. `log` prints the message (dev without SMTP),
 * `memory` keeps it in `outbox` (tests). Delivery is always triggered from a background job.
 */
@Injectable()
export class MailService {
  private readonly transporter: Transporter | null;
  /** Only populated with MAIL_TRANSPORT=memory. */
  readonly outbox: MailMessage[] = [];

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.transporter =
      config.MAIL_TRANSPORT === 'smtp' && config.SMTP_URL ? createTransport(config.SMTP_URL) : null;
  }

  async send(message: MailMessage): Promise<void> {
    switch (this.config.MAIL_TRANSPORT) {
      case 'memory':
        this.outbox.push(message);
        return;
      case 'log':
        this.logger.info(
          { mail: { to: message.to, subject: message.subject }, body: message.text },
          'Mail (log transport — not delivered)',
        );
        return;
      case 'smtp':
        await this.transporter!.sendMail({ from: this.config.MAIL_FROM, ...message });
    }
  }
}

export const MAIL_SEND_JOB = 'mail.send';

/** Registers the delivery job; callers enqueue `mail.send` instead of sending inline. */
@Injectable()
export class MailJobs implements OnModuleInit {
  constructor(
    private readonly jobs: JobsService,
    private readonly mail: MailService,
  ) {}

  onModuleInit() {
    this.jobs.register<MailMessage>({
      queue: 'mail',
      name: MAIL_SEND_JOB,
      attempts: 5,
      handler: (message) => this.mail.send(message),
    });
  }

  /** Queue a message for delivery (never blocks the request on SMTP). */
  queue(message: MailMessage) {
    return this.jobs.enqueue(MAIL_SEND_JOB, message);
  }
}

@Global()
@Module({ providers: [MailService, MailJobs], exports: [MailService, MailJobs] })
export class MailModule {}
