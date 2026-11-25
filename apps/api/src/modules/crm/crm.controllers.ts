import {
  companyUpsertSchema,
  contactListQuerySchema,
  contactUpsertSchema,
  exportQuerySchema,
  leadMoveSchema,
  leadUpsertSchema,
  noteCreateSchema,
  noteUpdateSchema,
  pageQuerySchema,
  pipelineUpsertSchema,
  searchQuerySchema,
  tagUpsertSchema,
  taskListQuerySchema,
  taskStatusSchema,
  taskUpsertSchema,
  timelineQuerySchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type AuthedRequest, type AuthUser, CurrentUser, RequirePermissions } from '../identity/index.js';
import { AuditService } from '../system/index.js';
import { ActivityService } from './activity.service.js';
import { ContactsService } from './contacts.service.js';
import { sendExport } from './export.js';
import { LeadsService } from './leads.service.js';
import { SearchService } from './search.service.js';
import { WorkService } from './work.service.js';

const uuid = new ParseUUIDPipe();
type Out<S extends z.ZodType> = z.output<S>;

@ApiTags('crm: contacts')
@Controller('crm/contacts')
export class ContactsController {
  constructor(
    private readonly contacts: ContactsService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('crm.read')
  @ApiZodQuery(contactListQuerySchema)
  list(@Query(zodPipe(contactListQuerySchema)) q: Out<typeof contactListQuerySchema>, @CurrentUser() user: AuthUser) {
    return this.contacts.list(q, user);
  }

  @Get('export')
  @RequirePermissions('crm.export')
  async export(
    @Query(zodPipe(contactListQuerySchema.merge(exportQuerySchema))) q: Out<typeof contactListQuerySchema> & Out<typeof exportQuerySchema>,
    @CurrentUser() user: AuthUser,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    const rows = await this.contacts.exportRows(q, user);
    await this.audit.record({ actorUserId: user.id, action: 'crm.export', entityType: 'contact', after: { format: q.format, rows: rows.length, filters: { ...q, format: undefined } }, req });
    await sendExport(res, rows, 'kisiler', q.format);
  }

  @Post()
  @RequirePermissions('crm.create')
  @ApiZodBody(contactUpsertSchema)
  async create(@Body(zodPipe(contactUpsertSchema)) body: Out<typeof contactUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.contacts.create(body, user) };
  }

  @Get(':id')
  @RequirePermissions('crm.read')
  async get(@Param('id', uuid) id: string) {
    return { data: await this.contacts.get(id) };
  }

  @Get(':id/timeline')
  @RequirePermissions('crm.read')
  @ApiZodQuery(timelineQuerySchema)
  async timeline(@Param('id', uuid) id: string, @Query(zodPipe(timelineQuerySchema)) q: Out<typeof timelineQuerySchema>) {
    await this.contacts.get(id);
    return { data: await this.activity.timeline(id, q) };
  }

  @Put(':id')
  @RequirePermissions('crm.update')
  @ApiZodBody(contactUpsertSchema)
  async update(@Param('id', uuid) id: string, @Body(zodPipe(contactUpsertSchema)) body: Out<typeof contactUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.contacts.update(id, body, user) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('crm.delete')
  async remove(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.contacts.remove(id, user);
    return { data: { status: 'deleted' } };
  }
}

@ApiTags('crm: companies & tags')
@Controller('crm')
export class CompaniesController {
  constructor(private readonly contacts: ContactsService) {}

  @Get('companies')
  @RequirePermissions('crm.read')
  @ApiZodQuery(pageQuerySchema)
  companies(@Query(zodPipe(pageQuerySchema)) q: Out<typeof pageQuerySchema>) {
    return this.contacts.companies(q);
  }

  @Post('companies')
  @RequirePermissions('crm.create')
  @ApiZodBody(companyUpsertSchema)
  async createCompany(@Body(zodPipe(companyUpsertSchema)) body: Out<typeof companyUpsertSchema>) {
    return { data: await this.contacts.createCompany(body) };
  }

