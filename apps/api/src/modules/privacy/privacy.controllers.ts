import {
  dataRequestAdminCreateSchema,
  dataRequestCreateSchema,
  dataRequestEraseSchema,
  dataRequestListQuerySchema,
  dataRequestUpdateSchema,
} from '@cozomia/validation';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type Response } from 'express';
import { type z } from 'zod';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { type StoredObject } from '../../common/storage/storage.service.js';
import { type AuthUser, CurrentUser, RequirePermissions } from '../identity/index.js';
import { PrivacyService } from './privacy.service.js';
import { PrivacyRetention } from './retention.service.js';

type Out<S extends z.ZodType> = z.output<S>;
const id = new ParseUUIDPipe({ version: '7' });

function sendJsonFile(res: Response, f: { obj: StoredObject; fileName: string }) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.fileName)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (f.obj.size) res.setHeader('Content-Length', String(f.obj.size));
  f.obj.body.pipe(res);
}

/** Requester side (any signed-in user): KVKK Art. 11 requests. */
@ApiTags('privacy')
@Controller('me/data-requests')
export class MyDataRequestsController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return { data: await this.privacy.listMine(user.id) };
  }

  @Post()
  // Scaled like the auth limits (AUTH_RATE_LIMIT, default 10 → 5 per minute per IP).
  @Throttle({ default: { limit: () => Math.max(1, Math.round((5 * Number(process.env.AUTH_RATE_LIMIT ?? 10)) / 10)), ttl: 60_000 } })
  @ApiOperation({ summary: 'New request. EXPORT is generated at once; ERASURE needs the password and is processed by staff.' })
  @ApiZodBody(dataRequestCreateSchema)
  async create(@CurrentUser() user: AuthUser, @Body(zodPipe(dataRequestCreateSchema)) body: Out<typeof dataRequestCreateSchema>) {
    return { data: await this.privacy.create(user, body) };
  }

  @Get(':id/export')
  async download(@CurrentUser() user: AuthUser, @Param('id', id) requestId: string, @Res() res: Response) {
    sendJsonFile(res, await this.privacy.exportFile(requestId, user, false));
  }
}

/** Staff side (privacy.manage). */
@ApiTags('privacy')
@Controller('privacy')
export class PrivacyAdminController {
  constructor(
    private readonly privacy: PrivacyService,
    private readonly retention: PrivacyRetention,
  ) {}

  @Get('data-requests')
  @RequirePermissions('privacy.manage')
  @ApiZodQuery(dataRequestListQuerySchema)
  list(@Query(zodPipe(dataRequestListQuerySchema)) q: Out<typeof dataRequestListQuerySchema>) {
    return this.privacy.list(q);
  }

  @Post('data-requests')
  @RequirePermissions('privacy.manage')
  @ApiOperation({ summary: 'Log a request received outside the portal (e-mail, letter, KEP)' })
  @ApiZodBody(dataRequestAdminCreateSchema)
  async create(@CurrentUser() user: AuthUser, @Body(zodPipe(dataRequestAdminCreateSchema)) body: Out<typeof dataRequestAdminCreateSchema>) {
    return { data: await this.privacy.createForEmail(user, body) };
  }

  @Get('data-requests/:id')
  @RequirePermissions('privacy.manage')
  async get(@Param('id', id) requestId: string) {
    return { data: await this.privacy.get(requestId) };
  }

  @Patch('data-requests/:id')
  @RequirePermissions('privacy.manage')
  @ApiZodBody(dataRequestUpdateSchema)
  async update(@CurrentUser() user: AuthUser, @Param('id', id) requestId: string, @Body(zodPipe(dataRequestUpdateSchema)) body: Out<typeof dataRequestUpdateSchema>) {
    return { data: await this.privacy.update(user, requestId, body) };
  }

  @Post('data-requests/:id/erase')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('privacy.manage')
  @ApiOperation({ summary: 'Execute an erasure request: anonymize the account and related CRM/chat/form data' })
  @ApiZodBody(dataRequestEraseSchema)
  async erase(@CurrentUser() user: AuthUser, @Param('id', id) requestId: string, @Body(zodPipe(dataRequestEraseSchema)) body: Out<typeof dataRequestEraseSchema>) {
    return { data: await this.privacy.erase(user, requestId, body.resolution) };
  }

  @Post('data-requests/:id/export')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('privacy.manage')
  @ApiOperation({ summary: 'Generate (again) the data copy for this request' })
  async regenerate(@CurrentUser() user: AuthUser, @Param('id', id) requestId: string) {
    await this.privacy.fulfilExport(requestId, user.id, false);
    return { data: await this.privacy.get(requestId) };
  }

  @Get('data-requests/:id/export')
  @RequirePermissions('privacy.manage')
  async download(@CurrentUser() user: AuthUser, @Param('id', id) requestId: string, @Res() res: Response) {
    sendJsonFile(res, await this.privacy.exportFile(requestId, user, true));
  }

  @Post('retention/run')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('privacy.manage')
  @ApiOperation({ summary: 'Run the retention sweep now (it also runs every 6 h in the worker)' })
  async runRetention() {
    return { data: await this.retention.sweep() };
  }
}
