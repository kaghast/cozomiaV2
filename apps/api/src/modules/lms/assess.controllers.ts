import {
  answerSaveSchema,
  assessmentUpsertSchema,
  assignmentUpsertSchema,
  certificateRevokeSchema,
  certificateSerialSchema,
  certificateSettingsSchema,
  gradeAnswersSchema,
  gradeSubmissionSchema,
  submissionSchema,
  templateUpsertSchema,
  uuidSchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { sendExport } from '../crm/export.js';
import { AccessService, type AuthUser, CurrentUser, Public, RequirePermissions } from '../identity/index.js';
import { AssessmentsService } from './assessments.service.js';
import { AssignmentsService } from './assignments.service.js';
import { CertificatesService } from './certificates.service.js';
import { MATERIAL_MAX_MB } from './curriculum.service.js';
import { LmsAccess } from './lms-access.js';

const id = zodPipe(uuidSchema);
const formatQuery = z.object({ format: z.enum(['json', 'csv', 'xlsx']).default('json'), cohortId: uuidSchema.optional() });
const subQuery = z.object({ status: z.enum(['SUBMITTED', 'RETURNED', 'GRADED']).optional() });
const attemptQuery = z.object({ status: z.enum(['SUBMITTED', 'GRADED']).optional(), assessmentId: uuidSchema.optional() });
const issueSchema = z.object({ enrollmentId: uuidSchema });
const searchQuery = z.object({ q: z.string().trim().max(200).optional() });

function sendFile(res: Response, f: { obj: { body: NodeJS.ReadableStream; size?: number | null }; fileName: string; mime: string }) {
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.fileName)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (f.obj.size) res.setHeader('Content-Length', String(f.obj.size));
  f.obj.body.pipe(res);
}

function sendPdf(res: Response, p: { bytes: Uint8Array; serial: string }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="sertifika-${p.serial}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(Buffer.from(p.bytes));
}

/* ───────────── staff ───────────── */

@ApiTags('lms: assessment (staff)')
@Controller('lms')
export class AssessStaffController {
  constructor(
    private readonly assessments: AssessmentsService,
    private readonly assignments: AssignmentsService,
    private readonly certificates: CertificatesService,
    private readonly lms: LmsAccess,
    private readonly access: AccessService,
  ) {}

  /** Template library: assessment managers and instructors. */
  private assertAuthor(user: AuthUser) {
    if (!this.access.can(user, ['assessments.manage']) && !this.access.can(user, ['lms.teach']) && !this.access.can(user, ['lms.manage'])) throw AppException.forbidden();
  }

  @Get('assessment-templates')
  async templates(@Query(zodPipe(searchQuery)) q: z.output<typeof searchQuery>, @CurrentUser() user: AuthUser) {
    this.assertAuthor(user);
    return { data: await this.assessments.templates(q) };
  }

  @Get('assessment-templates/:id')
  async template(@Param('id', id) templateId: string, @CurrentUser() user: AuthUser) {
    this.assertAuthor(user);
    return { data: await this.assessments.template(templateId) };
  }

  @Post('assessment-templates')
  @ApiZodBody(templateUpsertSchema)
  async createTemplate(@Body(zodPipe(templateUpsertSchema)) body: z.output<typeof templateUpsertSchema>, @CurrentUser() user: AuthUser) {
    this.assertAuthor(user);
    return { data: await this.assessments.createTemplate(body, user.id) };
  }

  @Put('assessment-templates/:id')
  @ApiZodBody(templateUpsertSchema)
  async updateTemplate(@Param('id', id) templateId: string, @Body(zodPipe(templateUpsertSchema)) body: z.output<typeof templateUpsertSchema>, @CurrentUser() user: AuthUser) {
    this.assertAuthor(user);
    return { data: await this.assessments.updateTemplate(templateId, body, user.id) };
  }

  @Post('assessment-templates/:id/versions')
  async newVersion(@Param('id', id) templateId: string, @CurrentUser() user: AuthUser) {
    this.assertAuthor(user);
    return { data: await this.assessments.newVersion(templateId, user.id) };
  }

  @Delete('assessment-templates/:id')
  @HttpCode(HttpStatus.OK)
  async archiveTemplate(@Param('id', id) templateId: string, @CurrentUser() user: AuthUser) {
    this.assertAuthor(user);
    await this.assessments.archiveTemplate(templateId, user.id);
    return { data: { status: 'archived' } };
  }

  /* assessments in a program */

