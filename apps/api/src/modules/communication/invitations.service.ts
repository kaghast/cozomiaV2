import { type InvitationRuleInput, invitationRuleSchema, pathMatches } from '@cozomia/validation';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { PresenceService } from '../analytics/presence.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService } from '../system/index.js';
import { ChatService } from './chat.service.js';
import { RealtimeService, rooms } from './realtime.service.js';

/** An unanswered invitation counts as expired after this. */
const EXPIRE_MS = 10 * 60_000;
/** Agents can't re-invite the same visitor sooner than this. */
const MANUAL_GAP_MS = 2 * 60_000;
/** A visitor first seen longer ago than this is "returning". */
const RETURNING_AFTER_MS = 30 * 60_000;

/**
 * Proactive chat invitations (ADR-035). Only for visitors who accepted analytics (the widget
 * sends the pseudonymous visitor id only then). Rules decide where and when; the server enforces
 * the frequency limits, so a visitor is never nagged: per-rule daily cap, a global cooldown after
 * any invitation, nothing while a conversation is open, and nothing when nobody is online.
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly presence: PresenceService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
  ) {}

  /** What the widget needs to time invitations (no limits or stats). */
  async publicRules() {
    const rules = await this.prisma.chatInvitationRule.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    return rules.map((r) => ({ id: r.id, delaySeconds: r.delaySeconds, pagePatterns: r.pagePatterns, minPageViews: r.minPageViews }));
  }

  /** The widget's timer fired on a matching page: invite now if every limit allows it. */
  async claim(input: { visitorId: string; ruleId: string; path: string; pageViews: number }) {
    const rule = await this.prisma.chatInvitationRule.findFirst({ where: { id: input.ruleId, isActive: true } });
    if (!rule || !pathMatches(rule.pagePatterns, input.path) || input.pageViews < rule.minPageViews) return null;
    if (!(await this.chat.agentsOnline())) return null;
    await this.expireStale(input.visitorId);

    const now = Date.now();
    const [last, todayFromRule, openConversation, visitor] = await Promise.all([
      this.prisma.chatInvitation.findFirst({ where: { visitorId: input.visitorId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.chatInvitation.count({ where: { visitorId: input.visitorId, ruleId: rule.id, createdAt: { gt: new Date(now - 86_400_000) } } }),
      this.prisma.conversation.count({ where: { visitorId: input.visitorId, status: { not: 'CLOSED' }, deletedAt: null } }),
      this.prisma.visitor.findUnique({ where: { id: input.visitorId }, select: { firstSeenAt: true } }),
    ]);
    if (openConversation || todayFromRule >= rule.maxPerDay) return null;
    if (last && (last.status === 'SENT' || now - last.createdAt.getTime() < rule.cooldownHours * 3_600_000)) return null;
    if (rule.returningOnly && !(visitor && now - visitor.firstSeenAt.getTime() > RETURNING_AFTER_MS)) return null;

    const inv = await this.prisma.chatInvitation.create({ data: { ruleId: rule.id, visitorId: input.visitorId, message: rule.message, path: input.path } });
    return { id: inv.id, message: inv.message, agent: null };
  }

  async respond(id: string, visitorId: string, action: 'ACCEPTED' | 'DISMISSED') {
    const r = await this.prisma.chatInvitation.updateMany({ where: { id, visitorId, status: 'SENT' }, data: { status: action, respondedAt: new Date() } });
    if (!r.count) throw AppException.notFound('Davet bulunamadı.');
  }

  /** An agent invites a visitor from the live visitors list; delivered instantly over `/visitor`. */
  async invite(input: { visitorId: string; message: string }, actor: AuthUser) {
    const online = await this.presence.list();
    if (!online.some((v) => v.visitorId === input.visitorId)) throw AppException.notFound('Ziyaretçi artık sitede değil.');
    if (await this.prisma.conversation.count({ where: { visitorId: input.visitorId, status: { not: 'CLOSED' }, deletedAt: null } }))
      throw AppException.conflict('Bu ziyaretçiyle zaten açık bir görüşme var.');
    const recent = await this.prisma.chatInvitation.count({ where: { visitorId: input.visitorId, createdAt: { gt: new Date(Date.now() - MANUAL_GAP_MS) } } });
    if (recent) throw AppException.conflict('Bu ziyaretçiye az önce davet gönderildi.');

    const agent = await this.prisma.userProfile.findUnique({ where: { userId: actor.id }, select: { firstName: true } });
    const inv = await this.prisma.chatInvitation.create({ data: { visitorId: input.visitorId, sentById: actor.id, message: input.message } });
    const payload = { id: inv.id, message: inv.message, agent: agent?.firstName ?? null };
    this.realtime.emit('/visitor', rooms.visitor(input.visitorId.toLowerCase()), 'invitation', payload);
    return { ...payload, status: inv.status, createdAt: inv.createdAt };
  }

  /** Invitations sent to visitors on the site now (the live list shows "invited"/"accepted"). */
  async recentForVisitors(visitorIds: string[]) {
    if (!visitorIds.length) return [];
    return this.prisma.chatInvitation.findMany({
      where: { visitorId: { in: visitorIds }, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, visitorId: true, status: true, createdAt: true, sentById: true },
    });
  }

  /* ───────────── rules (admin) ───────────── */

  async rules() {
    await this.expireStale();
    const [rules, stats] = await Promise.all([
      this.prisma.chatInvitationRule.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.chatInvitation.groupBy({ by: ['ruleId', 'status'], where: { createdAt: { gt: new Date(Date.now() - 30 * 86_400_000) } }, _count: { _all: true } }),
    ]);
    const count = (ruleId: string | null, status?: string) => stats.filter((s) => s.ruleId === ruleId && (!status || s.status === status)).reduce((n, s) => n + s._count._all, 0);
    const statsOf = (ruleId: string | null) => ({ sent: count(ruleId), accepted: count(ruleId, 'ACCEPTED'), dismissed: count(ruleId, 'DISMISSED') });
    return { rules: rules.map((r) => ({ ...r, stats: statsOf(r.id) })), manual: statsOf(null) };
  }

  async saveRule(id: string | null, input: InvitationRuleInput, actorId: string) {
    const data = invitationRuleSchema.parse(input);
    const row = id
      ? await this.prisma.chatInvitationRule.update({ where: { id }, data }).catch(() => {
          throw AppException.notFound('Kural bulunamadı.');
        })
      : await this.prisma.chatInvitationRule.create({ data });
    await this.audit.record({ actorUserId: actorId, action: id ? 'chat.invitation_rule.update' : 'chat.invitation_rule.create', entityType: 'chat_invitation_rule', entityId: row.id, after: data });
    return row;
  }

  async deleteRule(id: string, actorId: string) {
    await this.prisma.chatInvitationRule.delete({ where: { id } }).catch(() => {
      throw AppException.notFound('Kural bulunamadı.');
    });
    await this.audit.record({ actorUserId: actorId, action: 'chat.invitation_rule.delete', entityType: 'chat_invitation_rule', entityId: id });
  }

  private async expireStale(visitorId?: string) {
    await this.prisma.chatInvitation.updateMany({ where: { status: 'SENT', createdAt: { lt: new Date(Date.now() - EXPIRE_MS) }, ...(visitorId ? { visitorId } : {}) }, data: { status: 'EXPIRED' } });
  }
}
