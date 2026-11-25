import {
  contentListQuerySchema,
  formDefinitionUpdateSchema,
  formSubmissionStatusSchema,
  navigationUpdateSchema,
  pageQuerySchema,
  pageUpsertSchema,
  postUpsertSchema,
  publishSchema,
  redirectUpsertSchema,
  siteSettingsSchema,
  taxonomyUpsertSchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { type AuthUser, CurrentUser, RequirePermissions } from '../identity/index.js';
import { PagesService } from './pages.service.js';
import { PostsService } from './posts.service.js';
import { RedirectsService } from './redirects.service.js';
import { MENU_KEYS, SiteService } from './site.service.js';

const uuid = new ParseUUIDPipe();
type Out<S extends z.ZodType> = z.output<S>;

@ApiTags('cms: pages')
@Controller('cms/pages')
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  @Get()
  @RequirePermissions('content.read')
  @ApiZodQuery(contentListQuerySchema)
  list(@Query(zodPipe(contentListQuerySchema)) q: Out<typeof contentListQuerySchema>) {
    return this.pages.list(q);
  }

  @Post()
  @RequirePermissions('content.create')
  @ApiZodBody(pageUpsertSchema)
  async create(@Body(zodPipe(pageUpsertSchema)) body: Out<typeof pageUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.pages.create(body, user.id) };
  }

  @Get(':id')
  @RequirePermissions('content.read')
  async get(@Param('id', uuid) id: string) {
    return { data: await this.pages.get(id) };
  }

  @Get(':id/preview')
  @RequirePermissions('content.read')
  async preview(@Param('id', uuid) id: string) {
    return { data: await this.pages.preview(id) };
  }

  @Put(':id')
  @RequirePermissions('content.update')
  @ApiZodBody(pageUpsertSchema)
  async update(@Param('id', uuid) id: string, @Body(zodPipe(pageUpsertSchema)) body: Out<typeof pageUpsertSchema>) {
    return { data: await this.pages.update(id, body) };
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  @ApiZodBody(publishSchema)
  async publish(@Param('id', uuid) id: string, @Body(zodPipe(publishSchema)) body: Out<typeof publishSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.pages.publish(id, body, user.id) };
  }

  @Post(':id/unschedule')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  async unschedule(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.pages.cancelSchedule(id, user.id) };
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  async unpublish(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.pages.unpublish(id, user.id) };
  }

  @Post(':id/home')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  async setHome(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.pages.setHome(id, user.id) };
  }

  @Post(':id/revisions/:revisionId/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.update')
  async restore(@Param('id', uuid) id: string, @Param('revisionId', uuid) revisionId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.pages.restore(id, revisionId, user.id) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.delete')
  async remove(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.pages.remove(id, user.id);
    return { data: { status: 'deleted' } };
  }
}

@ApiTags('cms: posts')
@Controller('cms/posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  @RequirePermissions('content.read')
  @ApiZodQuery(contentListQuerySchema)
  list(@Query(zodPipe(contentListQuerySchema)) q: Out<typeof contentListQuerySchema>) {
    return this.posts.list(q);
  }

  @Post()
  @RequirePermissions('content.create')
  @ApiZodBody(postUpsertSchema)
  async create(@Body(zodPipe(postUpsertSchema)) body: Out<typeof postUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.posts.create(body, user.id) };
  }

  @Get(':id')
  @RequirePermissions('content.read')
  async get(@Param('id', uuid) id: string) {
    return { data: await this.posts.get(id) };
  }

  @Get(':id/preview')
  @RequirePermissions('content.read')
  async preview(@Param('id', uuid) id: string) {
    return { data: await this.posts.preview(id) };
  }

  @Put(':id')
  @RequirePermissions('content.update')
  @ApiZodBody(postUpsertSchema)
  async update(@Param('id', uuid) id: string, @Body(zodPipe(postUpsertSchema)) body: Out<typeof postUpsertSchema>) {
    return { data: await this.posts.update(id, body) };
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  @ApiZodBody(publishSchema)
  async publish(@Param('id', uuid) id: string, @Body(zodPipe(publishSchema)) body: Out<typeof publishSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.posts.publish(id, body, user.id) };
  }

  @Post(':id/unschedule')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  async unschedule(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.posts.cancelSchedule(id, user.id) };
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.publish')
  async unpublish(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    return { data: await this.posts.unpublish(id, user.id) };
  }

  @Post(':id/revisions/:revisionId/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.update')
  async restore(@Param('id', uuid) id: string, @Param('revisionId', uuid) revisionId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.posts.restore(id, revisionId, user.id) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.delete')
  async remove(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.posts.remove(id, user.id);
    return { data: { status: 'deleted' } };
  }
}

const taxonomyQuery = z.object({ kind: z.enum(['CATEGORY', 'TAG']).optional() });