  @Get('programs/:id/assessments')
  async list(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assessments.assessments(programId) };
  }

  @Post('programs/:id/assessments')
  @ApiZodBody(assessmentUpsertSchema)
  async create(@Param('id', id) programId: string, @Body(zodPipe(assessmentUpsertSchema)) body: z.output<typeof assessmentUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assessments.createAssessment(programId, body, user.id) };
  }

  @Put('programs/:id/assessments/:assessmentId')
  @ApiZodBody(assessmentUpsertSchema)
  async update(@Param('id', id) programId: string, @Param('assessmentId', id) assessmentId: string, @Body(zodPipe(assessmentUpsertSchema)) body: z.output<typeof assessmentUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assessments.updateAssessment(assessmentId, programId, body, user.id) };
  }

  @Delete('programs/:id/assessments/:assessmentId')
  @HttpCode(HttpStatus.OK)
  async remove(@Param('id', id) programId: string, @Param('assessmentId', id) assessmentId: string, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    await this.assessments.deleteAssessment(assessmentId, programId, user.id);
    return { data: { status: 'deleted' } };
  }

  @Get('programs/:id/attempts')
  async attempts(@Param('id', id) programId: string, @Query(zodPipe(attemptQuery)) q: z.output<typeof attemptQuery>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assessments.attempts(programId, q) };
  }

  @Get('programs/:id/attempts/:attemptId')
  async attempt(@Param('id', id) programId: string, @Param('attemptId', id) attemptId: string, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assessments.attemptForStaff(attemptId, programId) };
  }

  @Put('programs/:id/attempts/:attemptId/grade')
  @ApiZodBody(gradeAnswersSchema)
  async gradeAttempt(@Param('id', id) programId: string, @Param('attemptId', id) attemptId: string, @Body(zodPipe(gradeAnswersSchema)) body: z.output<typeof gradeAnswersSchema>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assessments.gradeAttempt(attemptId, programId, body.grades, user) };
  }

  @Get('programs/:id/reports/pre-post')
  async prePost(@Param('id', id) programId: string, @Query(zodPipe(formatQuery)) q: z.output<typeof formatQuery>, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.lms.assertManage(user, programId);
    const r = await this.assessments.prePostReport(programId, q.cohortId);
    if (q.format === 'json') return { data: r };
    await sendExport(res, r.learners.map((l) => ({ 'Ad soyad': l.name, 'E-posta': l.email, 'Ön test %': l.pre ?? '', 'Son test %': l.post ?? '', 'Fark (puan)': l.delta ?? '' })), 'on-son-test', q.format);
    return undefined;
  }

  @Get('programs/:id/reports/satisfaction/:assessmentId')
  async satisfaction(@Param('id', id) programId: string, @Param('assessmentId', id) assessmentId: string, @Query(zodPipe(formatQuery)) q: z.output<typeof formatQuery>, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.lms.assertManage(user, programId);
    const r = await this.assessments.satisfactionReport(assessmentId, programId);
    if (q.format === 'json') return { data: r };
    const rows = r.questions.flatMap((qq) =>
      'average' in qq
        ? [{ Soru: qq.prompt, Tür: 'Puan', Yanıt: qq.responses, Ortalama: qq.average ?? '', Yorum: '' }]
        : 'options' in qq
          ? qq.options!.map((o) => ({ Soru: qq.prompt, Tür: 'Seçenek', Yanıt: o.count, Ortalama: '', Yorum: o.label }))
          : (qq.comments ?? []).map((c) => ({ Soru: qq.prompt, Tür: 'Yorum', Yanıt: 1, Ortalama: '', Yorum: c.text })),
    );
    await sendExport(res, rows, 'memnuniyet', q.format);
    return undefined;
  }

  /* assignments */

  @Get('programs/:id/assignments')
  async assignmentList(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assignments.list(programId) };
  }

  @Post('programs/:id/assignments')
  @ApiZodBody(assignmentUpsertSchema)
  async createAssignment(@Param('id', id) programId: string, @Body(zodPipe(assignmentUpsertSchema)) body: z.output<typeof assignmentUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assignments.create(programId, body, user.id) };
  }

  @Put('programs/:id/assignments/:assignmentId')
  @ApiZodBody(assignmentUpsertSchema)
  async updateAssignment(@Param('id', id) programId: string, @Param('assignmentId', id) assignmentId: string, @Body(zodPipe(assignmentUpsertSchema)) body: z.output<typeof assignmentUpsertSchema>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assignments.update(assignmentId, programId, body, user.id) };
  }

  @Delete('programs/:id/assignments/:assignmentId')
  @HttpCode(HttpStatus.OK)
  async deleteAssignment(@Param('id', id) programId: string, @Param('assignmentId', id) assignmentId: string, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    await this.assignments.remove(assignmentId, programId, user.id);
    return { data: { status: 'deleted' } };
  }

  @Get('programs/:id/submissions')
  async submissions(@Param('id', id) programId: string, @Query(zodPipe(subQuery)) q: z.output<typeof subQuery>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assignments.submissions(programId, q.status) };
  }

  @Put('programs/:id/submissions/:submissionId/grade')
  @ApiZodBody(gradeSubmissionSchema)
  async grade(@Param('id', id) programId: string, @Param('submissionId', id) submissionId: string, @Body(zodPipe(gradeSubmissionSchema)) body: z.output<typeof gradeSubmissionSchema>, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: await this.assignments.grade(submissionId, programId, body, user) };
  }

  @Get('programs/:id/submissions/:submissionId/file')
  async submissionFile(@Param('id', id) programId: string, @Param('submissionId', id) submissionId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    await this.lms.assertManage(user, programId);
    sendFile(res, await this.assignments.staffFile(submissionId, programId));
  }

  /* certificates */

  @Get('programs/:id/certificates')
  async certificates_(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    await this.lms.assertManage(user, programId);
    return { data: { settings: await this.certificates.settings(programId), learners: await this.certificates.listForProgram(programId) } };
  }

  @Put('programs/:id/certificates/settings')
  @RequirePermissions('lms.manage')
  @ApiZodBody(certificateSettingsSchema)
  async certificateSettings(@Param('id', id) programId: string, @Body(zodPipe(certificateSettingsSchema)) body: z.output<typeof certificateSettingsSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.certificates.saveSettings(programId, body, user.id) };
  }

  /** Manual issue (exceptions: attended elsewhere, legacy records). */
  @Post('programs/:id/certificates')
  @RequirePermissions('lms.manage')
  @ApiZodBody(issueSchema)
  async issue(@Param('id', id) programId: string, @Body(zodPipe(issueSchema)) body: z.output<typeof issueSchema>, @CurrentUser() user: AuthUser) {
    const e = await this.lms.enrollmentById(body.enrollmentId);
    if (e.programId !== programId) throw AppException.badRequest('VALIDATION_FAILED', 'Kayıt bu programa ait değil.');
    return { data: await this.certificates.issue(body.enrollmentId, user.id) };
  }

  @Post('certificates/:id/revoke')
  @RequirePermissions('lms.manage')
  @ApiZodBody(certificateRevokeSchema)
  async revoke(@Param('id', id) certificateId: string, @Body(zodPipe(certificateRevokeSchema)) body: z.output<typeof certificateRevokeSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.certificates.revoke(certificateId, body.reason, user.id) };
  }

  @Get('certificates/:id/pdf')
  @RequirePermissions('lms.manage')
  async staffPdf(@Param('id', id) certificateId: string, @Res() res: Response) {
    sendPdf(res, await this.certificates.pdf(certificateId, null));
  }
}

