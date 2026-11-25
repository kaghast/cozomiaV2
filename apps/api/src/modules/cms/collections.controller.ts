import { collectionItemSchema, COLLECTION_KINDS, type CollectionKind, collectionReorderSchema, redirectHitsSchema } from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { type Request } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { isTrustedServerRequest } from '../../common/throttle/throttler.guard.js';
import { AccessService, type AuthUser, CurrentUser, Public, RequirePermissions, SkipCsrf } from '../identity/index.js';
import { CollectionsService } from './collections.service.js';
import { RedirectsService } from './redirects.service.js';

const kindPipe = { transform: (v: string) => {
  const k = v.toUpperCase();
  if (!(COLLECTION_KINDS as readonly string[]).includes(k)) throw AppException.notFound('Koleksiyon bulunamadı.');
  return k as CollectionKind;
} };
const listQuery = z.object({ q: z.string().trim().max(200).optional(), status: z.enum(['DRAFT', 'PUBLISHED']).optional() });
const publicQuery = z.object({ group: z.string().trim().max(60).optional(), limit: z.coerce.number().int().min(1).max(200).optional() });

@ApiTags('cms: collections')
@Controller('cms')
export class CollectionsAdminController {
  constructor(
    private readonly collections: CollectionsService,
    private readonly access: AccessService,
  ) {}

  /** Publishing needs `content.publish`, like pages and posts. */
  private assertPublish(user: AuthUser, status: string, wasPublished = false) {
    if ((status === 'PUBLISHED' || wasPublished) && !this.access.can(user, ['content.publish'])) throw AppException.forbidden('Yayınlamak için yetkiniz yok.');
  }

  @Get('collections/:kind')
  @RequirePermissions('content.read')
  async list(@Param('kind', kindPipe) kind: CollectionKind, @Query(zodPipe(listQuery)) q: z.output<typeof listQuery>) {
    return { data: await this.collections.list(kind, q) };
  }

  @Post('collections/:kind')
  @RequirePermissions('content.create')
  @ApiZodBody(collectionItemSchema)
  async create(@Param('kind', kindPipe) kind: CollectionKind, @Body() raw: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    const body = zodPipe(collectionItemSchema).transform({ ...raw, kind });
    this.assertPublish(user, body.status);
    return { data: await this.collections.create(body, user.id) };
  }

  @Put('collections/:kind/order')
  @RequirePermissions('content.update')
  @ApiZodBody(collectionReorderSchema)
  async reorder(@Param('kind', kindPipe) kind: CollectionKind, @Body(zodPipe(collectionReorderSchema)) body: z.output<typeof collectionReorderSchema>, @CurrentUser() user: AuthUser) {
    await this.collections.reorder(kind, body.ids, user.id);
    return { data: { status: 'ok' } };
  }

  @Get('collection-items/:id')
  @RequirePermissions('content.read')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.collections.get(id) };
  }

  @Put('collection-items/:id')
  @RequirePermissions('content.update')
  @ApiZodBody(collectionItemSchema)
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(zodPipe(collectionItemSchema)) body: z.output<typeof collectionItemSchema>, @CurrentUser() user: AuthUser) {
    const current = await this.collections.get(id);
    this.assertPublish(user, body.status, current.status === 'PUBLISHED');
    return { data: await this.collections.update(id, body, user.id) };
  }

  @Delete('collection-items/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.delete')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.collections.remove(id, user.id);
    return { data: { status: 'deleted' } };
  }
}

@ApiTags('public: content')
@Public()
@Controller('public')
export class PublicCollectionsController {
  constructor(
    private readonly collections: CollectionsService,
    private readonly redirects: RedirectsService,
  ) {}

  @Get('collections/:kind')
  async list(@Param('kind', kindPipe) kind: CollectionKind, @Query(zodPipe(publicQuery)) q: z.output<typeof publicQuery>) {
    return { data: await this.collections.publicList(kind, q) };
  }

  @Get('collections/:kind/:slug')
  async one(@Param('kind', kindPipe) kind: CollectionKind, @Param('slug') slug: string) {
    if (!/^[a-z0-9-]{1,200}$/.test(slug)) throw AppException.notFound('Kayıt bulunamadı.');
    const item = await this.collections.publicBySlug(kind, slug);
    if (!item) throw AppException.notFound('Kayıt bulunamadı.');
    return { data: item };
  }

  /** Redirect hit counts, batched by the web proxy (server-to-server only). */
  @SkipCsrf()
  @SkipThrottle()
  @Post('redirects/hits')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodBody(redirectHitsSchema)
  async hits(@Body(zodPipe(redirectHitsSchema)) body: z.output<typeof redirectHitsSchema>, @Req() req: Request) {
    if (!isTrustedServerRequest(req)) throw AppException.forbidden();
    await this.redirects.recordHits(body.hits);
    return { data: { status: 'accepted' } };
  }
}