  @Get('companies/:id')
  @RequirePermissions('crm.read')
  async company(@Param('id', uuid) id: string) {
    return { data: await this.contacts.company(id) };
  }

  @Put('companies/:id')
  @RequirePermissions('crm.update')
  @ApiZodBody(companyUpsertSchema)
  async updateCompany(@Param('id', uuid) id: string, @Body(zodPipe(companyUpsertSchema)) body: Out<typeof companyUpsertSchema>) {
    return { data: await this.contacts.updateCompany(id, body) };
  }

  @Delete('companies/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('crm.delete')
  async removeCompany(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.contacts.removeCompany(id, user);
    return { data: { status: 'deleted' } };
  }

  @Get('tags')
  @RequirePermissions('crm.read')
  async tags() {
    return { data: await this.contacts.tags() };
  }

  @Post('tags')
  @RequirePermissions('crm.update')
  @ApiZodBody(tagUpsertSchema)
  async createTag(@Body(zodPipe(tagUpsertSchema)) body: Out<typeof tagUpsertSchema>) {
    return { data: await this.contacts.createTag(body) };
  }

  @Delete('tags/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('crm.delete')
  async removeTag(@Param('id', uuid) id: string) {
    await this.contacts.removeTag(id);
    return { data: { status: 'deleted' } };
  }
}

const boardQuery = z.object({ ownerId: z.uuid().optional(), q: z.string().trim().max(100).optional() });
const leadsExportQuery = exportQuerySchema.extend({ pipelineId: z.uuid().optional() });

@ApiTags('crm: pipelines & leads')
@Controller('crm')
export class LeadsController {
  constructor(
    private readonly leads: LeadsService,
    private readonly audit: AuditService,
  ) {}

  @Get('pipelines')
  @RequirePermissions('crm.read')
  async pipelines() {
    return { data: await this.leads.pipelines() };
  }

  @Post('pipelines')
  @RequirePermissions('leads.manage')
  @ApiZodBody(pipelineUpsertSchema)
  async createPipeline(@Body(zodPipe(pipelineUpsertSchema)) body: Out<typeof pipelineUpsertSchema>) {
    return { data: await this.leads.createPipeline(body) };
  }

  @Put('pipelines/:id')
  @RequirePermissions('leads.manage')
  @ApiZodBody(pipelineUpsertSchema)
  async updatePipeline(@Param('id', uuid) id: string, @Body(zodPipe(pipelineUpsertSchema)) body: Out<typeof pipelineUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.leads.updatePipeline(id, body, user) };
  }

  @Get('pipelines/:id/board')
  @RequirePermissions('crm.read')
  @ApiZodQuery(boardQuery)
  async board(@Param('id', uuid) id: string, @Query(zodPipe(boardQuery)) q: Out<typeof boardQuery>) {
    return { data: await this.leads.board(id, q) };
  }

  @Get('leads/export')
  @RequirePermissions('crm.export')
  async export(@Query(zodPipe(leadsExportQuery)) q: Out<typeof leadsExportQuery>, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest, @Res() res: Response) {
    const rows = await this.leads.exportRows(q.pipelineId);
    await this.audit.record({ actorUserId: user.id, action: 'crm.export', entityType: 'lead', after: { format: q.format, rows: rows.length }, req });
    await sendExport(res, rows, 'firsatlar', q.format);
  }

  @Post('leads')
  @RequirePermissions('leads.manage')
  @ApiZodBody(leadUpsertSchema)
  async create(@Body(zodPipe(leadUpsertSchema)) body: Out<typeof leadUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.leads.create(body, user) };
  }

  @Get('leads/:id')
  @RequirePermissions('crm.read')
  async get(@Param('id', uuid) id: string) {
    return { data: await this.leads.get(id) };
  }

  @Put('leads/:id')
  @RequirePermissions('leads.manage')
  @ApiZodBody(leadUpsertSchema)
  async update(@Param('id', uuid) id: string, @Body(zodPipe(leadUpsertSchema)) body: Out<typeof leadUpsertSchema>) {
    return { data: await this.leads.update(id, body) };
  }

