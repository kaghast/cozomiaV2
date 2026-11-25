import { type TaskUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type AuthUser } from '../identity/index.js';
import { pageMeta } from '../system/index.js';
import { ActivityService } from './activity.service.js';

/** Notes and tasks attached to contacts, companies or leads. */
@Injectable()
export class WorkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async addNote(input: { contactId?: string; companyId?: string; leadId?: string; body: string; isPinned: boolean }, actor: AuthUser) {
    await this.assertTarget(input);
    const note = await this.prisma.$transaction(async (tx) => {
      const n = await tx.crmNote.create({ data: { ...input, authorId: actor.id } });
      const contactId = input.contactId ?? (input.leadId ? (await tx.lead.findUnique({ where: { id: input.leadId } }))?.contactId : undefined);
      if (contactId) await this.activity.record({ contactId, type: 'NOTE_ADDED', channel: 'ADMIN', subjectType: 'note', subjectId: n.id, actorUserId: actor.id }, tx);
      return n;
    });
    return note;
  }

  async updateNote(id: string, data: { body: string; isPinned: boolean }, actor: AuthUser) {
    const n = await this.prisma.crmNote.findUnique({ where: { id } });
    if (!n) throw AppException.notFound('Not bulunamadı.');
    if (n.authorId !== actor.id && !actor.isSuperAdmin) throw AppException.forbidden('Yalnızca kendi notlarınızı düzenleyebilirsiniz.');
    return this.prisma.crmNote.update({ where: { id }, data });
  }

  async removeNote(id: string, actor: AuthUser) {
    const n = await this.prisma.crmNote.findUnique({ where: { id } });
    if (!n) throw AppException.notFound('Not bulunamadı.');
    if (n.authorId !== actor.id && !actor.isSuperAdmin) throw AppException.forbidden('Yalnızca kendi notlarınızı silebilirsiniz.');
    await this.prisma.crmNote.delete({ where: { id } });
  }

  async tasks(q: { page: number; pageSize: number; q?: string; status?: string; assignee?: string; due?: string; contactId?: string; leadId?: string }, actor: AuthUser) {
    const now = new Date();
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const where = {
      ...(q.status ? { status: q.status as 'OPEN' } : {}),
      ...(q.assignee === 'me' ? { assigneeId: actor.id } : q.assignee ? { assigneeId: q.assignee } : {}),
      ...(q.contactId ? { contactId: q.contactId } : {}),
      ...(q.leadId ? { leadId: q.leadId } : {}),
      ...(q.due === 'overdue' ? { dueAt: { lt: now }, status: 'OPEN' as const } : {}),
      ...(q.due === 'today' ? { dueAt: { lte: endOfToday } } : {}),
      ...(q.due === 'week' ? { dueAt: { lte: new Date(now.getTime() + 7 * 86400_000) } } : {}),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' as const } } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.crmTask.count({ where }),
      this.prisma.crmTask.findMany({
        where,
        orderBy: [{ status: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          assignee: { select: { id: true, email: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
          lead: { select: { id: true, title: true } },
          company: { select: { id: true, name: true } },
        },
      }),
    ]);
    return { data: rows, meta: pageMeta(q, total) };
  }

  async createTask(input: TaskUpsertInput, actor: AuthUser) {
    await this.assertTarget(input);
    return this.prisma.crmTask.create({ data: { ...this.taskFields(input), assigneeId: input.assigneeId ?? actor.id, createdById: actor.id } });
  }

  async updateTask(id: string, input: TaskUpsertInput) {
    if (!(await this.prisma.crmTask.count({ where: { id } }))) throw AppException.notFound('Görev bulunamadı.');
    await this.assertTarget(input);
    return this.prisma.crmTask.update({ where: { id }, data: { ...this.taskFields(input), assigneeId: input.assigneeId ?? null } });
  }

  async setTaskStatus(id: string, status: 'OPEN' | 'DONE' | 'CANCELLED', actor: AuthUser) {
    const t = await this.prisma.crmTask.findUnique({ where: { id } });
    if (!t) throw AppException.notFound('Görev bulunamadı.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.crmTask.update({ where: { id }, data: { status, completedAt: status === 'DONE' ? new Date() : null } });
      if (status === 'DONE' && t.status !== 'DONE' && t.contactId) {
        await this.activity.record({ contactId: t.contactId, type: 'TASK_COMPLETED', channel: 'ADMIN', subjectType: 'task', subjectId: id, metadata: { title: t.title }, actorUserId: actor.id }, tx);
      }
      return updated;
    });
  }

  async removeTask(id: string) {
    await this.prisma.crmTask.deleteMany({ where: { id } });
  }

  private taskFields(input: TaskUpsertInput) {
    return {
      title: input.title,
      description: input.description ?? null,
      dueAt: input.dueAt ?? null,
      priority: input.priority ?? 'NORMAL',
      contactId: input.contactId ?? null,
      companyId: input.companyId ?? null,
      leadId: input.leadId ?? null,
    };
  }

  private async assertTarget(input: { contactId?: string | null; companyId?: string | null; leadId?: string | null; assigneeId?: string | null }) {
    const checks: Promise<number>[] = [];
    if (input.contactId) checks.push(this.prisma.contact.count({ where: { id: input.contactId, deletedAt: null } }));
    if (input.companyId) checks.push(this.prisma.company.count({ where: { id: input.companyId, deletedAt: null } }));
    if (input.leadId) checks.push(this.prisma.lead.count({ where: { id: input.leadId, deletedAt: null } }));
    if (input.assigneeId) checks.push(this.prisma.user.count({ where: { id: input.assigneeId, deletedAt: null, roles: { some: { role: { key: { not: 'STUDENT' } } } } } }));
    if ((await Promise.all(checks)).some((n) => n === 0)) throw AppException.badRequest('VALIDATION_FAILED', 'Bağlı kayıt veya görevli bulunamadı.');
  }
}