/* ───────────── learner ───────────── */

@ApiTags('lms: assessment (learner)')
@Controller('learn')
export class AssessLearnerController {
  constructor(
    private readonly assessments: AssessmentsService,
    private readonly assignments: AssignmentsService,
    private readonly certificates: CertificatesService,
    private readonly lms: LmsAccess,
  ) {}

  @Get('programs/:id/assessments')
  async list(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.assessments.forLearner(user, programId) };
  }

  @Post('assessments/:id/attempts')
  async start(@Param('id', id) assessmentId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.assessments.start(user, assessmentId) };
  }

  @Get('attempts/:id')
  async attempt(@Param('id', id) attemptId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.assessments.attemptView(attemptId, user.id) };
  }

  @Put('attempts/:id/answers')
  @ApiZodBody(answerSaveSchema)
  async save(@Param('id', id) attemptId: string, @Body(zodPipe(answerSaveSchema)) body: z.output<typeof answerSaveSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.assessments.saveAnswers(user, attemptId, body.answers) };
  }

  @Post('attempts/:id/submit')
  async submit(@Param('id', id) attemptId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.assessments.submit(user, attemptId) };
  }

  @Get('lessons/:id/assignments')
  async lessonAssignments(@Param('id', id) lessonId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.assignments.forLesson(user, lessonId) };
  }

  @Post('assignments/:id/submissions')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MATERIAL_MAX_MB * 1024 * 1024 + 1, files: 1 } }))
  async submitAssignment(
    @Param('id', id) assignmentId: string,
    @Body() raw: Record<string, unknown>,
    @UploadedFile() file: { buffer: Buffer; originalname: string; size: number } | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    const body = zodPipe(submissionSchema).transform(raw);
    return { data: await this.assignments.submit(user, assignmentId, body, file) };
  }

  @Get('submissions/:id/file')
  async submissionFile(@Param('id', id) submissionId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    sendFile(res, await this.assignments.learnerFile(user, submissionId));
  }

  @Get('certificates')
  async mine(@CurrentUser() user: AuthUser) {
    return { data: await this.certificates.mine(user.id) };
  }

  @Get('programs/:id/certificate')
  async status(@Param('id', id) programId: string, @CurrentUser() user: AuthUser) {
    const e = await this.lms.enrollment(user.id, programId);
    if (!e) throw AppException.forbidden('Bu programa kayıtlı değilsiniz.');
    const cert = await this.lms.certificateOf(e.id);
    return { data: { certificate: cert, check: cert ? null : await this.certificates.check(e.id) } };
  }

  @Get('certificates/:id/pdf')
  async pdf(@Param('id', id) certificateId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    sendPdf(res, await this.certificates.pdf(certificateId, user.id));
  }
}

@ApiTags('public: certificates')
@Public()
@Controller('public/certificates')
export class PublicCertificateController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get(':serial')
  async verify(@Param('serial') serial: string) {
    if (!certificateSerialSchema.safeParse(serial).success) throw AppException.notFound('Sertifika bulunamadı.');
    const c = await this.certificates.publicVerify(serial);
    if (!c) throw AppException.notFound('Sertifika bulunamadı.');
    return { data: c };
  }
}