@ApiTags('cms: taxonomies')
@Controller('cms/taxonomies')
export class TaxonomiesController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  @RequirePermissions('content.read')
  @ApiZodQuery(taxonomyQuery)
  async list(@Query(zodPipe(taxonomyQuery)) q: Out<typeof taxonomyQuery>) {
    return { data: await this.posts.taxonomies(q.kind) };
  }

  @Post()
  @RequirePermissions('content.update')
  @ApiZodBody(taxonomyUpsertSchema)
  async create(@Body(zodPipe(taxonomyUpsertSchema)) body: Out<typeof taxonomyUpsertSchema>) {
    return { data: await this.posts.createTaxonomy(body) };
  }

  @Put(':id')
  @RequirePermissions('content.update')
  @ApiZodBody(taxonomyUpsertSchema)
  async update(@Param('id', uuid) id: string, @Body(zodPipe(taxonomyUpsertSchema)) body: Out<typeof taxonomyUpsertSchema>) {
    return { data: await this.posts.updateTaxonomy(id, body) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('content.delete')
  async remove(@Param('id', uuid) id: string) {
    await this.posts.removeTaxonomy(id);
    return { data: { status: 'deleted' } };
  }
}

@ApiTags('cms: site')
@Controller('cms')
export class SiteAdminController {
  constructor(
    private readonly site: SiteService,
    private readonly redirects: RedirectsService,
  ) {}

  @Get('settings')
  @RequirePermissions('content.read')
  async settings() {
    return { data: await this.site.settings() };
  }

  @Put('settings')
  @RequirePermissions('settings.manage')
  @ApiZodBody(siteSettingsSchema)
  async updateSettings(@Body(zodPipe(siteSettingsSchema)) body: Out<typeof siteSettingsSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.site.updateSettings(body, user.id) };
  }

  @Get('navigation/:key')
  @RequirePermissions('content.read')
  async menu(@Param('key') key: string) {
    return { data: await this.site.menu(menuKey(key)) };
  }

  @Put('navigation/:key')
  @RequirePermissions('content.update')
  @ApiZodBody(navigationUpdateSchema)
  async updateMenu(@Param('key') key: string, @Body(zodPipe(navigationUpdateSchema)) body: Out<typeof navigationUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.site.updateMenu(menuKey(key), body, user.id) };
  }

  @Get('redirects')
  @RequirePermissions('seo.manage')
  async listRedirects() {
    return { data: await this.redirects.list() };
  }

  @Post('redirects')
  @RequirePermissions('seo.manage')
  @ApiZodBody(redirectUpsertSchema)
  async createRedirect(@Body(zodPipe(redirectUpsertSchema)) body: Out<typeof redirectUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.redirects.create(body, user.id) };
  }

  @Put('redirects/:id')
  @RequirePermissions('seo.manage')
  @ApiZodBody(redirectUpsertSchema)
  async updateRedirect(@Param('id', uuid) id: string, @Body(zodPipe(redirectUpsertSchema)) body: Out<typeof redirectUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.redirects.update(id, body, user.id) };
  }

  @Delete('redirects/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('seo.manage')
  async removeRedirect(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.redirects.remove(id, user.id);
    return { data: { status: 'deleted' } };
  }

  @Get('forms')
  @RequirePermissions('content.read')
  async forms() {
    return { data: await this.site.forms() };
  }

  @Put('forms/:id')
  @RequirePermissions('settings.manage')
  @ApiZodBody(formDefinitionUpdateSchema)
  async updateForm(@Param('id', uuid) id: string, @Body(zodPipe(formDefinitionUpdateSchema)) body: Out<typeof formDefinitionUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.site.updateForm(id, body, user.id) };
  }
}

const submissionsQuery = pageQuerySchema.extend({
  status: z.enum(['NEW', 'IN_PROGRESS', 'DONE', 'SPAM']).optional(),
  formKey: z.string().max(64).optional(),
});

/** Form submissions are personal data of prospects → CRM permissions, not content permissions. */
@ApiTags('cms: form submissions')
@Controller('cms/form-submissions')
export class SubmissionsController {
  constructor(private readonly site: SiteService) {}

  @Get()
  @RequirePermissions('crm.read')
  @ApiZodQuery(submissionsQuery)
  list(@Query(zodPipe(submissionsQuery)) q: Out<typeof submissionsQuery>) {
    return this.site.submissions(q);
  }

  @Get(':id')
  @RequirePermissions('crm.read')
  async get(@Param('id', uuid) id: string) {
    return { data: await this.site.submission(id) };
  }

  @Put(':id')
  @RequirePermissions('crm.update')
  @ApiZodBody(formSubmissionStatusSchema)
  async update(@Param('id', uuid) id: string, @Body(zodPipe(formSubmissionStatusSchema)) body: Out<typeof formSubmissionStatusSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.site.updateSubmission(id, body, user.id) };
  }
}

function menuKey(key: string) {
  const upper = key.toUpperCase();
  if (!(MENU_KEYS as readonly string[]).includes(upper)) throw AppException.notFound('Menü bulunamadı.');
  return upper;
}
