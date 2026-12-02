import { adsQuerySchema, collectSchema, funnelQuerySchema, trafficQuerySchema } from '@cozomia/validation';
import { Body, Controller, Get, HttpCode, HttpStatus, Module, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { CrmModule, CrmWorkerModule } from '../crm/crm.module.js';
import { type AuthedRequest, Public, RequirePermissions, SkipCsrf } from '../identity/index.js';
import { AgentGateway } from './agent.gateway.js';
import { AnalyticsService } from './analytics.service.js';
import { PresenceService } from './presence.service.js';
import { AnalyticsRetention } from './retention.service.js';

function checkRange(from: Date, to: Date) {
  if (to < from) throw AppException.badRequest('VALIDATION_FAILED', 'Bitiş tarihi başlangıçtan önce olamaz.');
  if (to.getTime() - from.getTime() > 400 * 86400_000) throw AppException.badRequest('VALIDATION_FAILED', 'En fazla 400 günlük aralık seçilebilir.');
}

@ApiTags('analytics')
@Controller()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /**
   * Browser collector. Public; a logged-in visitor's session cookie (sent with credentials)
   * lets the ingest job link the pseudonymous visitor to the user's CRM contact.
   */
  @Public()
  @SkipCsrf()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('collect')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodBody(collectSchema)
  async collect(@Body(zodPipe(collectSchema)) body: z.output<typeof collectSchema>, @Req() req: AuthedRequest) {
    await this.analytics.enqueue(body, req.headers['user-agent'], req.user?.id ?? null);
    return { data: { status: 'accepted' } };
  }

  @Get('analytics/traffic')
  @RequirePermissions('analytics.read')
  @ApiZodQuery(trafficQuerySchema)
  async traffic(@Query(zodPipe(trafficQuerySchema)) q: z.output<typeof trafficQuerySchema>) {
    checkRange(q.from, q.to);
    return { data: await this.analytics.traffic(q.from, q.to) };
  }

  /** Ad traffic and the orders, forms and sign-ups it led to (ADR-059). */
  @Get('analytics/ads')
  @RequirePermissions('analytics.read')
  @ApiZodQuery(adsQuerySchema)
  async ads(@Query(zodPipe(adsQuerySchema)) q: z.output<typeof adsQuerySchema>) {
    checkRange(q.from, q.to);
    return { data: await this.analytics.ads(q) };
  }

  @Get('analytics/funnel')
  @RequirePermissions('analytics.read')
  @ApiZodQuery(funnelQuerySchema)
  async funnel(@Query(zodPipe(funnelQuerySchema)) q: z.output<typeof funnelQuerySchema>) {
    checkRange(q.from, q.to);
    return { data: await this.analytics.funnel(q) };
  }
}

@Module({ imports: [CrmModule], controllers: [AnalyticsController], providers: [AnalyticsService, PresenceService, AgentGateway, AnalyticsRetention], exports: [PresenceService] })
export class AnalyticsModule {}

/** Worker: the ingest job handler and the retention sweep. */
@Module({ imports: [CrmWorkerModule], providers: [AnalyticsService, PresenceService, AnalyticsRetention] })
export class AnalyticsWorkerModule {}