  @Post('leads/:id/move')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads.manage')
  @ApiZodBody(leadMoveSchema)
  async move(@Param('id', uuid) id: string, @Body(zodPipe(leadMoveSchema)) body: Out<typeof leadMoveSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.leads.move(id, body.stageId, body.lostReason, user) };
  }

  @Delete('leads/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads.manage')
  async remove(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.leads.remove(id, user);
    return { data: { status: 'deleted' } };
  }
}

@ApiTags('crm: notes & tasks')
@Controller('crm')
export class WorkController {
  constructor(private readonly work: WorkService) {}

  @Post('notes')
  @RequirePermissions('crm.update')
  @ApiZodBody(noteCreateSchema)
  async addNote(@Body(zodPipe(noteCreateSchema)) body: Out<typeof noteCreateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.work.addNote(body, user) };
  }

  @Put('notes/:id')
  @RequirePermissions('crm.update')
  @ApiZodBody(noteUpdateSchema)
  async updateNote(@Param('id', uuid) id: string, @Body(zodPipe(noteUpdateSchema)) body: Out<typeof noteUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.work.updateNote(id, body, user) };
  }

  @Delete('notes/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('crm.update')
  async removeNote(@Param('id', uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.work.removeNote(id, user);
    return { data: { status: 'deleted' } };
  }

  @Get('tasks')
  @RequirePermissions('crm.read')
  @ApiZodQuery(taskListQuerySchema)
  tasks(@Query(zodPipe(taskListQuerySchema)) q: Out<typeof taskListQuerySchema>, @CurrentUser() user: AuthUser) {
    return this.work.tasks(q, user);
  }

  @Post('tasks')
  @RequirePermissions('crm.update')
  @ApiZodBody(taskUpsertSchema)
  async createTask(@Body(zodPipe(taskUpsertSchema)) body: Out<typeof taskUpsertSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.work.createTask(body, user) };
  }

  @Put('tasks/:id')
  @RequirePermissions('crm.update')
  @ApiZodBody(taskUpsertSchema)
  async updateTask(@Param('id', uuid) id: string, @Body(zodPipe(taskUpsertSchema)) body: Out<typeof taskUpsertSchema>) {
    return { data: await this.work.updateTask(id, body) };
  }

  @Patch('tasks/:id/status')
  @RequirePermissions('crm.update')
  @ApiZodBody(taskStatusSchema)
  async setStatus(@Param('id', uuid) id: string, @Body(zodPipe(taskStatusSchema)) body: Out<typeof taskStatusSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.work.setTaskStatus(id, body.status, user) };
  }

  @Delete('tasks/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('crm.update')
  async removeTask(@Param('id', uuid) id: string) {
    await this.work.removeTask(id);
    return { data: { status: 'deleted' } };
  }
}

@ApiTags('crm: activities & search')
@Controller()
export class ActivityController {
  constructor(
    private readonly activity: ActivityService,
    private readonly search: SearchService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('crm/activities')
  @RequirePermissions('crm.read')
  @ApiZodQuery(timelineQuerySchema)
  async feed(@Query(zodPipe(timelineQuerySchema)) q: Out<typeof timelineQuerySchema>) {
    return { data: await this.activity.feed(q) };
  }

  /** Staff users that can own CRM records (owner/assignee pickers). */
  @Get('crm/staff')
  @RequirePermissions('crm.read')
  async staff() {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE', roles: { some: { role: { key: { not: 'STUDENT' } } } } },
      orderBy: { email: 'asc' },
      select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } },
    });
    return { data: users.map((u) => ({ id: u.id, email: u.email, name: u.profile ? `${u.profile.firstName} ${u.profile.lastName}` : u.email })) };
  }

  @Get('admin/search')
  @ApiZodQuery(searchQuerySchema)
  async globalSearch(@Query(zodPipe(searchQuerySchema)) q: Out<typeof searchQuerySchema>, @CurrentUser() user: AuthUser) {
    if (!user.roles.some((r) => r !== 'STUDENT')) throw AppException.forbidden();
    return { data: await this.search.search(q.q, user) };
  }
}
