import { type LessonUpsertInput, type ModuleUpsertInput } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { type Prisma } from '@cozomia/database';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { AuditService } from '../system/index.js';

export const MATERIAL_MAX_MB = 50;

/** Content sniffing for private course files (never trust extension or client MIME). */
export function sniffMaterial(buf: Buffer, name: string): { mime: string; ext: string } | null {
  const head = buf.subarray(0, 8);
  if (head.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (head[0] === 0x89 && head.subarray(1, 4).toString('latin1') === 'PNG') return { mime: 'image/png', ext: 'png' };
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
    const ext = name.toLowerCase().match(/\.(docx|xlsx|pptx|zip)$/)?.[1] ?? 'zip';
    const mime = {
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      zip: 'application/zip',
    }[ext]!;
    return { mime, ext };
  }
  // Plain text / CSV: valid UTF-8 without NUL bytes.
  if (/\.(csv|txt)$/i.test(name) && !buf.includes(0) && Buffer.from(buf.toString('utf8'), 'utf8').equals(buf)) {
    return name.toLowerCase().endsWith('.csv') ? { mime: 'text/csv; charset=utf-8', ext: 'csv' } : { mime: 'text/plain; charset=utf-8', ext: 'txt' };
  }
  return null;
}

const treeInclude = {
  lessons: {
    orderBy: { position: 'asc' },
    include: {
      materials: { orderBy: { position: 'asc' }, select: { id: true, kind: true, title: true, fileName: true, mime: true, size: true, url: true, isDownloadable: true, position: true } },
      prerequisites: { select: { requiredLessonId: true } },
      _count: { select: { liveSessions: true } },
    },
  },
} satisfies Prisma.CourseModuleInclude;

