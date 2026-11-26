import {
  announcementSchema,
  attendanceSchema,
  curriculumOrderSchema,
  instructorAssignSchema,
  lessonUpsertSchema,
  liveSessionCancelSchema,
  liveSessionUpsertSchema,
  manualEnrollSchema,
  materialLinkSchema,
  materialUpdateSchema,
  moduleUpsertSchema,
  progressUpdateSchema,
  uuidSchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type AuthUser, CurrentUser, Public, RequirePermissions } from '../identity/index.js';
import { CurriculumService, MATERIAL_MAX_MB } from './curriculum.service.js';
import { DeliveryService } from './delivery.service.js';
import { LearnerService } from './learner.service.js';
import { LmsAccess } from './lms-access.js';

const id = zodPipe(uuidSchema);
const cohortQuery = z.object({ cohortId: uuidSchema.optional() });

/* ───────────── staff: curriculum & delivery (lms.manage, or lms.teach for assigned programs) ───────────── */

@ApiTags('lms: staff')
@Controller('lms')
export class LmsStaffController {
  constructor(
    private readonly curriculum: CurriculumService,
    private readonly delivery: DeliveryService,
    private readonly access: LmsAccess,
    private readonly prisma: PrismaService,
  ) {}

  /** Programs the current staff member may manage (instructors: only assigned ones). */
  @Get('programs')
  async programs(@CurrentUser() user: AuthUser) {
    const ids = await this.access.managedProgramIds(user);
    if (ids && !ids.length) throw AppException.forbidden();
    const rows = await this.prisma.program.findMany({
      where: { deletedAt: null, ...(ids ? { id: { in: ids } } : {}) },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, title: true, status: true, kind: true, _count: { select: { modules: true, enrollments: { where: { status: { in: ['ACTIVE', 'COMPLETED'] } } } } } },
    });
    return { data: rows };
  }

  @Get('programs/:id/curriculum')
  async tree(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.curriculum.tree(programId) };
  }

  @Put('programs/:id/curriculum/order')
  @ApiZodBody(curriculumOrderSchema)
  async order(@Param('id', id) programId: string, @Body(zodPipe(curriculumOrderSchema)) body: z.output<typeof curriculumOrderSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    await this.curriculum.reorder(programId, body.modules, user.id);
    return { data: { status: 'ok' } };
  }

  @Post('programs/:id/modules')
  @ApiZodBody(moduleUpsertSchema)
  async createModule(@Param('id', id) programId: string, @Body(zodPipe(moduleUpsertSchema)) body: z.output<typeof moduleUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.curriculum.createModule(programId, body, user.id) };
  }

  @Put('modules/:id')
  @ApiZodBody(moduleUpsertSchema)
  async updateModule(@Param('id', id) moduleId: string, @Body(zodPipe(moduleUpsertSchema)) body: z.output<typeof moduleUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfModule(moduleId));
    return { data: await this.curriculum.updateModule(moduleId, body, user.id) };
  }

  @Delete('modules/:id')
  @HttpCode(HttpStatus.OK)
  async deleteModule(@Param('id', id) moduleId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfModule(moduleId));
    await this.curriculum.deleteModule(moduleId, user.id);
    return { data: { status: 'deleted' } };
  }

  @Post('programs/:id/lessons')
  @ApiZodBody(lessonUpsertSchema)
  async createLesson(@Param('id', id) programId: string, @Body(zodPipe(lessonUpsertSchema)) body: z.output<typeof lessonUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.curriculum.createLesson(programId, body, user.id) };
  }

  @Get('lessons/:id')
  async lesson(@Param('id', id) lessonId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfLesson(lessonId));
    return { data: await this.curriculum.getLesson(lessonId) };
  }

  @Put('lessons/:id')
  @ApiZodBody(lessonUpsertSchema)
  async updateLesson(@Param('id', id) lessonId: string, @Body(zodPipe(lessonUpsertSchema)) body: z.output<typeof lessonUpsertSchema>, @CurrentUser() user: AuthUser) {
    const programId = await this.access.programIdOfLesson(lessonId);
    await this.access.assertManage(user, programId);
    return { data: await this.curriculum.updateLesson(lessonId, programId, body, user.id) };
  }

  @Delete('lessons/:id')
  @HttpCode(HttpStatus.OK)
  async deleteLesson(@Param('id', id) lessonId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfLesson(lessonId));
    await this.curriculum.deleteLesson(lessonId, user.id);
    return { data: { status: 'deleted' } };
  }

  @Post('lessons/:id/materials/file')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MATERIAL_MAX_MB * 1024 * 1024 + 1, files: 1 } }))
  async uploadMaterial(
    @Param('id', id) lessonId: string,
    @UploadedFile() file: { buffer: Buffer; originalname: string; size: number } | undefined,
    @Body('title') title: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    const programId = await this.access.programIdOfLesson(lessonId);
    await this.access.assertManage(user, programId);
    return { data: await this.curriculum.addFile(lessonId, programId, file, title, user.id) };
  }

  @Post('lessons/:id/materials')
  @ApiZodBody(materialLinkSchema)
  async addMaterial(@Param('id', id) lessonId: string, @Body(zodPipe(materialLinkSchema)) body: z.output<typeof materialLinkSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfLesson(lessonId));
    return { data: await this.curriculum.addLink(lessonId, body, user.id) };
  }

  @Patch('materials/:id')
  @ApiZodBody(materialUpdateSchema)
  async updateMaterial(@Param('id', id) materialId: string, @Body(zodPipe(materialUpdateSchema)) body: z.output<typeof materialUpdateSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfLesson(await this.curriculum.lessonIdOfMaterial(materialId)));
    return { data: await this.curriculum.updateMaterial(materialId, body) };
  }

  @Delete('materials/:id')
  @HttpCode(HttpStatus.OK)
  async deleteMaterial(@Param('id', id) materialId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, await this.access.programIdOfLesson(await this.curriculum.lessonIdOfMaterial(materialId)));
    await this.curriculum.deleteMaterial(materialId, user.id);
    return { data: { status: 'deleted' } };
  }

  @Post('programs/:id/instructors')
  @RequirePermissions('lms.manage')
  @ApiZodBody(instructorAssignSchema)
  async assign(@Param('id', id) programId: string, @Body(zodPipe(instructorAssignSchema)) body: z.output<typeof instructorAssignSchema>, @CurrentUser() user: AuthUser) {
    await this.curriculum.assignInstructor(programId, body.userId, body.role, user.id);
    return { data: { status: 'ok' } };
  }

  @Delete('programs/:id/instructors/:userId')
  @RequirePermissions('lms.manage')
  @HttpCode(HttpStatus.OK)
  async unassign(@Param('id', id) programId: string, @Param('userId', id) userId: string, @CurrentUser() user: AuthUser) {
    await this.curriculum.removeInstructor(programId, userId, user.id);
    return { data: { status: 'ok' } };
  }

  /* live sessions */

  @Get('programs/:id/sessions')
  async sessions(@Param('id', id) programId: string, @Query(zodPipe(cohortQuery)) q: z.output<typeof cohortQuery>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.sessions(programId, q.cohortId) };
  }

  @Post('programs/:id/sessions')
  @ApiZodBody(liveSessionUpsertSchema)
  async createSession(@Param('id', id) programId: string, @Body(zodPipe(liveSessionUpsertSchema)) body: z.output<typeof liveSessionUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.createSession(programId, body, user.id) };
  }

  @Put('programs/:id/sessions/:sessionId')
  @ApiZodBody(liveSessionUpsertSchema)
  async updateSession(@Param('id', id) programId: string, @Param('sessionId', id) sessionId: string, @Body(zodPipe(liveSessionUpsertSchema)) body: z.output<typeof liveSessionUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.updateSession(sessionId, programId, body, user.id) };
  }

  @Post('programs/:id/sessions/:sessionId/cancel')
  @ApiZodBody(liveSessionCancelSchema)
  async cancelSession(@Param('id', id) programId: string, @Param('sessionId', id) sessionId: string, @Body(zodPipe(liveSessionCancelSchema)) body: z.output<typeof liveSessionCancelSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.cancelSession(sessionId, programId, body.reason, user.id) };
  }

  @Get('programs/:id/sessions/:sessionId/attendance')
  async attendance(@Param('id', id) programId: string, @Param('sessionId', id) sessionId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.attendance(sessionId, programId) };
  }

  @Put('programs/:id/sessions/:sessionId/attendance')
  @ApiZodBody(attendanceSchema)
  async markAttendance(@Param('id', id) programId: string, @Param('sessionId', id) sessionId: string, @Body(zodPipe(attendanceSchema)) body: z.output<typeof attendanceSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    await this.delivery.markAttendance(sessionId, programId, body.records, user.id);
    return { data: { status: 'ok' } };
  }

  /* announcements */

  @Get('programs/:id/announcements')
  async announcements(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.announcements(programId) };
  }

  @Post('programs/:id/announcements')
  @ApiZodBody(announcementSchema)
  async announce(@Param('id', id) programId: string, @Body(zodPipe(announcementSchema)) body: z.output<typeof announcementSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.announce(programId, body, user.id) };
  }

  @Delete('programs/:id/announcements/:announcementId')
  @HttpCode(HttpStatus.OK)
  async deleteAnnouncement(@Param('id', id) programId: string, @Param('announcementId', id) announcementId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    await this.delivery.deleteAnnouncement(announcementId, programId, user.id);
    return { data: { status: 'deleted' } };
  }

  /* learners */

  @Get('programs/:id/learners')
  async learners(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.learners(programId) };
  }

  @Post('programs/:id/learners')
  @RequirePermissions('enrollments.manage')
  @ApiZodBody(manualEnrollSchema)
  async enroll(@Param('id', id) programId: string, @Body(zodPipe(manualEnrollSchema)) body: z.output<typeof manualEnrollSchema>, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    return { data: await this.delivery.enrollManually(programId, body, user.id) };
  }

  @Delete('programs/:id/learners/:enrollmentId')
  @RequirePermissions('enrollments.manage')
  @HttpCode(HttpStatus.OK)
  async unenroll(@Param('id', id) programId: string, @Param('enrollmentId', id) enrollmentId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertManage(user, programId);
    await this.delivery.cancelEnrollment(enrollmentId, programId, user.id);
    return { data: { status: 'cancelled' } };
  }
}

