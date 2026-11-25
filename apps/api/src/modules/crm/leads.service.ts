import { type LeadUpsertInput, type PipelineUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService } from '../system/index.js';
import { ActivityService } from './activity.service.js';

const DEFAULT_STAGES = [
  { name: 'Yeni', category: 'OPEN', probability: 10 },
  { name: 'İletişime geçildi', category: 'OPEN', probability: 20 },
  { name: 'Nitelikli', category: 'OPEN', probability: 40 },
  { name: 'Teklif gönderildi', category: 'OPEN', probability: 60 },
  { name: 'Müzakere', category: 'OPEN', probability: 80 },
  { name: 'Kazanıldı', category: 'WON', probability: 100 },
  { name: 'Kaybedildi', category: 'LOST', probability: 0 },
  { name: 'Arşiv', category: 'ARCHIVED', probability: 0 },
] as const;

const toMajor = (minor: bigint | null) => (minor === null ? null : Number(minor) / 100);

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
  ) {}

  /** Creates the two default pipelines (individual, corporate) when none exist. */
  async ensureDefaultPipelines(tx: Tx = this.prisma) {
    if (await tx.pipeline.count()) return;
    for (const [i, p] of [
      { name: 'Bireysel satış', kind: 'INDIVIDUAL' as const },
      { name: 'Kurumsal satış', kind: 'CORPORATE' as const },
    ].entries()) {
      await tx.pipeline.create({
        data: { ...p, isDefault: true, position: i, stages: { create: DEFAULT_STAGES.map((s, position) => ({ ...s, position })) } },
      });
    }
  }

  async pipelines() {
    await this.ensureDefaultPipelines();
    const rows = await this.prisma.pipeline.findMany({
      orderBy: { position: 'asc' },
      include: { stages: { orderBy: { position: 'asc' }, include: { _count: { select: { leads: { where: { deletedAt: null } } } } } } },
    });
    return rows.map((p) => ({ ...p, stages: p.stages.map(({ _count, ...s }) => ({ ...s, leadCount: _count.leads })) }));
  }

  async createPipeline(input: PipelineUpsertInput & { stages: { name: string; category: 'OPEN' | 'WON' | 'LOST' | 'ARCHIVED'; probability: number }[] }) {
    const count = await this.prisma.pipeline.count();
    const p = await this.prisma.pipeline.create({
      data: { name: input.name, kind: input.kind, position: count, stages: { create: input.stages.map((s, position) => ({ name: s.name, category: s.category, probability: s.probability, position })) } },
    });
    return (await this.pipelines()).find((x) => x.id === p.id)!;
  }

  /**
   * Updates name and stages (rename, reorder, add). Stages missing from the input are deleted
   * only when no lead is in them.
   */
  async updatePipeline(id: string, input: PipelineUpsertInput & { stages: { id?: string; name: string; category: 'OPEN' | 'WON' | 'LOST' | 'ARCHIVED'; probability: number }[] }, actor: AuthUser) {
    const current = await this.prisma.pipeline.findUnique({ where: { id }, include: { stages: { include: { _count: { select: { leads: true } } } } } });
    if (!current) throw AppException.notFound('Satış hattı bulunamadı.');
    const keep = new Set(input.stages.map((s) => s.id).filter(Boolean));
    const foreign = input.stages.find((s) => s.id && !current.stages.some((c) => c.id === s.id));
    if (foreign) throw AppException.badRequest('VALIDATION_FAILED', 'Aşama bu satış hattına ait değil.');
    const removed = current.stages.filter((s) => !keep.has(s.id));
    const blocked = removed.find((s) => s._count.leads > 0);
    if (blocked) throw AppException.conflict(`"${blocked.name}" aşamasında fırsatlar var; önce onları başka aşamaya taşıyın.`);

    await this.prisma.$transaction(async (tx) => {
      await tx.pipeline.update({ where: { id }, data: { name: input.name, kind: input.kind } });
      if (removed.length) await tx.pipelineStage.deleteMany({ where: { id: { in: removed.map((s) => s.id) } } });
      for (const [position, s] of input.stages.entries()) {
        const data = { name: s.name, category: s.category, probability: s.probability, position };
        if (s.id) await tx.pipelineStage.update({ where: { id: s.id }, data });
        else await tx.pipelineStage.create({ data: { ...data, pipelineId: id } });
      }
      await this.audit.record({ actorUserId: actor.id, action: 'crm.pipeline.update', entityType: 'pipeline', entityId: id, after: input }, tx);
    });
    return (await this.pipelines()).find((x) => x.id === id)!;
  }

  /** Kanban data: stages with their (non-deleted) leads. */
  async board(pipelineId: string, q: { ownerId?: string; q?: string }) {
    const pipeline = (await this.pipelines()).find((p) => p.id === pipelineId);
    if (!pipeline) throw AppException.notFound('Satış hattı bulunamadı.');
    const leads = await this.prisma.lead.findMany({
      where: {
        pipelineId,
        deletedAt: null,
        ...(q.ownerId ? { ownerId: q.ownerId } : {}),
        ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { contact: { email: { contains: q.q.toLowerCase() } } }] } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        stageId: true,
        valueMinor: true,
        currency: true,
        expectedCloseAt: true,
        updatedAt: true,
        contact: { select: { id: true, firstName: true, lastName: true } },
        company: { select: { id: true, name: true } },
        owner: { select: { email: true } },
      },
    });
    return {
      pipeline,
      stages: pipeline.stages.map((s) => {
        const items = leads.filter((l) => l.stageId === s.id).map((l) => ({ ...l, value: toMajor(l.valueMinor), valueMinor: undefined }));
        return { ...s, leads: items, total: items.reduce((sum, l) => sum + (l.value ?? 0), 0) };
      }),
    };
  }

  async get(id: string) {
    const l = await this.prisma.lead.findFirst({
      where: { id, deletedAt: null },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        company: { select: { id: true, name: true } },
        owner: { select: { id: true, email: true } },
        pipeline: { include: { stages: { orderBy: { position: 'asc' } } } },
        stage: true,
        history: { orderBy: { changedAt: 'desc' }, include: { fromStage: { select: { name: true } }, toStage: { select: { name: true } }, changedBy: { select: { email: true } } } },
        notes: { orderBy: { createdAt: 'desc' }, include: { author: { select: { email: true } } } },
        tasks: { orderBy: { dueAt: 'asc' }, include: { assignee: { select: { email: true } } } },
      },
    });
    if (!l) throw AppException.notFound('Fırsat bulunamadı.');
    return {
      ...l,
      value: toMajor(l.valueMinor),
      valueMinor: undefined,
      notes: l.notes.map((n) => ({ ...n, author: n.author?.email ?? null })),
      history: l.history.map((h) => ({ id: h.id, from: h.fromStage?.name ?? null, to: h.toStage.name, by: h.changedBy?.email ?? null, at: h.changedAt })),
    };
  }

  async create(input: LeadUpsertInput, actor: AuthUser, tx?: Tx) {
    const run = async (t: Tx) => {
      const stage = await this.resolveStage(t, input.pipelineId, input.stageId);
      const contact = await t.contact.findFirst({ where: { id: input.contactId, deletedAt: null } });
      if (!contact) throw AppException.badRequest('VALIDATION_FAILED', 'Kişi bulunamadı.');
      const lead = await t.lead.create({
        data: {
          title: input.title,
          contactId: input.contactId,
          companyId: input.companyId ?? contact.companyId ?? null,
          pipelineId: input.pipelineId,
          stageId: stage.id,
          valueMinor: input.value == null ? null : BigInt(Math.round(input.value * 100)),
          expectedCloseAt: input.expectedCloseAt ?? null,
          ownerId: input.ownerId ?? contact.ownerId ?? null,
          source: input.source ?? null,
        },
      });
      await t.leadStageHistory.create({ data: { leadId: lead.id, toStageId: stage.id, changedById: actor.id } });
      await this.activity.record({ contactId: input.contactId, type: 'LEAD_CREATED', channel: 'ADMIN', subjectType: 'lead', subjectId: lead.id, metadata: { title: input.title }, actorUserId: actor.id }, t);
      return lead;
    };
    const lead = tx ? await run(tx) : await this.prisma.$transaction(run);
    return tx ? lead : this.get(lead.id);
  }

  async update(id: string, input: LeadUpsertInput) {
    const current = await this.prisma.lead.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw AppException.notFound('Fırsat bulunamadı.');
    if (input.pipelineId !== current.pipelineId) throw AppException.badRequest('VALIDATION_FAILED', 'Satış hattı değiştirilemez; yeni fırsat oluşturun.');
    await this.prisma.lead.update({
      where: { id },
      data: {
        title: input.title,
        contactId: input.contactId,
        companyId: input.companyId ?? null,
        valueMinor: input.value == null ? null : BigInt(Math.round(input.value * 100)),
        expectedCloseAt: input.expectedCloseAt ?? null,
        ownerId: input.ownerId ?? null,
        source: input.source ?? null,
      },
    });
    return this.get(id);
  }

  /** Moves a lead to another stage of its pipeline; WON makes the contact a customer. */
  async move(id: string, stageId: string, lostReason: string | undefined, actor: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, deletedAt: null }, include: { stage: true } });
    if (!lead) throw AppException.notFound('Fırsat bulunamadı.');
    if (lead.stageId === stageId) return this.get(id);
    const target = await this.prisma.pipelineStage.findFirst({ where: { id: stageId, pipelineId: lead.pipelineId } });
    if (!target) throw AppException.badRequest('VALIDATION_FAILED', 'Aşama bu satış hattına ait değil.');
    if (target.category === 'LOST' && !lostReason?.trim()) {
      throw AppException.badRequest('VALIDATION_FAILED', 'Kaybedilme nedenini yazın.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.lead.update({
        where: { id },
        data: {
          stageId,
          closedAt: target.category === 'OPEN' ? null : new Date(),
          lostReason: target.category === 'LOST' ? lostReason!.trim() : null,
        },
      });
      await tx.leadStageHistory.create({ data: { leadId: id, fromStageId: lead.stageId, toStageId: stageId, changedById: actor.id } });
      if (target.category === 'WON') await tx.contact.update({ where: { id: lead.contactId }, data: { lifecycle: 'CUSTOMER' } });
      await this.activity.record(
        { contactId: lead.contactId, type: 'LEAD_STAGE_CHANGED', channel: 'ADMIN', subjectType: 'lead', subjectId: id, metadata: { title: lead.title, from: lead.stage.name, to: target.name }, actorUserId: actor.id },
        tx,
      );
    });
    return this.get(id);
  }

  async remove(id: string, actor: AuthUser) {
    const l = await this.prisma.lead.findFirst({ where: { id, deletedAt: null } });
    if (!l) throw AppException.notFound('Fırsat bulunamadı.');
    await this.prisma.$transaction(async (tx) => {
      await tx.lead.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.record({ actorUserId: actor.id, action: 'crm.lead.delete', entityType: 'lead', entityId: id, before: { title: l.title } }, tx);
    });
  }

  async exportRows(pipelineId?: string) {
    const rows = await this.prisma.lead.findMany({
      where: { deletedAt: null, ...(pipelineId ? { pipelineId } : {}) },
      orderBy: { createdAt: 'asc' },
      take: 50_000,
      include: { contact: true, company: true, pipeline: true, stage: true, owner: { select: { email: true } } },
    });
    return rows.map((l) => ({
      Başlık: l.title,
      'Satış hattı': l.pipeline.name,
      Aşama: l.stage.name,
      'Tutar (TRY)': toMajor(l.valueMinor) ?? '',
      Kişi: `${l.contact.firstName} ${l.contact.lastName}`.trim(),
      'E-posta': l.contact.email ?? '',
      Kurum: l.company?.name ?? '',
      Sorumlu: l.owner?.email ?? '',
      Kaynak: l.source ?? '',
      'Tahmini kapanış': l.expectedCloseAt?.toISOString().slice(0, 10) ?? '',
      'Kaybedilme nedeni': l.lostReason ?? '',
      Oluşturulma: l.createdAt.toISOString(),
    }));
  }

  /** First OPEN stage of the default pipeline of a kind (used by form → lead automation). */
  async defaultEntry(kind: 'INDIVIDUAL' | 'CORPORATE', tx: Tx = this.prisma) {
    await this.ensureDefaultPipelines(tx);
    const p = await tx.pipeline.findFirst({ where: { kind }, orderBy: [{ isDefault: 'desc' }, { position: 'asc' }], include: { stages: { where: { category: 'OPEN' }, orderBy: { position: 'asc' }, take: 1 } } });
    if (!p?.stages[0]) throw new Error(`No open stage in ${kind} pipeline`);
    return { pipelineId: p.id, stageId: p.stages[0].id };
  }

  private async resolveStage(tx: Tx, pipelineId: string, stageId?: string) {
    if (stageId) {
      const s = await tx.pipelineStage.findFirst({ where: { id: stageId, pipelineId } });
      if (!s) throw AppException.badRequest('VALIDATION_FAILED', 'Aşama bu satış hattına ait değil.');
      return s;
    }
    const first = await tx.pipelineStage.findFirst({ where: { pipelineId, category: 'OPEN' }, orderBy: { position: 'asc' } });
    if (!first) throw AppException.badRequest('VALIDATION_FAILED', 'Satış hattı bulunamadı.');
    return first;
  }
}
