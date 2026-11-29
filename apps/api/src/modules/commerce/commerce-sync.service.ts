import { NotificationsService } from '../communication/notifications.service.js';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { ActivityService } from '../crm/activity.service.js';
import { OutboxService } from '../system/index.js';
import { orderPaidMail } from './commerce.mails.js';
import { INVOICE_PROVIDER, type InvoiceProvider } from './invoice.provider.js';

type Payload = Record<string, unknown>;

/**
 * Commerce side effects through the outbox (at-least-once; activities dedupe on the event id):
 * CRM timeline entries, contact lifecycle → CUSTOMER, confirmation e-mail, invoice hand-off.
 */
@Injectable()
export class CommerceSyncService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    @Inject(INVOICE_PROVIDER) private readonly invoices: InvoiceProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit() {
    this.outbox.subscribe('commerce.order.placed', (e) => this.timeline(e.id, e.payload, 'ORDER_PLACED', e.createdAt));
    this.outbox.subscribe('commerce.checkout.started', (e) => this.timeline(e.id, e.payload, 'CHECKOUT_STARTED', e.createdAt));
    this.outbox.subscribe('commerce.payment.failed', (e) => this.timeline(e.id, e.payload, 'PAYMENT_FAILED', e.createdAt));
    this.outbox.subscribe('commerce.checkout.abandoned', (e) => this.timeline(e.id, e.payload, 'CHECKOUT_ABANDONED', e.createdAt));
    this.outbox.subscribe('commerce.order.refunded', (e) => this.timeline(e.id, e.payload, 'ORDER_REFUNDED', e.createdAt));
    this.outbox.subscribe('commerce.order.paid', (e) => this.onPaid(e.id, e.payload, e.createdAt));
  }

  private async timeline(eventId: string, p: Payload, type: string, at: Date) {
    const order = await this.prisma.order.findUnique({ where: { id: String(p.orderId) } });
    if (!order?.contactId) return;
    await this.activity.record({
      contactId: order.contactId,
      type,
      channel: 'PAYMENT',
      subjectType: 'order',
      subjectId: order.id,
      metadata: { number: order.number, totalMinor: order.totalMinor, ...(p.amountMinor ? { amountMinor: p.amountMinor } : {}), ...(p.code ? { code: p.code } : {}) },
      sourceEventId: eventId,
      occurredAt: at,
    });
  }

  private async onPaid(eventId: string, p: Payload, at: Date) {
    const order = await this.prisma.order.findUnique({ where: { id: String(p.orderId) }, include: { items: true, user: { include: { profile: true } } } });
    if (!order) return;
    if (await this.prisma.crmActivity.count({ where: { sourceEventId: eventId } })) return; // already handled
    if (order.contactId) {
      await this.prisma.$transaction(async (tx) => {
        await this.activity.record({ contactId: order.contactId!, type: 'ORDER_PAID', channel: 'PAYMENT', subjectType: 'order', subjectId: order.id, metadata: { number: order.number, totalMinor: order.totalMinor }, sourceEventId: eventId, occurredAt: at }, tx);
        await tx.contact.updateMany({ where: { id: order.contactId!, lifecycle: { in: ['LEAD', 'PROSPECT'] } }, data: { lifecycle: 'CUSTOMER' } });
      });
    }
    // Gift programmes granted with this order (ADR-041).
    const gifts = await this.prisma.enrollment.findMany({
      where: { source: 'GIFT', giftOf: { orderItem: { orderId: order.id } } },
      select: { program: { select: { title: true } } },
    });
    const giftNames = gifts.map((g) => g.program.title);
    await this.notifications.notify({
      userId: order.userId,
      event: 'ORDER_PAID',
      title: `Ödemeniz alındı: ${order.number}`,
      body: giftNames.length
        ? `Siparişiniz onaylandı. Hediye: ${giftNames.join(', ')} (ömür boyu erişim). Eğitimlerinize Eğitimlerim sayfasından ulaşabilirsiniz.`
        : 'Siparişiniz onaylandı. Eğitimlerinize Eğitimlerim sayfasından ulaşabilirsiniz.',
      link: '/hesabim/siparisler',
      mail: orderPaidMail(order.user.email, order.user.profile?.firstName ?? '', order, `${this.config.WEB_ORIGIN}/hesabim/siparisler`, giftNames),
    });
    if (order.totalMinor > 0) {
      const res = await this.invoices.issue(order).catch((err: Error) => ({ status: 'FAILED' as const, message: err.message }));
      await this.prisma.order.update({ where: { id: order.id }, data: { invoiceStatus: res.status, ...('number' in res && res.number ? { invoiceNumber: res.number } : {}) } });
      if (res.status === 'FAILED') this.logger.warn({ orderId: order.id }, 'Invoice issue failed');
    }
  }
}
