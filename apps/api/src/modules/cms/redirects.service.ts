import { type RedirectUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { AuditService } from '../system/index.js';
import { RevalidateService } from './revalidate.service.js';

@Injectable()
export class RedirectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidate: RevalidateService,
  ) {}

  list() {
    return this.prisma.redirect.findMany({ orderBy: [{ isAutomatic: 'asc' }, { createdAt: 'desc' }] });
  }

  /** Compact map for the web proxy. */
  async publicMap() {
    const rows = await this.prisma.redirect.findMany({ select: { fromPath: true, toPath: true, statusCode: true } });
    return rows;
  }

  async create(input: RedirectUpsertInput & { statusCode: 301 | 302 }, actorId: string) {
    await this.assertNoLoop(input.fromPath, input.toPath);
    try {
      const row = await this.prisma.redirect.create({ data: { fromPath: input.fromPath, toPath: input.toPath, statusCode: input.statusCode } });
      await this.audit.record({ actorUserId: actorId, action: 'seo.redirect.create', entityType: 'redirect', entityId: row.id, after: input });
      await this.revalidate.trigger('redirects changed');
      return row;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw AppException.conflict('Bu kaynak yol için zaten bir yönlendirme var.');
      throw err;
    }
  }

  async update(id: string, input: RedirectUpsertInput & { statusCode: 301 | 302 }, actorId: string) {
    const before = await this.prisma.redirect.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Yönlendirme bulunamadı.');
    await this.assertNoLoop(input.fromPath, input.toPath, id);
    const row = await this.prisma.redirect.update({ where: { id }, data: { fromPath: input.fromPath, toPath: input.toPath, statusCode: input.statusCode, isAutomatic: false } });
    await this.audit.record({ actorUserId: actorId, action: 'seo.redirect.update', entityType: 'redirect', entityId: id, before, after: input });
    await this.revalidate.trigger('redirects changed');
    return row;
  }

  async remove(id: string, actorId: string) {
    const before = await this.prisma.redirect.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Yönlendirme bulunamadı.');
    await this.prisma.redirect.delete({ where: { id } });
    await this.audit.record({ actorUserId: actorId, action: 'seo.redirect.delete', entityType: 'redirect', entityId: id, before });
    await this.revalidate.trigger('redirects changed');
  }

  /** Old published URL → new URL. Existing chains pointing to the old URL are re-pointed. */
  async createAutomatic(tx: Tx, from: string, to: string) {
    await tx.redirect.updateMany({ where: { toPath: from }, data: { toPath: to } });
    await tx.redirect.upsert({
      where: { fromPath: from },
      create: { fromPath: from, toPath: to, statusCode: 301, isAutomatic: true },
      update: { toPath: to, statusCode: 301 },
    });
    await tx.redirect.deleteMany({ where: { fromPath: to } });
  }

  /** A path that now has live content must not be redirected away. */
  async dropSource(tx: Tx, path: string) {
    await tx.redirect.deleteMany({ where: { fromPath: path } });
  }

  private async assertNoLoop(from: string, to: string, ignoreId?: string) {
    // Follow the chain from `to`; refuse if it comes back to `from`.
    let current = to;
    for (let i = 0; i < 10; i++) {
      const next = await this.prisma.redirect.findFirst({ where: { fromPath: current, ...(ignoreId ? { id: { not: ignoreId } } : {}) } });
      if (!next) return;
      if (next.toPath === from) throw AppException.conflict('Bu yönlendirme bir döngü oluşturur.');
      current = next.toPath;
    }
    throw AppException.conflict('Yönlendirme zinciri çok uzun.');
  }

  /** Adds hit counts reported by the web proxy (unknown paths are ignored). */
  async recordHits(hits: { fromPath: string; count: number }[]) {
    const now = new Date();
    for (const h of hits) await this.prisma.redirect.updateMany({ where: { fromPath: h.fromPath }, data: { hitCount: { increment: h.count }, lastHitAt: now } });
  }
}
