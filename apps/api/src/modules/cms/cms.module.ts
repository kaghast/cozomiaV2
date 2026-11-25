import { Inject, Injectable, Module, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Logger } from 'pino';
import { LOGGER } from '../../common/logging/logger.js';
import { PostsController, PagesController, SiteAdminController, SubmissionsController, TaxonomiesController } from './cms.controllers.js';
import { CollectionsAdminController, PublicCollectionsController } from './collections.controller.js';
import { CollectionsService } from './collections.service.js';
import { MediaAdminController, MediaFilesController } from './media.controller.js';
import { MediaService } from './media.service.js';
import { PagesService } from './pages.service.js';
import { PostsService } from './posts.service.js';
import { PublicContentController } from './public.controller.js';
import { RedirectsService } from './redirects.service.js';
import { RevalidateService } from './revalidate.service.js';
import { SiteService } from './site.service.js';

const services = [MediaService, PagesService, PostsService, RedirectsService, RevalidateService, SiteService, CollectionsService];

/**
 * Publishes due scheduled content once a minute (public reads also promote lazily, so a
 * scheduled page is never served late even if this timer is not running).
 */
@Injectable()
export class SchedulePromoter implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly pages: PagesService,
    private readonly posts: PostsService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onApplicationBootstrap() {
    if (process.env.APP_ENV === 'test') return;
    this.timer = setInterval(() => {
      Promise.all([this.pages.promoteDue(), this.posts.promoteDue()]).catch((err: unknown) => this.logger.error({ err }, 'Schedule promotion failed'));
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
    PostsController,
    TaxonomiesController,
    SiteAdminController,
    SubmissionsController,
    MediaAdminController,
    MediaFilesController,
    PublicContentController,
    CollectionsAdminController,
    PublicCollectionsController,
  ],
  providers: [...services, SchedulePromoter],
  exports: services,
})
export class CmsModule {}

/** Worker side: services (revalidation job handler, schedule promotion) without controllers. */
@Module({ providers: [...services, SchedulePromoter], exports: services })
export class CmsWorkerModule {}
