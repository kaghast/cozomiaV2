import { CommunicationModule, CommunicationWorkerModule } from '../communication/communication.module.js';
import { Inject, Injectable, Module, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { LOGGER } from '../../common/logging/logger.js';
import { CmsModule, CmsWorkerModule } from '../cms/cms.module.js';
import { CrmModule, CrmWorkerModule } from '../crm/crm.module.js';
import { CartService } from './cart.service.js';
import { CatalogService } from './catalog.service.js';
import { CommerceSyncService } from './commerce-sync.service.js';
import {
  CartController,
  CatalogAdminController,
  CheckoutController,
  OrdersAdminController,
  PaymentCallbackController,
  PublicCatalogController,
  PublicPromotionsController,
} from './commerce.controllers.js';
import { CouponsService } from './coupons.service.js';
import { INVOICE_PROVIDER, ManualInvoiceProvider } from './invoice.provider.js';
import { OrdersService } from './orders.service.js';
import { PricingRulesService } from './pricing-rules.service.js';
import { FakePaymentProvider } from './payments/fake.provider.js';
import { IyzicoCheckoutFormProvider } from './payments/iyzico.provider.js';
import { PaymentsService } from './payments/payments.service.js';
import { DisabledPaymentProvider, PAYMENT_PROVIDER } from './payments/provider.js';
import { RefundsService } from './payments/refunds.service.js';
import { RevenueService } from './revenue.service.js';

const RECONCILE_EVERY_MS = 60_000;

/**
 * Runs the payment reconciler + order expiry every minute in the worker; the api runs it only
 * in inline-jobs mode (dev, no worker). Transitions are idempotent and row-locked, so overlap
 * between processes is harmless.
 */
@Injectable()
export class PaymentReconciler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly payments: PaymentsService,
    private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (this.config.APP_ENV === 'test') return;
    if (process.env.SERVICE_NAME !== 'worker' && this.jobs.mode !== 'inline') return;
    this.timer = setInterval(() => void this.tick(), RECONCILE_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const r = await this.payments.reconcileDue();
      if (r.checked || r.expired) this.logger.info(r, 'Payment reconcile');
    } catch (err) {
      this.logger.error({ err }, 'Payment reconcile failed');
    } finally {
      this.running = false;
    }
  }
}

/** One provider instance per process (the fake keeps its state in memory). */
const providerFactory = {
  provide: PAYMENT_PROVIDER,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig) =>
    config.PAYMENT_PROVIDER === 'iyzico'
      ? new IyzicoCheckoutFormProvider({ apiKey: config.IYZICO_API_KEY!, secretKey: config.IYZICO_SECRET_KEY!, baseUrl: config.IYZICO_BASE_URL })
      : config.PAYMENT_PROVIDER === 'disabled'
        ? new DisabledPaymentProvider()
        : new FakePaymentProvider(config.API_PUBLIC_URL),
};

const services = [
  CatalogService,
  CouponsService,
  PricingRulesService,
  CartService,
  OrdersService,
  PaymentsService,
  RefundsService,
  RevenueService,
  CommerceSyncService,
  PaymentReconciler,
  providerFactory,
  { provide: INVOICE_PROVIDER, useClass: ManualInvoiceProvider },
];

@Module({
  imports: [CmsModule, CrmModule, CommunicationModule],
  controllers: [PublicCatalogController, PublicPromotionsController, CartController, CheckoutController, PaymentCallbackController, CatalogAdminController, OrdersAdminController],
  providers: services,
  exports: [PaymentsService, OrdersService],
})
export class CommerceModule {}

/** Worker: reconciler + outbox subscribers. */
@Module({ imports: [CmsWorkerModule, CrmWorkerModule, CommunicationWorkerModule], providers: services })
export class CommerceWorkerModule {}
