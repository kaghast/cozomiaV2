import { type PricingRuleUpsertInput } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RevalidateService } from '../cms/revalidate.service.js';
import { AuditService } from '../system/index.js';

/**
 * Special-day discounts on normal prices (ADR-047), managed under Yönetim → Fiyatlandırma.
 * A rule applies to every programme or to the selected ones; early-bird tiers are never discounted.
 */
@Injectable()
export class PricingRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidate: RevalidateService,
  ) {}

  list() {
    return this.prisma.pricingRule.findMany({ orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }], take: 200 });
  }

  async create(input: PricingRuleUpsertInput, actorId: string) {
    await this.assertPrograms(input.programIds);
    const rule = await this.prisma.pricingRule.create({ data: input });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.pricing_rule.create', entityType: 'pricing_rule', entityId: rule.id, after: input });
    await this.revalidate.trigger('catalog');
    return rule;
  }

  async update(id: string, input: PricingRuleUpsertInput, actorId: string) {
    const before = await this.prisma.pricingRule.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Kural bulunamadı.');
    await this.assertPrograms(input.programIds);
    const rule = await this.prisma.pricingRule.update({ where: { id }, data: input });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.pricing_rule.update', entityType: 'pricing_rule', entityId: id, before, after: input });
    await this.revalidate.trigger('catalog');
    return rule;
  }

  /** Orders keep their own unit price, so a rule can be deleted safely. */
  async remove(id: string, actorId: string) {
    const before = await this.prisma.pricingRule.findUnique({ where: { id } });
    if (!before) throw AppException.notFound('Kural bulunamadı.');
    await this.prisma.pricingRule.delete({ where: { id } });
    await this.audit.record({ actorUserId: actorId, action: 'catalog.pricing_rule.delete', entityType: 'pricing_rule', entityId: id, before });
    await this.revalidate.trigger('catalog');
  }

  private async assertPrograms(ids: string[]) {
    const unique = [...new Set(ids)];
    if (unique.length && (await this.prisma.program.count({ where: { id: { in: unique }, deletedAt: null } })) !== unique.length)
      throw AppException.badRequest('VALIDATION_FAILED', 'Seçilen programlardan biri bulunamadı.');
  }
}
