import { type CompanyUpsertInput, type ContactListQuery, type ContactUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService, pageMeta } from '../system/index.js';
import { ActivityService } from './activity.service.js';

type ContactInput = Omit<ContactUpsertInput, 'tagIds'> & { tagIds: string[]; email?: string | null; phone?: string | null };

const listSelect = {
  id: true,
  type: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  lifecycle: true,
  lastActivityAt: true,
  createdAt: true,
  userId: true,
  company: { select: { id: true, name: true } },
  owner: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
  tags: { select: { tag: { select: { id: true, name: true, color: true } } } },
} as const;

function flatten<T extends { tags: { tag: unknown }[] }>(c: T) {
  return { ...c, tags: c.tags.map((t) => t.tag) };
}

function emailTaken(err: unknown): never {
  if ((err as { code?: string }).code === 'P2002') {
    throw AppException.conflict('Bu e-posta adresiyle kayıtlı başka bir kişi var.', 'CONFLICT');
  }
  throw err;
}

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
  ) {}

  private where(q: Partial<ContactListQuery>, actor?: AuthUser) {
    return {
      deletedAt: null,
      ...(q.lifecycle ? { lifecycle: q.lifecycle } : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(q.companyId ? { companyId: q.companyId } : {}),
      ...(q.tagId ? { tags: { some: { tagId: q.tagId } } } : {}),
      ...(q.ownerId === 'me' && actor ? { ownerId: actor.id } : q.ownerId === 'none' ? { ownerId: null } : q.ownerId ? { ownerId: q.ownerId } : {}),
      ...(q.q
        ? {
            OR: [
              { firstName: { contains: q.q, mode: 'insensitive' as const } },
              { lastName: { contains: q.q, mode: 'insensitive' as const } },
              { email: { contains: q.q.toLowerCase() } },
              { phone: { contains: q.q.replace(/[\s()-]/g, '') } },
              { company: { name: { contains: q.q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
  }

  async list(q: ContactListQuery, actor: AuthUser) {
    const where = this.where(q, actor);
    const sortField = q.sort?.replace(/^-/, '');
    const dir = q.sort?.startsWith('-') ? 'desc' : 'asc';
    const orderBy =
      sortField === 'name' ? [{ firstName: dir }, { lastName: dir }] : sortField === 'createdAt' ? { createdAt: dir } : [{ lastActivityAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }];
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({ where, orderBy: orderBy as never, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: listSelect }),
    ]);
    return { data: rows.map(flatten), meta: pageMeta(q, total) };
  }

  /** Everything needed for the 360° profile, except the paginated timeline. */
  async get(id: string) {
    const c = await this.prisma.contact.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...listSelect,
        jobTitle: true,
        leadSource: true,
        companyId: true,
        ownerId: true,
        updatedAt: true,
        user: { select: { id: true, status: true, lastLoginAt: true, emailVerifiedAt: true } },
        leads: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: { id: true, title: true, valueMinor: true, currency: true, createdAt: true, stage: { select: { name: true, category: true } }, pipeline: { select: { name: true } } },
        },
        tasks: { where: { status: 'OPEN' }, orderBy: { dueAt: 'asc' }, select: { id: true, title: true, dueAt: true, priority: true, assignee: { select: { email: true } } } },
      },
    });
    if (!c) throw AppException.notFound('Kişi bulunamadı.');

    const [notes, consents, submissions, web] = await Promise.all([
      this.prisma.crmNote.findMany({ where: { contactId: id }, orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }], include: { author: { select: { email: true } } } }),
      this.prisma.consentRecord.findMany({
        where: { OR: [{ contactId: id }, ...(c.userId ? [{ userId: c.userId }] : [])], purpose: { in: ['PRIVACY_NOTICE_ACK', 'COMMUNICATION_EMAIL', 'COMMUNICATION_SMS', 'COMMUNICATION_WHATSAPP', 'MARKETING'] } },
        orderBy: { createdAt: 'desc' },
        select: { purpose: true, granted: true, source: true, policyVersion: true, createdAt: true },
      }),
      c.email
        ? this.prisma.formSubmission.findMany({
            where: { email: c.email, status: { not: 'SPAM' } },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: { id: true, status: true, subject: true, createdAt: true, form: { select: { title: true } } },
          })
        : [],
      this.prisma.$queryRaw<{ visitors: bigint; sessions: bigint; page_views: bigint; last_seen: Date | null }[]>`
        SELECT count(DISTINCT v.id)::bigint AS visitors, count(s.id)::bigint AS sessions,
               coalesce(sum(s.page_views), 0)::bigint AS page_views, max(s.last_seen_at) AS last_seen
        FROM visitors v LEFT JOIN visitor_sessions s ON s.visitor_id = v.id WHERE v.contact_id = ${id}::uuid`,
    ]);

    // Current state per consent purpose = newest record.
    const currentConsents = Object.values(
      consents.reduce<Record<string, (typeof consents)[number]>>((acc, r) => (acc[r.purpose] ? acc : { ...acc, [r.purpose]: r }), {}),
    );
    const w = web[0];
    return {
      ...flatten(c),
      notes: notes.map((n) => ({ ...n, author: n.author?.email ?? null })),
      consents: currentConsents,
      formSubmissions: submissions,
      leads: c.leads.map((l) => ({ ...l, value: l.valueMinor === null ? null : Number(l.valueMinor) / 100, valueMinor: undefined })),
      web: { visitors: Number(w?.visitors ?? 0), sessions: Number(w?.sessions ?? 0), pageViews: Number(w?.page_views ?? 0), lastSeenAt: w?.last_seen ?? null },
    };
  }

  async create(input: ContactInput, actor: AuthUser) {
    await this.assertRefs(input);
    try {
      const c = await this.prisma.$transaction(async (tx) => {
        const created = await tx.contact.create({
          data: { ...this.fields(input), tags: { create: input.tagIds.map((tagId) => ({ tagId })) } },
        });
        await this.activity.record({ contactId: created.id, type: 'CONTACT_CREATED', channel: 'ADMIN', actorUserId: actor.id }, tx);
        return created;
      });
      return this.get(c.id);
    } catch (err) {
      emailTaken(err);
    }
  }

  async update(id: string, input: ContactInput, actor: AuthUser) {
    const before = await this.prisma.contact.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw AppException.notFound('Kişi bulunamadı.');
    if (before.userId && input.email && input.email !== before.email) {
      throw AppException.conflict('Hesabı olan kişinin e-postası buradan değiştirilemez; kişi hesabından değiştirmelidir.');
    }
    await this.assertRefs(input);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.contact.update({ where: { id }, data: this.fields(input) });
        await tx.contactTag.deleteMany({ where: { contactId: id } });
        if (input.tagIds.length) await tx.contactTag.createMany({ data: input.tagIds.map((tagId) => ({ contactId: id, tagId })) });
        if (before.ownerId !== (input.ownerId ?? null)) {
          await this.audit.record({ actorUserId: actor.id, action: 'crm.contact.owner_change', entityType: 'contact', entityId: id, before: { ownerId: before.ownerId }, after: { ownerId: input.ownerId ?? null } }, tx);
        }
      });
    } catch (err) {
      emailTaken(err);
    }
    return this.get(id);
  }

  async remove(id: string, actor: AuthUser) {
    const c = await this.prisma.contact.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw AppException.notFound('Kişi bulunamadı.');
    if (c.userId) throw AppException.conflict('Hesabı olan bir kişi silinemez. Kişisel veri silme talepleri KVKK süreciyle (anonimleştirme) yürütülür.');
    await this.prisma.$transaction(async (tx) => {
      await tx.contact.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.record({ actorUserId: actor.id, action: 'crm.contact.delete', entityType: 'contact', entityId: id, before: { email: c.email, name: `${c.firstName} ${c.lastName}` } }, tx);
    });
  }

  /**
   * Finds the live contact for an e-mail or creates one (used by registration and forms).
   * Concurrent creators race on the partial unique index; the loser re-reads.
   */
  async findOrCreateByEmail(
    data: { email: string; firstName: string; lastName?: string; phone?: string | null; userId?: string | null; leadSource: string; type?: 'INDIVIDUAL' | 'CORPORATE' },
    tx: Tx = this.prisma,
  ): Promise<{ id: string; created: boolean }> {
    const email = data.email.trim().toLowerCase();
    const existing = await tx.contact.findFirst({ where: { email, deletedAt: null } });
    if (existing) {
      const patch: Record<string, unknown> = {};
      if (data.userId && !existing.userId) patch.userId = data.userId;
      if (data.phone && !existing.phone) patch.phone = data.phone;
      if (Object.keys(patch).length) await tx.contact.update({ where: { id: existing.id }, data: patch });
      return { id: existing.id, created: false };
    }
    try {
      const c = await tx.contact.create({
        data: { email, firstName: data.firstName.slice(0, 80), lastName: (data.lastName ?? '').slice(0, 80), phone: data.phone ?? null, userId: data.userId ?? null, leadSource: data.leadSource, type: data.type ?? 'INDIVIDUAL' },
      });
      return { id: c.id, created: true };
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') throw err;
      const again = await tx.contact.findFirstOrThrow({ where: { email, deletedAt: null } });
      return { id: again.id, created: false };
    }
  }

  /** Rows for CSV/XLSX export (same filters as the list, capped). */
  async exportRows(q: Partial<ContactListQuery>, actor: AuthUser) {
    const rows = await this.prisma.contact.findMany({ where: this.where(q, actor), orderBy: { createdAt: 'asc' }, take: 50_000, select: { ...listSelect, jobTitle: true, leadSource: true } });
    return rows.map((r) => ({
      Ad: r.firstName,
      Soyad: r.lastName,
      'E-posta': r.email ?? '',
      Telefon: r.phone ?? '',
      Kurum: r.company?.name ?? '',
      Unvan: r.jobTitle ?? '',
      Tür: r.type === 'CORPORATE' ? 'Kurumsal' : 'Bireysel',
      Aşama: r.lifecycle,
      Kaynak: r.leadSource ?? '',
      Sorumlu: r.owner?.email ?? '',
      Etiketler: r.tags.map((t) => t.tag.name).join(', '),
      'Hesabı var': r.userId ? 'Evet' : 'Hayır',
      'Son etkinlik': r.lastActivityAt?.toISOString() ?? '',
      Oluşturulma: r.createdAt.toISOString(),
    }));
  }

  /* ───────────── companies ───────────── */

  async companies(q: { page: number; pageSize: number; q?: string }) {
    const where = { deletedAt: null, ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}) };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { owner: { select: { email: true } }, _count: { select: { contacts: { where: { deletedAt: null } }, leads: { where: { deletedAt: null } } } } },
      }),
    ]);
    return { data: rows, meta: pageMeta(q, total) };
  }

  async company(id: string) {
    const c = await this.prisma.company.findFirst({
      where: { id, deletedAt: null },
      include: {
        owner: { select: { id: true, email: true } },
        contacts: { where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, email: true, jobTitle: true, lifecycle: true } },
        leads: { where: { deletedAt: null }, select: { id: true, title: true, valueMinor: true, stage: { select: { name: true, category: true } } } },
        notes: { orderBy: { createdAt: 'desc' }, include: { author: { select: { email: true } } } },
      },
    });
    if (!c) throw AppException.notFound('Kurum bulunamadı.');
    return {
      ...c,
      leads: c.leads.map((l) => ({ ...l, value: l.valueMinor === null ? null : Number(l.valueMinor) / 100, valueMinor: undefined })),
      notes: c.notes.map((n) => ({ ...n, author: n.author?.email ?? null })),
    };
  }

  async createCompany(input: CompanyUpsertInput) {
    const c = await this.prisma.company.create({ data: this.companyFields(input) });
    return this.company(c.id);
  }

  async updateCompany(id: string, input: CompanyUpsertInput) {
    await this.company(id);
    await this.prisma.company.update({ where: { id }, data: this.companyFields(input) });
    return this.company(id);
  }

  async removeCompany(id: string, actor: AuthUser) {
    const c = await this.company(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.contact.updateMany({ where: { companyId: id }, data: { companyId: null } });
      await this.audit.record({ actorUserId: actor.id, action: 'crm.company.delete', entityType: 'company', entityId: id, before: { name: c.name } }, tx);
    });
  }

  /* ───────────── tags ───────────── */

  tags() {
    return this.prisma.customerTag.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { contacts: true } } } });
  }

  async createTag(data: { name: string; color: string }) {
    try {
      return await this.prisma.customerTag.create({ data });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw AppException.conflict('Bu etiket zaten var.');
      throw err;
    }
  }

  async removeTag(id: string) {
    await this.prisma.customerTag.deleteMany({ where: { id } });
  }

  /* ───────────── internals ───────────── */

  private fields(input: ContactInput) {
    return {
      type: input.type ?? 'INDIVIDUAL',
      firstName: input.firstName,
      lastName: input.lastName ?? '',
      email: input.email ?? null,
      phone: input.phone ?? null,
      companyId: input.companyId ?? null,
      jobTitle: input.jobTitle ?? null,
      leadSource: input.leadSource ?? null,
      lifecycle: input.lifecycle ?? 'LEAD',
      ownerId: input.ownerId ?? null,
    };
  }

  private companyFields(input: CompanyUpsertInput) {
    return {
      name: input.name,
      taxNumber: input.taxNumber ?? null,
      taxOffice: input.taxOffice ?? null,
      sector: input.sector ?? null,
      size: input.size ?? null,
      website: input.website ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      address: input.address ?? null,
      ownerId: input.ownerId ?? null,
    };
  }

  private async assertRefs(input: { companyId?: string | null; ownerId?: string | null; tagIds?: string[] }) {
    if (input.companyId && !(await this.prisma.company.count({ where: { id: input.companyId, deletedAt: null } }))) {
      throw AppException.badRequest('VALIDATION_FAILED', 'Kurum bulunamadı.');
    }
    if (input.ownerId) {
      const staff = await this.prisma.user.count({ where: { id: input.ownerId, deletedAt: null, roles: { some: { role: { key: { not: 'STUDENT' } } } } } });
      if (!staff) throw AppException.badRequest('VALIDATION_FAILED', 'Sorumlu kişi bir ekip üyesi olmalı.');
    }
    if (input.tagIds?.length && (await this.prisma.customerTag.count({ where: { id: { in: input.tagIds } } })) !== new Set(input.tagIds).size) {
      throw AppException.badRequest('VALIDATION_FAILED', 'Geçersiz etiket.');
    }
  }
}
