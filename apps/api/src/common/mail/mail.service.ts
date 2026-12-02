import { Global, Inject, Injectable, Module, type OnModuleInit } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { JobsService } from '../jobs/jobs.service.js';
import { LOGGER } from '../logging/logger.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { brandFooter, brandHeader, brandText, MAIL_FOOTER, MAIL_HEADER, type MailBrand } from './layout.js';

const BRAND_TTL_MS = 5 * 60_000;
const SOCIAL_LABELS: Record<string, string> = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'X' };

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

  private brandCache: { at: number; brand: MailBrand } | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly prisma: PrismaService,
  ) {
    this.transporter =
      config.MAIL_TRANSPORT === 'smtp' && config.SMTP_URL ? createTransport(config.SMTP_URL) : null;
  }

  /** Logo and contact channels from Site ayarları (cached for five minutes), ADR-057. */
  private async brand(): Promise<MailBrand> {
    if (this.brandCache && Date.now() - this.brandCache.at < BRAND_TTL_MS) return this.brandCache.brand;
    const row = await this.prisma.setting.findUnique({ where: { key: 'site' } }).catch(() => null);
    const v = (row?.value ?? {}) as { siteName?: string; contactEmail?: string; contactPhone?: string; address?: string; social?: Record<string, string> };
    const brand: MailBrand = {
      siteName: v.siteName || 'Cozomia',
      origin: this.config.WEB_ORIGIN.replace(/\/$/, ''),
      email: v.contactEmail ?? '',
      phone: v.contactPhone ?? '',
      address: v.address ?? '',
      social: Object.entries(v.social ?? {}).flatMap(([k, href]) => (href && SOCIAL_LABELS[k] ? [{ label: SOCIAL_LABELS[k], href }] : [])),
    };
    this.brandCache = { at: Date.now(), brand };
    return brand;
  }

  /** Fills the header/footer markers of `mailShell` and appends the contact block to the text part. */
  async branded(message: MailMessage): Promise<MailMessage> {
    if (!message.html.includes(MAIL_HEADER) && !message.html.includes(MAIL_FOOTER)) return message;
    const b = await this.brand();
    return { ...message, html: message.html.replace(MAIL_HEADER, brandHeader(b)).replace(MAIL_FOOTER, brandFooter(b)), text: `${message.text}

${brandText(b)}` };
  }

  async send(raw: MailMessage): Promise<void> {
    const message = await this.branded(raw);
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