/* ───────────── learner ───────────── */

@ApiTags('lms: learner')
@Controller('learn')
export class LearnerController {
  constructor(
    private readonly learner: LearnerService,
    private readonly delivery: DeliveryService,
  ) {}

  @Get('dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    return { data: await this.learner.dashboard(user.id) };
  }

  @Get('programs/:id')
  async program(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.learner.programView(user, programId) };
  }

  /** Public so free PREVIEW lessons work without an account; everything else is checked inside. */
  @Public()
  @Get('lessons/:id')
  async lesson(@Param('id', id) lessonId: string, @CurrentUser() user: AuthUser | undefined) {
    return { data: await this.learner.lessonView(user ?? null, lessonId) };
  }

  @Put('lessons/:id/progress')
  @ApiZodBody(progressUpdateSchema)
  async progress(@Param('id', id) lessonId: string, @Body(zodPipe(progressUpdateSchema)) body: z.output<typeof progressUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.learner.updateProgress(user, lessonId, body) };
  }

  @Get('materials/:id/file')
  async file(@Param('id', id) materialId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    const f = await this.learner.materialFile(user, materialId);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Disposition', `${f.downloadable ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (f.obj.size) res.setHeader('Content-Length', String(f.obj.size));
    f.obj.body.pipe(res);
  }

  @Get('calendar')
  async calendar(@CurrentUser() user: AuthUser) {
    return { data: await this.learner.calendar(user.id) };
  }

  @Get('calendar.ics')
  async calendarIcs(@CurrentUser() user: AuthUser, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cozomia-takvim.ics"');
    res.send(await this.learner.calendarIcs(user.id));
  }

  @Get('sessions/:id/ics')
  async sessionIcs(@Param('id', id) sessionId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    const mine = await this.learner.calendar(user.id);
    if (!mine.some((s) => s.id === sessionId)) throw AppException.notFound('Ders oturumu bulunamadı.');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ders-${sessionId.slice(0, 8)}.ics"`);
    res.send(await this.delivery.sessionIcs(sessionId));
  }
}
