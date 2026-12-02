import { STAFF_ROLES } from '@cozomia/shared';
import {
  WHATSAPP_WINDOW_MS,
  type AgentMessageInput,
  type CannedResponseInput,
  type ChatSettings,
  chatSettingsSchema,
  type ChatStartInput,
  type ConversationListQuery,
  type ConversationUpdateInput,
} from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@cozomia/database';
import { AppException } from '../../common/http/app-exception.js';
import { JobsService } from '../../common/jobs/jobs.service.js';
import { MailJobs } from '../../common/mail/mail.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { randomToken, sha256 } from '../../common/security/crypto.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { ActivityService } from '../crm/activity.service.js';
import { ContactsService } from '../crm/contacts.service.js';
import { WelcomeService } from '../crm/welcome.service.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService, pageMeta } from '../system/index.js';
import { chatReplyMail } from './communication.mails.js';
import { NotificationsService } from './notifications.service.js';
import { INBOX_CHANNELS, INBOX_PERMISSION, type InboxChannel, RealtimeService, rooms } from './realtime.service.js';
import { WHATSAPP_SEND_JOB } from './whatsapp.provider.js';

const SETTINGS_KEY = 'chat';
/** Offline reply e-mails are batched: at most one per conversation in this window. */
const REPLY_MAIL_GAP_MS = 15 * 60_000;

/** Who the widget is talking as: a signed-in user, or the holder of a conversation token. */
export interface ChatIdentity {
  user?: AuthUser | null;
  token?: string | null;
}

const convInclude = {
  assignee: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
  contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, lifecycle: true } },
} satisfies Prisma.ConversationInclude;
type ConvRow = Prisma.ConversationGetPayload<{ include: typeof convInclude }>;
export type MessageRow = Prisma.MessageGetPayload<{ include: { sender: { select: { id: true; profile: { select: { firstName: true } } } } } }>;

const personName = (u: { email: string; profile: { firstName: string; lastName: string } | null } | null) =>
  u ? `${u.profile?.firstName ?? ''} ${u.profile?.lastName ?? ''}`.trim() || u.email : null;

