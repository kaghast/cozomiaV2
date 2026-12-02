import { Inject, Injectable, Module, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Logger } from 'pino';
import { LOGGER } from '../../common/logging/logger.js';
import { PagesController, SiteAdminController, SubmissionsController } from './cms.controllers.js';
import { CollectionsAdminController, PublicCollectionsController } from './collections.controller.js';
import { CollectionsService } from './collections.service.js';
import { MediaAdminController, MediaFilesController } from './media.controller.js';
import { MediaService } from './media.service.js';
import { PageTransferService } from './page-transfer.service.js';
import { PagesService } from './pages.service.js';
import { PublicContentController } from './public.controller.js';
import { RedirectsService } from './redirects.service.js';
import { MyRequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';
import { RevalidateService } from './revalidate.service.js';
import { SiteService } from './site.service.js';

const services = [MediaService, PagesService, PageTransferService, RedirectsService, RevalidateService, SiteService, CollectionsService, RequestsService];

/**
 * Publishes due scheduled content once a minute (public reads also promote lazily, so a
 * scheduled page is never served late even if this timer is not running).
 */
@Injectable()
export class SchedulePromoter implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly pages: PagesService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (process.env.APP_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.pages.promoteDue().catch((err: unknown) => this.logger.error({ err }, 'Schedule promotion failed'));
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}

@Module({
  controllers: [
    PagesController,
    SiteAdminController,
    SubmissionsController,
    MediaAdminController,
    MediaFilesController,
    PublicContentController,
    CollectionsAdminController,
    PublicCollectionsController,
    MyRequestsController,
  ],
  providers: [...services, SchedulePromoter],
  exports: services,
})
export class CmsModule {}

/** Worker side: services (revalidation job handler, schedule promotion) without controllers. */
@Module({ providers: [...services, SchedulePromoter], exports: services })
export class CmsWorkerModule {}