@Injectable()
export class CurriculumService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async tree(programId: string) {
    const [program, modules, instructors] = await Promise.all([
      this.prisma.program.findUniqueOrThrow({ where: { id: programId }, select: { id: true, title: true, slug: true, status: true, cohorts: { orderBy: { startsAt: 'asc' }, select: { id: true, name: true, startsAt: true, endsAt: true, status: true } } } }),
      this.prisma.courseModule.findMany({ where: { programId }, orderBy: { position: 'asc' }, include: treeInclude }),
      this.prisma.programInstructor.findMany({ where: { programId }, include: { user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } } } }),
    ]);
    return {
      program,
      modules: modules.map((m) => ({ ...m, lessons: m.lessons.map(({ prerequisites, _count, ...l }) => ({ ...l, prerequisiteIds: prerequisites.map((p) => p.requiredLessonId), liveSessionCount: _count.liveSessions })) })),
      instructors: instructors.map((i) => ({ userId: i.userId, role: i.role, email: i.user.email, name: `${i.user.profile?.firstName ?? ''} ${i.user.profile?.lastName ?? ''}`.trim() })),
    };
  }

  /* ───────────── modules ───────────── */

  async createModule(programId: string, input: ModuleUpsertInput, actorId: string) {
    const last = await this.prisma.courseModule.aggregate({ where: { programId }, _max: { position: true } });
    const m = await this.prisma.courseModule.create({ data: { ...input, programId, position: (last._max.position ?? -1) + 1 } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.module.create', entityType: 'course_module', entityId: m.id, after: input });
    return m;
  }

  async updateModule(id: string, input: ModuleUpsertInput, actorId: string) {
    const m = await this.prisma.courseModule.update({ where: { id }, data: input });
    await this.audit.record({ actorUserId: actorId, action: 'lms.module.update', entityType: 'course_module', entityId: id, after: input });
    return m;
  }

  async deleteModule(id: string, actorId: string) {
    const progress = await this.prisma.lessonProgress.count({ where: { lesson: { moduleId: id } } });
    if (progress) throw AppException.conflict('Bu modüldeki dersleri tamamlayan öğrenciler var; modülü silmek yerine derslerini taslağa alın.');
    const files = await this.prisma.lessonMaterial.findMany({ where: { lesson: { moduleId: id }, storageKey: { not: null } }, select: { storageKey: true } });
    await this.prisma.courseModule.delete({ where: { id } });
    for (const f of files) await this.storage.delete(f.storageKey!).catch(() => undefined);
    await this.audit.record({ actorUserId: actorId, action: 'lms.module.delete', entityType: 'course_module', entityId: id });
  }

  /** Applies a full new order; lessons may move between modules of the same program. */
  async reorder(programId: string, order: { id: string; lessonIds: string[] }[], actorId: string) {
    const modules = await this.prisma.courseModule.findMany({ where: { programId }, select: { id: true } });
    const lessons = await this.prisma.lesson.findMany({ where: { module: { programId } }, select: { id: true } });
    const mIds = new Set(modules.map((m) => m.id));
    const lIds = new Set(lessons.map((l) => l.id));
    const sentL = order.flatMap((m) => m.lessonIds);
    if (order.length !== mIds.size || order.some((m) => !mIds.has(m.id)) || sentL.length !== lIds.size || sentL.some((l) => !lIds.has(l))) {
      throw AppException.badRequest('VALIDATION_FAILED', 'Sıralama güncel değil; sayfayı yenileyip tekrar deneyin.');
    }
    await this.prisma.$transaction([
      ...order.map((m, i) => this.prisma.courseModule.update({ where: { id: m.id }, data: { position: i } })),
      ...order.flatMap((m) => m.lessonIds.map((l, j) => this.prisma.lesson.update({ where: { id: l }, data: { moduleId: m.id, position: j } }))),
    ]);
    await this.audit.record({ actorUserId: actorId, action: 'lms.curriculum.reorder', entityType: 'program', entityId: programId });
  }

  /* ───────────── lessons ───────────── */

  async createLesson(programId: string, input: LessonUpsertInput, actorId: string) {
    await this.assertModuleInProgram(input.moduleId, programId);
    await this.assertPrereqs(programId, input.prerequisiteIds);
    const last = await this.prisma.lesson.aggregate({ where: { moduleId: input.moduleId }, _max: { position: true } });
    const { prerequisiteIds, body, ...data } = input;
    const l = await this.prisma.lesson.create({
      data: { ...data, body: (body ?? undefined) as Prisma.InputJsonValue | undefined, position: (last._max.position ?? -1) + 1, prerequisites: { create: prerequisiteIds.map((id) => ({ requiredLessonId: id })) } },
    });
    await this.audit.record({ actorUserId: actorId, action: 'lms.lesson.create', entityType: 'lesson', entityId: l.id, after: { title: input.title } });
    return l;
  }

  async updateLesson(id: string, programId: string, input: LessonUpsertInput, actorId: string) {
    await this.assertModuleInProgram(input.moduleId, programId);
    if (input.prerequisiteIds.includes(id)) throw AppException.badRequest('VALIDATION_FAILED', 'Ders kendisine ön koşul olamaz.');
    await this.assertPrereqs(programId, input.prerequisiteIds, id);
    const { prerequisiteIds, body, ...data } = input;
    const l = await this.prisma.$transaction(async (tx) => {
      await tx.lessonPrerequisite.deleteMany({ where: { lessonId: id } });
      return tx.lesson.update({
        where: { id },
        data: { ...data, body: (body ?? undefined) as Prisma.InputJsonValue | undefined, prerequisites: { create: prerequisiteIds.map((p) => ({ requiredLessonId: p })) } },
      });
    });
    await this.audit.record({ actorUserId: actorId, action: 'lms.lesson.update', entityType: 'lesson', entityId: id, after: { title: input.title, status: input.status } });
    return l;
  }

  async getLesson(id: string) {
    const l = await this.prisma.lesson.findUnique({ where: { id }, include: { materials: { orderBy: { position: 'asc' } }, prerequisites: { select: { requiredLessonId: true } } } });
    if (!l) throw AppException.notFound('Ders bulunamadı.');
    const { prerequisites, materials, ...rest } = l;
    return { ...rest, prerequisiteIds: prerequisites.map((p) => p.requiredLessonId), materials: materials.map(({ storageKey: _k, ...m }) => m) };
  }

  async deleteLesson(id: string, actorId: string) {
    if (await this.prisma.lessonProgress.count({ where: { lessonId: id, status: 'COMPLETED' } })) throw AppException.conflict('Bu dersi tamamlayan öğrenciler var; silmek yerine taslağa alın.');
    const files = await this.prisma.lessonMaterial.findMany({ where: { lessonId: id, storageKey: { not: null } }, select: { storageKey: true } });
    await this.prisma.lesson.delete({ where: { id } });
    for (const f of files) await this.storage.delete(f.storageKey!).catch(() => undefined);
    await this.audit.record({ actorUserId: actorId, action: 'lms.lesson.delete', entityType: 'lesson', entityId: id });
  }

  /* ───────────── materials ───────────── */

  async addFile(lessonId: string, programId: string, file: { buffer: Buffer; originalname: string; size: number } | undefined, title: string | undefined, actorId: string) {
    if (!file?.buffer?.length) throw AppException.badRequest('VALIDATION_FAILED', 'Dosya seçilmedi.');
    if (file.size > MATERIAL_MAX_MB * 1024 * 1024) throw AppException.badRequest('VALIDATION_FAILED', `Dosya en fazla ${MATERIAL_MAX_MB} MB olabilir.`);
    const kind = sniffMaterial(file.buffer, file.originalname);
    if (!kind) throw AppException.badRequest('VALIDATION_FAILED', 'Desteklenen dosyalar: PDF, PNG, JPEG, ZIP, Word, Excel, PowerPoint, CSV, TXT.');
    const id = crypto.randomUUID();
    const fileName = file.originalname.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 200) || `dosya.${kind.ext}`;
    const key = `private/lms/${programId}/${id}/file.${kind.ext}`;
    await this.storage.put(key, file.buffer, kind.mime);
    const last = await this.prisma.lessonMaterial.aggregate({ where: { lessonId }, _max: { position: true } });
    const m = await this.prisma.lessonMaterial.create({
      data: { id, lessonId, kind: 'FILE', title: (title?.trim() || fileName).slice(0, 200), storageKey: key, fileName, mime: kind.mime, size: file.size, position: (last._max.position ?? -1) + 1 },
    });
    await this.audit.record({ actorUserId: actorId, action: 'lms.material.upload', entityType: 'lesson_material', entityId: id, after: { lessonId, fileName } });
    const { storageKey: _k, ...dto } = m;
    return dto;
  }

  async addLink(lessonId: string, input: { kind: 'VIDEO' | 'LINK'; title: string; url: string }, actorId: string) {
    const last = await this.prisma.lessonMaterial.aggregate({ where: { lessonId }, _max: { position: true } });
    const m = await this.prisma.lessonMaterial.create({ data: { lessonId, kind: input.kind, title: input.title, url: input.url, isDownloadable: false, position: (last._max.position ?? -1) + 1 } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.material.create', entityType: 'lesson_material', entityId: m.id, after: input });
    return m;
  }

  async updateMaterial(id: string, input: { title: string; isDownloadable: boolean }) {
    const { storageKey: _k, ...m } = await this.prisma.lessonMaterial.update({ where: { id }, data: input });
    return m;
  }

  async deleteMaterial(id: string, actorId: string) {
    const m = await this.prisma.lessonMaterial.findUnique({ where: { id } });
    if (!m) throw AppException.notFound('Materyal bulunamadı.');
    await this.prisma.lessonMaterial.delete({ where: { id } });
    if (m.storageKey) await this.storage.delete(m.storageKey).catch(() => undefined);
    await this.audit.record({ actorUserId: actorId, action: 'lms.material.delete', entityType: 'lesson_material', entityId: id, before: { title: m.title } });
  }

  async lessonIdOfMaterial(id: string): Promise<string> {
    const m = await this.prisma.lessonMaterial.findUnique({ where: { id }, select: { lessonId: true } });
    if (!m) throw AppException.notFound('Materyal bulunamadı.');
    return m.lessonId;
  }

  /* ───────────── instructors ───────────── */

  async assignInstructor(programId: string, userId: string, role: 'LEAD' | 'ASSISTANT', actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { roles: { include: { role: true } } } });
    if (!user) throw AppException.notFound('Kullanıcı bulunamadı.');
    if (!user.roles.some((r) => ['INSTRUCTOR', 'ADMIN', 'SUPER_ADMIN'].includes(r.role.key))) throw AppException.badRequest('VALIDATION_FAILED', 'Kullanıcının Eğitmen rolü olmalı.');
    await this.prisma.programInstructor.upsert({ where: { programId_userId: { programId, userId } }, create: { programId, userId, role }, update: { role } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.instructor.assign', entityType: 'program', entityId: programId, after: { userId, role } });
  }

  async removeInstructor(programId: string, userId: string, actorId: string) {
    await this.prisma.programInstructor.deleteMany({ where: { programId, userId } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.instructor.remove', entityType: 'program', entityId: programId, after: { userId } });
  }

  /* ───────────── helpers ───────────── */

  private async assertModuleInProgram(moduleId: string, programId: string) {
    if (!(await this.prisma.courseModule.count({ where: { id: moduleId, programId } }))) throw AppException.badRequest('VALIDATION_FAILED', 'Modül bu programa ait değil.');
  }

  /** Prerequisites must be lessons of the same program and must not create a cycle. */
  private async assertPrereqs(programId: string, ids: string[], selfId?: string) {
    if (!ids.length) return;
    const found = await this.prisma.lesson.count({ where: { id: { in: ids }, module: { programId } } });
    if (found !== new Set(ids).size) throw AppException.badRequest('VALIDATION_FAILED', 'Ön koşul dersleri bu programdan olmalı.');
    if (!selfId) return;
    const edges = await this.prisma.lessonPrerequisite.findMany({ where: { lesson: { module: { programId } } } });
    const graph = new Map<string, string[]>();
    for (const e of edges) if (e.lessonId !== selfId) graph.set(e.lessonId, [...(graph.get(e.lessonId) ?? []), e.requiredLessonId]);
    graph.set(selfId, ids);
    const seen = new Set<string>();
    const stack = [...ids];
    while (stack.length) {
      const n = stack.pop()!;
      if (n === selfId) throw AppException.badRequest('VALIDATION_FAILED', 'Ön koşullar döngü oluşturuyor.');
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...(graph.get(n) ?? []));
    }
  }
}