/**
 * Live chat (ADR-034). Conversations belong to a signed-in user or to an anonymous visitor who
 * holds a random token (only its hash is stored). Customer messages set the status to OPEN
 * (needs an agent), agent replies to PENDING (waiting on the customer). Internal notes never
 * leave the staff side. Every change is pushed to `/inbox` (agents) and `/chat` (the customer).
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contacts: ContactsService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
    private readonly mail: MailJobs,
    private readonly jobs: JobsService,
    private readonly welcome: WelcomeService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Channels an agent may see (chat.handle → web chat, whatsapp.handle → WhatsApp). */
  channelsOf(actor: AuthUser): InboxChannel[] {
    return INBOX_CHANNELS.filter((c) => actor.isSuperAdmin || actor.permissions.has(INBOX_PERMISSION[c]));
  }

  /** Loads a conversation the agent may handle; others look like they don't exist. */
  private async accessible(id: string, actor: AuthUser) {
    const c = await this.prisma.conversation.findFirst({ where: { id, deletedAt: null, channel: { in: this.channelsOf(actor) } } });
    if (!c) throw AppException.notFound('Görüşme bulunamadı.');
    return c;
  }

  /* ───────────── settings ───────────── */

  async settings(): Promise<ChatSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
    return chatSettingsSchema.parse(row?.value ?? {});
  }

  async saveSettings(input: ChatSettings, actorId: string) {
    const value = chatSettingsSchema.parse(input);
    await this.prisma.setting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value, updatedBy: actorId }, update: { value, updatedBy: actorId } });
    await this.audit.record({ actorUserId: actorId, action: 'chat.settings.update', entityType: 'setting', entityId: SETTINGS_KEY, after: value });
    return value;
  }

  async status() {
    const settings = await this.settings();
    const online = settings.enabled ? await this.agentsOnline() : false;
    return { ...settings, online };
  }

  /* ───────────── customer side ───────────── */

  /** The customer's current conversation (latest one for a user, the token's one otherwise). */
  async findForCustomer(id: ChatIdentity) {
    if (id.token) {
      const c = await this.prisma.conversation.findUnique({ where: { tokenHash: sha256(id.token) } });
      if (c && !c.deletedAt) return c;
    }
    if (id.user) return this.prisma.conversation.findFirst({ where: { userId: id.user.id, channel: 'WEB_CHAT', deletedAt: null }, orderBy: { lastMessageAt: 'desc' } });
    return null;
  }

  /** Someone is looking at the web chat inbox right now. */
  async agentsOnline() {
    return (await this.realtime.count('/inbox', rooms.agents('WEB_CHAT'))) > 0;
  }

  async start(input: ChatStartInput & { name: string; message: string }, id: ChatIdentity) {
    const settings = await this.settings();
    if (!settings.enabled) throw AppException.badRequest('VALIDATION_FAILED', 'Canlı destek şu anda kapalı.');
    // One live thread per customer: writing again continues it.
    const existing = await this.findForCustomer(id);
    if (existing && existing.status !== 'CLOSED') {
      await this.customerSend(existing.id, input.message);
      return { conversation: await this.customerView(existing.id), token: null };
    }

    const user = id.user ? await this.prisma.user.findUnique({ where: { id: id.user.id }, include: { profile: true, crmContact: true } }) : null;
    const email = user?.email ?? input.email ?? null;
    const online = await this.agentsOnline();
    if (!email && (settings.requireEmail || !online)) throw AppException.badRequest('VALIDATION_FAILED', 'Size dönebilmemiz için e-posta adresinizi yazın.');

    let contactId = user?.crmContact?.id ?? null;
    let contactCreated = false;
    if (!contactId && email) {
      const [firstName, ...rest] = input.name.trim().split(/\s+/);
      const r = await this.contacts.findOrCreateByEmail({ email, firstName: firstName ?? input.name, lastName: rest.join(' '), userId: user?.id ?? null, leadSource: 'Canlı destek' });
      contactId = r.id;
      contactCreated = r.created;
    }

    const invitation =
      input.invitationId && input.visitorId
        ? await this.prisma.chatInvitation.findFirst({ where: { id: input.invitationId, visitorId: input.visitorId, status: { in: ['SENT', 'ACCEPTED'] }, conversationId: null } })
        : null;

    const token = user ? null : randomToken(32);
    const now = new Date();
    const conv = await this.prisma.$transaction(async (tx) => {
      const c = await tx.conversation.create({
        data: {
          channel: 'WEB_CHAT',
          status: 'OPEN',
          userId: user?.id ?? null,
          contactId,
          visitorId: input.visitorId ?? null,
          tokenHash: token ? sha256(token) : null,
          customerName: input.name.slice(0, 120),
          customerEmail: email,
          startPath: input.path ?? null,
          lastMessageAt: now,
          lastInboundAt: now,
        },
      });
      if (invitation) {
        // The invitation the visitor answered opens the thread (shown to both sides); a personal
        // invitation assigns the thread to the agent who sent it.
        await tx.message.create({ data: { conversationId: c.id, direction: 'SYSTEM', senderUserId: invitation.sentById, body: invitation.message, meta: { public: true, invitation: invitation.id }, createdAt: new Date(now.getTime() - 1) } });
        await tx.chatInvitation.update({ where: { id: invitation.id }, data: { status: 'ACCEPTED', respondedAt: invitation.respondedAt ?? now, conversationId: c.id } });
        if (invitation.sentById) await tx.conversation.update({ where: { id: c.id }, data: { assigneeId: invitation.sentById } });
      }
      await tx.message.create({ data: { conversationId: c.id, direction: 'IN', body: input.message } });
      if (contactId) {
        if (contactCreated) await this.activity.record({ contactId, type: 'CONTACT_CREATED', channel: 'CHAT', subjectType: 'conversation', subjectId: c.id }, tx);
        await this.activity.record({ contactId, visitorId: input.visitorId ?? null, type: 'CHAT_STARTED', channel: 'CHAT', subjectType: 'conversation', subjectId: c.id, pageUrl: input.path, metadata: { preview: input.message.slice(0, 140) } }, tx);
      }
      return c;
    });

    await this.announceNew(conv.id, 'WEB_CHAT', input.name, input.message);
    if (contactId) await this.welcome.send(contactId, { kind: 'chat' });
    return { conversation: await this.customerView(conv.id), token };
  }

  /**
   * The visitor accepted an invitation (ADR-056): the conversation starts at once, opened by the
   * invitation text and assigned to the agent who sent it, without the pre-chat form. Name and
   * e-mail can be given later in the thread (`setCustomerContact`).
   */
  async startFromInvitation(input: { invitationId: string; visitorId: string; path?: string }, id: ChatIdentity) {
    const settings = await this.settings();
    if (!settings.enabled) throw AppException.badRequest('VALIDATION_FAILED', 'Canlı destek şu anda kapalı.');
    const invitation = await this.prisma.chatInvitation.findFirst({ where: { id: input.invitationId, visitorId: input.visitorId, status: { in: ['SENT', 'ACCEPTED'] }, conversationId: null } });
    if (!invitation) throw AppException.notFound('Davet bulunamadı ya da süresi doldu.');
    const now = new Date();
    const existing = await this.findForCustomer(id);
    if (existing && existing.status !== 'CLOSED') {
      await this.prisma.chatInvitation.update({ where: { id: invitation.id }, data: { status: 'ACCEPTED', respondedAt: invitation.respondedAt ?? now, conversationId: existing.id } });
      return { conversation: await this.customerView(existing.id), token: null };
    }

    const user = id.user ? await this.prisma.user.findUnique({ where: { id: id.user.id }, include: { profile: true, crmContact: true } }) : null;
    const name = user ? `${user.profile?.firstName ?? ''} ${user.profile?.lastName ?? ''}`.trim() || null : null;
    const contactId = user?.crmContact?.id ?? null;
    const token = user ? null : randomToken(32);
    const conv = await this.prisma.$transaction(async (tx) => {
      const c = await tx.conversation.create({
        data: {
          channel: 'WEB_CHAT',
          status: 'OPEN',
          userId: user?.id ?? null,
          contactId,
          visitorId: input.visitorId,
          tokenHash: token ? sha256(token) : null,
          customerName: name,
          customerEmail: user?.email ?? null,
          startPath: input.path ?? invitation.path ?? null,
          assigneeId: invitation.sentById,
          lastMessageAt: now,
        },
      });
      await tx.message.create({ data: { conversationId: c.id, direction: 'SYSTEM', senderUserId: invitation.sentById, body: invitation.message, meta: { public: true, invitation: invitation.id }, createdAt: now } });
      await tx.chatInvitation.update({ where: { id: invitation.id }, data: { status: 'ACCEPTED', respondedAt: invitation.respondedAt ?? now, conversationId: c.id } });
      if (contactId) await this.activity.record({ contactId, visitorId: input.visitorId, type: 'CHAT_STARTED', channel: 'CHAT', subjectType: 'conversation', subjectId: c.id, pageUrl: input.path, metadata: { invitation: invitation.id } }, tx);
      return c;
    });
    await this.announceNew(conv.id, 'WEB_CHAT', name ?? 'Ziyaretçi', 'Sohbet davetinizi kabul etti.');
    return { conversation: await this.customerView(conv.id), token };
  }

  /**
   * The customer leaves (or corrects) their name and e-mail inside the thread (ADR-056): the
   * conversation is linked to a CRM contact (created when new) and the contact gets the welcome.
   */
  async setCustomerContact(conversationId: string, input: { name?: string; email: string }) {
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    const name = input.name?.trim() || c.customerName || null;
    const [firstName, ...rest] = (name ?? input.email.split('@')[0]!).split(/\s+/);
    const r = c.contactId ? { id: c.contactId, created: false } : await this.contacts.findOrCreateByEmail({ email: input.email, firstName: firstName!, lastName: rest.join(' '), userId: c.userId, leadSource: 'Canlı destek' });
    await this.prisma.$transaction(async (tx) => {
      await tx.conversation.update({ where: { id: c.id }, data: { customerEmail: c.customerEmail ?? input.email, customerName: name, contactId: r.id } });
      if (!c.contactId) {
        if (r.created) await this.activity.record({ contactId: r.id, type: 'CONTACT_CREATED', channel: 'CHAT', subjectType: 'conversation', subjectId: c.id }, tx);
        await this.activity.record({ contactId: r.id, visitorId: c.visitorId, type: 'CHAT_STARTED', channel: 'CHAT', subjectType: 'conversation', subjectId: c.id, occurredAt: c.createdAt }, tx);
      }
    });
    await this.pushToAgents(c.id, 'conversation:update');
    await this.welcome.send(r.id, { kind: 'chat' });
    return this.customerView(c.id);
  }

  /** New thread: live upsert to the channel's agents + a CHAT_NEW notification for each. */
  async announceNew(conversationId: string, channel: InboxChannel, name: string, preview: string) {
    await this.pushToAgents(conversationId, 'conversation:new');
    const prefix = channel === 'WHATSAPP' ? 'Yeni WhatsApp görüşmesi' : 'Yeni görüşme';
    for (const agentId of await this.agentIds(channel))
      await this.notifications.notify({ userId: agentId, event: 'CHAT_NEW', title: `${prefix}: ${name}`, body: preview.slice(0, 200), link: `/yonetim/gelen-kutusu?c=${conversationId}` });
  }

  async customerSend(conversationId: string, body: string) {
    const now = new Date();
    const msg = await this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({ data: { conversationId, direction: 'IN', body } });
      // Writing again reopens a closed thread.
      await tx.conversation.update({ where: { id: conversationId }, data: { status: 'OPEN', closedAt: null, lastMessageAt: now, lastInboundAt: now, customerReadAt: now } });
      return tx.message.findUniqueOrThrow({ where: { id: m.id }, include: { sender: { select: { id: true, profile: { select: { firstName: true } } } } } });
    });
    this.realtime.emit('/chat', rooms.conversation(conversationId), 'message:new', customerMessage(msg));
    await this.pushToAgents(conversationId, 'message:new', msg);
    return customerMessage(msg);
  }

  async customerView(conversationId: string) {
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { assignee: { select: { profile: { select: { firstName: true } } } } } });
    const messages = await this.prisma.message.findMany({
      where: { conversationId, OR: [{ direction: { in: ['IN', 'OUT'] } }, { direction: 'SYSTEM', meta: { path: ['public'], equals: true } }] },
      orderBy: { createdAt: 'asc' },
      take: 500,
      include: { sender: { select: { id: true, profile: { select: { firstName: true } } } } },
    });
    return { id: c.id, status: c.status, name: c.customerName, hasEmail: Boolean(c.customerEmail), agent: c.assignee?.profile?.firstName ?? null, messages: messages.map(customerMessage) };
  }

  async customerRead(conversationId: string) {
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { customerReadAt: new Date() } });
    await this.pushToAgents(conversationId, 'conversation:update');
  }

  /* ───────────── agent side ───────────── */

  async list(q: ConversationListQuery, actor: AuthUser) {
    const allowed = this.channelsOf(actor);
    const where: Prisma.ConversationWhereInput = {
      deletedAt: null,
      channel: { in: q.channel ? allowed.filter((c) => c === q.channel) : allowed },
      ...(q.status ? { status: q.status } : {}),
      ...(q.assigned === 'me' ? { assigneeId: actor.id } : q.assigned === 'none' ? { assigneeId: null } : {}),
      ...(q.tag ? { tags: { has: q.tag.toLocaleLowerCase('tr') } } : {}),
      ...(q.q
        ? {
            OR: [
              { customerName: { contains: q.q, mode: 'insensitive' } },
              { customerEmail: { contains: q.q, mode: 'insensitive' } },
              { customerPhone: { contains: q.q.replace(/\s/g, '') } },
              { messages: { some: { body: { contains: q.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.conversation.count({ where }),
      this.prisma.conversation.findMany({ where, include: convInclude, orderBy: { lastMessageAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    const summaries = await this.summaries(rows);
    return { data: summaries, meta: pageMeta(q, total) };
  }

  /** Counts for the inbox tabs and the admin menu badge. */
  async counts(actor: AuthUser) {
    const base = { deletedAt: null, channel: { in: this.channelsOf(actor) } } satisfies Prisma.ConversationWhereInput;
    const [open, mine, unassigned, pending] = await Promise.all([
      this.prisma.conversation.count({ where: { ...base, status: 'OPEN' } }),
      this.prisma.conversation.count({ where: { ...base, status: { not: 'CLOSED' }, assigneeId: actor.id } }),
      this.prisma.conversation.count({ where: { ...base, status: 'OPEN', assigneeId: null } }),
      this.prisma.conversation.count({ where: { ...base, status: 'PENDING' } }),
    ]);
    return { open, mine, unassigned, pending, channels: this.channelsOf(actor) };
  }

  async get(id: string, actor: AuthUser) {
    await this.accessible(id, actor);
    const c = await this.prisma.conversation.findFirstOrThrow({ where: { id }, include: convInclude });
    const messages = await this.prisma.message.findMany({
      where: { conversationId: id },
      orderBy: { createdAt: 'asc' },
      take: 1000,
      include: { sender: { select: { id: true, profile: { select: { firstName: true } } } } },
    });
    const [summary] = await this.summaries([c]);
    const windowEndsAt = c.channel === 'WHATSAPP' && c.lastInboundAt ? new Date(c.lastInboundAt.getTime() + WHATSAPP_WINDOW_MS) : null;
    return { ...summary!, startPath: c.startPath, customerReadAt: c.customerReadAt, windowEndsAt, messages: messages.map(agentMessage) };
  }

  async reply(id: string, input: AgentMessageInput & { body: string }, actor: AuthUser) {
    const c = await this.accessible(id, actor);
    const internal = input.internal ?? false;
    if (c.channel === 'WHATSAPP' && !internal && (!c.lastInboundAt || Date.now() - c.lastInboundAt.getTime() > WHATSAPP_WINDOW_MS))
      throw AppException.conflict('Müşterinin son mesajının üzerinden 24 saat geçti. WhatsApp kuralları gereği yalnızca onaylı bir şablonla yazabilirsiniz.', 'WHATSAPP_WINDOW_CLOSED');
    return this.sendOut(c, { body: input.body, internal, actor });
  }

  /**
   * Writes an agent message. WhatsApp messages start QUEUED and are delivered by the send job;
   * web chat messages are live at once (the customer's widget receives them over `/chat`).
   */
  async sendOut(c: { id: string; status: ConversationRow['status']; assigneeId: string | null; channel: InboxChannel }, o: { body: string; internal: boolean; actor: AuthUser; meta?: Prisma.InputJsonValue }) {
    const { id } = c;
    const { internal, actor } = o;
    const now = new Date();
    const whatsapp = c.channel === 'WHATSAPP' && !internal;
    const msg = await this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({ data: { conversationId: id, direction: internal ? 'NOTE' : 'OUT', senderUserId: actor.id, body: o.body, status: whatsapp ? 'QUEUED' : 'SENT', meta: o.meta } });
      if (!internal) {
        // Replying claims an unassigned thread and hands the turn to the customer.
        await tx.conversation.update({ where: { id }, data: { lastMessageAt: now, agentReadAt: now, status: c.status === 'CLOSED' ? 'CLOSED' : 'PENDING', ...(c.assigneeId ? {} : { assigneeId: actor.id }) } });
      }
      return tx.message.findUniqueOrThrow({ where: { id: m.id }, include: { sender: { select: { id: true, profile: { select: { firstName: true } } } } } });
    });
    if (whatsapp) await this.jobs.enqueue(WHATSAPP_SEND_JOB, { messageId: msg.id }, { jobId: `wa-send-${msg.id}` });
    await this.pushToAgents(id, 'message:new', msg);
    if (!internal && c.channel === 'WEB_CHAT') {
      this.realtime.emit('/chat', rooms.conversation(id), 'message:new', customerMessage(msg));
      await this.notifyCustomerOfReply(id, msg);
    }
    return agentMessage(msg);
  }

  async update(id: string, input: ConversationUpdateInput, actor: AuthUser) {
    const c = await this.accessible(id, actor);
    const data: Prisma.ConversationUpdateInput = {};
    const lines: { body: string; public: boolean }[] = [];
    const actorName = personName(await this.prisma.user.findUnique({ where: { id: actor.id }, select: { email: true, profile: true } })) ?? actor.email;

    if (input.assigneeId !== undefined && input.assigneeId !== c.assigneeId) {
      if (input.assigneeId) {
        const agent = await this.prisma.user.findFirst({ where: { id: input.assigneeId, ...agentWhere(c.channel) }, select: { id: true, email: true, profile: true } });
        if (!agent) throw AppException.badRequest('VALIDATION_FAILED', 'Bu kişi canlı destek görüşmelerine bakamıyor.');
        data.assignee = { connect: { id: agent.id } };
        lines.push({ body: agent.id === actor.id ? `${actorName} görüşmeyi üstlendi.` : `${actorName} görüşmeyi ${personName(agent)} kişisine aktardı.`, public: false });
      } else {
        data.assignee = { disconnect: true };
        lines.push({ body: `${actorName} atamayı kaldırdı.`, public: false });
      }
    }
    if (input.status && input.status !== c.status) {
      data.status = input.status;
      data.closedAt = input.status === 'CLOSED' ? new Date() : null;
      if (input.status === 'CLOSED') lines.push({ body: 'Görüşme kapatıldı. Yeni bir mesaj yazarak tekrar başlatabilirsiniz.', public: c.channel === 'WEB_CHAT' });
      else if (c.status === 'CLOSED') lines.push({ body: `${actorName} görüşmeyi yeniden açtı.`, public: false });
    }
    if (input.tags) data.tags = [...new Set(input.tags)];

    await this.prisma.$transaction(async (tx) => {
      await tx.conversation.update({ where: { id }, data });
      for (const l of lines) await tx.message.create({ data: { conversationId: id, direction: 'SYSTEM', senderUserId: actor.id, body: l.body, meta: l.public ? { public: true } : undefined } });
    });
    await this.audit.record({ actorUserId: actor.id, action: 'chat.conversation.update', entityType: 'conversation', entityId: id, before: { status: c.status, assigneeId: c.assigneeId, tags: c.tags }, after: input });

    if (input.assigneeId && input.assigneeId !== actor.id && input.assigneeId !== c.assigneeId) {
      const assignee = await this.prisma.user.findUnique({ where: { id: input.assigneeId }, select: { email: true } });
      await this.notifications.notify({ userId: input.assigneeId, event: 'CHAT_ASSIGNED', title: `${actorName} size bir görüşme aktardı`, body: c.customerName ?? undefined, link: `/yonetim/gelen-kutusu?c=${id}`, mail: assignee ? assignedMail(assignee.email, actorName, c.customerName ?? 'Ziyaretçi', `${this.config.WEB_ORIGIN}/yonetim/gelen-kutusu?c=${id}`) : null });
    }
    if (input.status) this.realtime.emit('/chat', rooms.conversation(id), 'conversation:update', { status: input.status });
    await this.pushToAgents(id, 'conversation:update');
    return this.get(id, actor);
  }

  async markRead(id: string, actor: AuthUser) {
    await this.accessible(id, actor);
    await this.prisma.conversation.update({ where: { id }, data: { agentReadAt: new Date() } });
    await this.pushToAgents(id, 'conversation:update');
  }

  async linkContact(id: string, input: { contactId: string } | { create: true }, actor: AuthUser) {
    const c = await this.accessible(id, actor);
    let contactId: string;
    if ('contactId' in input) {
      if (!(await this.prisma.contact.count({ where: { id: input.contactId, deletedAt: null } }))) throw AppException.notFound('Kişi bulunamadı.');
      contactId = input.contactId;
    } else {
      if (!c.customerEmail) throw AppException.badRequest('VALIDATION_FAILED', 'Kişi kaydı için e-posta adresi gerekli.');
      const [firstName, ...rest] = (c.customerName ?? c.customerEmail).split(/\s+/);
      contactId = (await this.contacts.findOrCreateByEmail({ email: c.customerEmail, firstName: firstName!, lastName: rest.join(' '), leadSource: 'Canlı destek' })).id;
      await this.welcome.send(contactId, { kind: 'chat' });
    }
    await this.prisma.conversation.update({ where: { id }, data: { contactId } });
    const wa = c.channel === 'WHATSAPP';
    await this.activity.record({ contactId, type: wa ? 'WHATSAPP_STARTED' : 'CHAT_STARTED', channel: wa ? 'WHATSAPP' : 'CHAT', subjectType: 'conversation', subjectId: id, actorUserId: actor.id, occurredAt: c.createdAt });
    await this.pushToAgents(id, 'conversation:update');
    return this.get(id, actor);
  }

  /** Staff who may handle a channel's chats (assignment / transfer targets). */
  async agents(channel: InboxChannel = 'WEB_CHAT') {
    const rows = await this.prisma.user.findMany({ where: agentWhere(channel), select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } }, orderBy: { email: 'asc' } });
    const online = new Set<string>();
    for (const r of rows) if ((await this.realtime.count('/inbox', rooms.user(r.id))) > 0) online.add(r.id);
    return rows.map((r) => ({ id: r.id, name: personName(r), email: r.email, online: online.has(r.id) }));
  }

  /* ───────────── canned responses ───────────── */

  canned() {
    return this.prisma.cannedResponse.findMany({ orderBy: { shortcut: 'asc' } });
  }

  async saveCanned(id: string | null, input: CannedResponseInput, actorId: string) {
    try {
      const row = id ? await this.prisma.cannedResponse.update({ where: { id }, data: input }) : await this.prisma.cannedResponse.create({ data: input });
      await this.audit.record({ actorUserId: actorId, action: id ? 'chat.canned.update' : 'chat.canned.create', entityType: 'canned_response', entityId: row.id, after: input });
      return row;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw AppException.conflict('Bu kısayol zaten kullanılıyor.');
      if ((err as { code?: string }).code === 'P2025') throw AppException.notFound('Hazır yanıt bulunamadı.');
      throw err;
    }
  }

  async deleteCanned(id: string, actorId: string) {
    await this.prisma.cannedResponse.delete({ where: { id } }).catch(() => {
      throw AppException.notFound('Hazır yanıt bulunamadı.');
    });
    await this.audit.record({ actorUserId: actorId, action: 'chat.canned.delete', entityType: 'canned_response', entityId: id });
  }

  /* ───────────── helpers ───────────── */

  private async agentIds(channel: InboxChannel) {
    return (await this.prisma.user.findMany({ where: agentWhere(channel), select: { id: true } })).map((u) => u.id);
  }

  private async summaries(rows: ConvRow[]) {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const unread = await this.prisma.$queryRaw<{ conversation_id: string; n: bigint }[]>`
      SELECT m.conversation_id, count(*) AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.conversation_id = ANY(${ids}::uuid[]) AND m.direction = 'IN' AND (c.agent_read_at IS NULL OR m.created_at > c.agent_read_at)
      GROUP BY m.conversation_id`;
    const last = await this.prisma.$queryRaw<{ conversation_id: string; body: string; direction: string; created_at: Date }[]>`
      SELECT DISTINCT ON (conversation_id) conversation_id, body, direction, created_at FROM messages
      WHERE conversation_id = ANY(${ids}::uuid[]) AND direction IN ('IN', 'OUT')
      ORDER BY conversation_id, created_at DESC`;
    const u = new Map(unread.map((r) => [r.conversation_id, Number(r.n)]));
    const l = new Map(last.map((r) => [r.conversation_id, r]));
    return rows.map((c) => ({
      id: c.id,
      channel: c.channel,
      status: c.status,
      customerName: c.customerName ?? c.contact?.firstName ?? 'Ziyaretçi',
      customerEmail: c.customerEmail,
      customerPhone: c.customerPhone,
      userId: c.userId,
      tags: c.tags,
      assignee: c.assignee ? { id: c.assignee.id, name: personName(c.assignee) } : null,
      contact: c.contact ? { id: c.contact.id, name: `${c.contact.firstName} ${c.contact.lastName}`.trim(), email: c.contact.email, phone: c.contact.phone, lifecycle: c.contact.lifecycle } : null,
      lastMessage: l.get(c.id) ? { body: l.get(c.id)!.body.slice(0, 160), direction: l.get(c.id)!.direction, at: l.get(c.id)!.created_at } : null,
      unread: u.get(c.id) ?? 0,
      lastMessageAt: c.lastMessageAt,
      createdAt: c.createdAt,
      closedAt: c.closedAt,
    }));
  }

  /** Pushes the fresh summary (and optionally the message) to the channel's agents. */
  async pushToAgents(id: string, event: 'conversation:new' | 'conversation:update' | 'message:new', msg?: MessageRow) {
    const c = await this.prisma.conversation.findUnique({ where: { id }, include: convInclude });
    if (!c) return;
    const [summary] = await this.summaries([c]);
    const room = rooms.agents(c.channel);
    this.realtime.emit('/inbox', room, 'conversation:upsert', summary);
    if (event === 'message:new' && msg) this.realtime.emit('/inbox', room, 'message:new', { conversationId: id, message: agentMessage(msg) });
  }

  /**
   * The customer isn't looking at the chat: tell them a reply is waiting. Signed-in users get a
   * notification (in-app + e-mail per preferences); anonymous visitors who left an e-mail get one
   * e-mail per 15 minutes at most (a reply they asked for — not marketing).
   */
  private async notifyCustomerOfReply(id: string, msg: MessageRow) {
    if ((await this.realtime.count('/chat', rooms.conversation(id))) > 0) return;
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id } });
    const recent = await this.prisma.message.count({ where: { conversationId: id, direction: 'OUT', id: { not: msg.id }, createdAt: { gt: new Date(Date.now() - REPLY_MAIL_GAP_MS) }, meta: { path: ['emailed'], equals: true } } });
    if (recent) return;
    const link = `${this.config.WEB_ORIGIN}${c.startPath ?? '/'}${(c.startPath ?? '/').includes('?') ? '&' : '?'}sohbet=1`;
    const agentName = msg.sender?.profile?.firstName ?? 'Cozomia';
    if (c.userId) {
      const user = await this.prisma.user.findUnique({ where: { id: c.userId }, select: { email: true } });
      await this.notifications.notify({ userId: c.userId, event: 'CHAT_REPLY', title: `${agentName} mesajınızı yanıtladı`, body: msg.body.slice(0, 200), link: `${c.startPath ?? '/'}?sohbet=1`, mail: user ? chatReplyMail(user.email, agentName, msg.body, link) : null });
    } else if (c.customerEmail) {
      await this.mail.queue(chatReplyMail(c.customerEmail, agentName, msg.body, link));
    } else return;
    await this.prisma.message.update({ where: { id: msg.id }, data: { meta: { emailed: true } } });
  }

}

type ConversationRow = Prisma.ConversationGetPayload<object>;

/** Active staff whose roles grant the channel's permission (SUPER_ADMIN holds every permission). */
const agentWhere = (channel: InboxChannel): Prisma.UserWhereInput => ({
  status: 'ACTIVE',
  deletedAt: null,
  roles: { some: { role: { OR: [{ key: 'SUPER_ADMIN' }, { permissions: { some: { permission: { key: INBOX_PERMISSION[channel] } } } }], key: { in: STAFF_ROLES } } } },
});

function customerMessage(m: MessageRow) {
  return { id: m.id, from: m.direction === 'IN' ? 'customer' : m.direction === 'OUT' ? 'agent' : 'system', body: m.body, agent: m.direction === 'OUT' ? (m.sender?.profile?.firstName ?? null) : null, createdAt: m.createdAt };
}

export function agentMessage(m: MessageRow) {
  const meta = (m.meta ?? {}) as { public?: boolean; template?: { name: string }; waType?: string };
  return { id: m.id, direction: m.direction, body: m.body, sender: m.sender ? { id: m.sender.id, name: m.sender.profile?.firstName ?? null } : null, status: m.status, error: m.error, public: Boolean(meta.public), template: meta.template?.name ?? null, waType: meta.waType ?? null, createdAt: m.createdAt };
}

function assignedMail(to: string, by: string, customer: string, link: string) {
  return chatReplyMail(to, by, `${customer} ile görüşme size aktarıldı.`, link, 'Size bir görüşme aktarıldı');
}
