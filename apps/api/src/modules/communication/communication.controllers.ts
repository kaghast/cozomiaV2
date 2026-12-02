import { CLIENT_HEADER, STAFF_ROLES } from '@cozomia/shared';
import {
  agentMessageSchema,
  cannedResponseSchema,
  chatMessageSchema,
  chatSettingsSchema,
  chatStartSchema,
  conversationContactSchema,
  conversationListQuerySchema,
  conversationUpdateSchema,
  chatContactSchema,
  invitationAcceptSchema,
  invitationClaimSchema,
  invitationRespondSchema,
  invitationRuleSchema,
  manualInvitationSchema,
  notificationListQuerySchema,
  notificationPreferencesSchema,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
  uuidSchema,
  whatsappStartSchema,
  whatsappTemplateSendSchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type Request, type Response } from 'express';
import { type RawBodyRequest } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { type AuthUser, CurrentUser, Public, RequireAnyPermission, RequirePermissions, SkipCsrf } from '../identity/index.js';
import { ChatService } from './chat.service.js';
import { CHAT_COOKIE } from './communication.gateways.js';
import { InvitationsService } from './invitations.service.js';
import { IysService } from './iys.service.js';
import { NotificationsService } from './notifications.service.js';
import { PushService } from './push.service.js';
import { type WaWebhook, WhatsappService } from './whatsapp.service.js';

const id = zodPipe(uuidSchema);
const CHAT_COOKIE_DAYS = 180;

/* ───────────── website widget / app ───────────── */

@ApiTags('public: chat')
@Public()
@Controller('chat')
export class PublicChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly invitations: InvitationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('status')
  async status() {
    const s = await this.chat.status();
    const invitationRules = s.enabled && s.online ? await this.invitations.publicRules() : [];
    return { data: { enabled: s.enabled, online: s.online, title: s.title, greeting: s.greeting, offlineMessage: s.offlineMessage, requireEmail: s.requireEmail, invitationRules } };
  }

  /** Widget timer fired on a matching page; returns the invitation or null (limits apply). */
  @Post('invitations')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiZodBody(invitationClaimSchema)
  async claim(@Body(zodPipe(invitationClaimSchema)) body: z.output<typeof invitationClaimSchema>) {
    return { data: await this.invitations.claim(body) };
  }

  @Post('invitations/:id/respond')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiZodBody(invitationRespondSchema)
  async respond(@Param('id', id) invitationId: string, @Body(zodPipe(invitationRespondSchema)) body: z.output<typeof invitationRespondSchema>) {
    await this.invitations.respond(invitationId, body.visitorId, body.action);
  }

  /** Accepting an invitation starts the conversation at once, without the pre-chat form (ADR-056). */
  @Post('invitations/:id/accept')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiZodBody(invitationAcceptSchema)
  async accept(@Param('id', id) invitationId: string, @Body(zodPipe(invitationAcceptSchema)) body: z.output<typeof invitationAcceptSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user?: AuthUser) {
    const r = await this.chat.startFromInvitation({ invitationId, visitorId: body.visitorId, path: body.path }, { user, token: this.token(req) });
    return { data: this.withToken(r, req, res) };
  }

  /** Name and e-mail given inside the thread: CRM contact + welcome e-mail (ADR-056). */
  @Post('conversation/contact')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiZodBody(chatContactSchema)
  async contact(@Body(zodPipe(chatContactSchema)) body: z.output<typeof chatContactSchema>, @Req() req: Request, @CurrentUser() user?: AuthUser) {
    const conv = await this.chat.findForCustomer({ user, token: this.token(req) });
    if (!conv) throw AppException.notFound('Görüşme bulunamadı.');
    return { data: await this.chat.setCustomerContact(conv.id, body) };
  }

  /** The customer's conversation (or null). Identified by login or the conversation cookie. */
  @Get('conversation')
  async current(@Req() req: Request, @CurrentUser() user?: AuthUser) {
    const conv = await this.chat.findForCustomer({ user, token: this.token(req) });
    return { data: conv ? await this.chat.customerView(conv.id) : null };
  }

  @Post('conversation')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiZodBody(chatStartSchema)
  async start(@Body(zodPipe(chatStartSchema)) body: z.output<typeof chatStartSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user?: AuthUser) {
    const r = await this.chat.start(body, { user, token: this.token(req) });
    return { data: this.withToken(r, req, res) };
  }

  /** Sets the conversation cookie for a new anonymous thread (native apps get the token instead). */
  private withToken<C extends object>(r: { conversation: C; token: string | null }, req: Request, res: Response) {
    if (r.token) {
      res.cookie(CHAT_COOKIE, r.token, {
        httpOnly: true,
        secure: this.config.cookieSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: CHAT_COOKIE_DAYS * 86_400_000,
        ...(this.config.COOKIE_DOMAIN ? { domain: this.config.COOKIE_DOMAIN } : {}),
      });
    }
    // Native apps can't rely on cookies: they keep the token themselves.
    const mobile = req.headers[CLIENT_HEADER] === 'mobile';
    return { ...r.conversation, ...(mobile && r.token ? { chatToken: r.token } : {}) };
  }

  @Post('conversation/messages')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiZodBody(chatMessageSchema)
  async send(@Body(zodPipe(chatMessageSchema)) body: z.output<typeof chatMessageSchema>, @Req() req: Request, @CurrentUser() user?: AuthUser) {
    const conv = await this.chat.findForCustomer({ user, token: this.token(req) });
    if (!conv) throw AppException.notFound('Görüşme bulunamadı.');
    return { data: await this.chat.customerSend(conv.id, body.body) };
  }

  @Post('conversation/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@Req() req: Request, @CurrentUser() user?: AuthUser) {
    const conv = await this.chat.findForCustomer({ user, token: this.token(req) });
    if (conv) await this.chat.customerRead(conv.id);
  }

  private token(req: Request): string | null {
    const header = req.headers['x-chat-token'];
    if (typeof header === 'string' && header.length <= 128) return header;
    return ((req.cookies ?? {}) as Record<string, string | undefined>)[CHAT_COOKIE] ?? null;
  }
}

/* ───────────── agent inbox ───────────── */

@ApiTags('inbox')
@Controller('inbox')
export class InboxController {
  constructor(
    private readonly chat: ChatService,
    private readonly invitations: InvitationsService,
    private readonly whatsapp: WhatsappService,
  ) {}

  @Get('conversations')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  @ApiZodQuery(conversationListQuerySchema)
  async list(@Query(zodPipe(conversationListQuerySchema)) q: z.output<typeof conversationListQuerySchema>, @CurrentUser() user: AuthUser) {
    return this.chat.list(q, user);
  }

  @Get('counts')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  async counts(@CurrentUser() user: AuthUser) {
    return { data: await this.chat.counts(user) };
  }

  @Get('conversations/:id')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  async get(@Param('id', id) conversationId: string, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.get(conversationId, user) };
  }

  @Post('conversations/:id/messages')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  @ApiZodBody(agentMessageSchema)
  async reply(@Param('id', id) conversationId: string, @Body(zodPipe(agentMessageSchema)) body: z.output<typeof agentMessageSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.reply(conversationId, body, user) };
  }

  @Put('conversations/:id')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  @ApiZodBody(conversationUpdateSchema)
  async update(@Param('id', id) conversationId: string, @Body(zodPipe(conversationUpdateSchema)) body: z.output<typeof conversationUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.update(conversationId, body, user) };
  }

  @Post('conversations/:id/read')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@Param('id', id) conversationId: string, @CurrentUser() user: AuthUser) {
    await this.chat.markRead(conversationId, user);
  }

  @Post('conversations/:id/contact')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  @RequirePermissions('crm.update')
  async contact(@Param('id', id) conversationId: string, @Body(zodPipe(conversationContactSchema)) body: z.output<typeof conversationContactSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.linkContact(conversationId, body, user) };
  }

  @Get('agents')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  async agents(@Query('channel') channel?: string) {
    return { data: await this.chat.agents(channel === 'WHATSAPP' ? 'WHATSAPP' : 'WEB_CHAT') };
  }

  @Get('canned')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  async canned() {
    return { data: await this.chat.canned() };
  }

  @Post('canned')
  @RequirePermissions('chat.manage')
  @ApiZodBody(cannedResponseSchema)
  async createCanned(@Body(zodPipe(cannedResponseSchema)) body: z.output<typeof cannedResponseSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.saveCanned(null, body, user.id) };
  }

  @Put('canned/:id')
  @RequirePermissions('chat.manage')
  @ApiZodBody(cannedResponseSchema)
  async updateCanned(@Param('id', id) cannedId: string, @Body(zodPipe(cannedResponseSchema)) body: z.output<typeof cannedResponseSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.saveCanned(cannedId, body, user.id) };
  }

  @Delete('canned/:id')
  @RequirePermissions('chat.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCanned(@Param('id', id) cannedId: string, @CurrentUser() user: AuthUser) {
    await this.chat.deleteCanned(cannedId, user.id);
  }

  @Get('settings')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  async settings() {
    return { data: await this.chat.settings() };
  }

  @Put('settings')
  @RequirePermissions('chat.manage')
  @ApiZodBody(chatSettingsSchema)
  async saveSettings(@Body(zodPipe(chatSettingsSchema)) body: z.output<typeof chatSettingsSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.saveSettings(body, user.id) };
  }

  /* ── proactive invitations ── */

  @Get('invitation-rules')
  @RequireAnyPermission('chat.handle', 'whatsapp.handle')
  async rules() {
    return { data: await this.invitations.rules() };
  }

  @Post('invitation-rules')
  @RequirePermissions('chat.manage')
  @ApiZodBody(invitationRuleSchema)
  async createRule(@Body(zodPipe(invitationRuleSchema)) body: z.output<typeof invitationRuleSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.invitations.saveRule(null, body, user.id) };
  }

  @Put('invitation-rules/:id')
  @RequirePermissions('chat.manage')
  @ApiZodBody(invitationRuleSchema)
  async updateRule(@Param('id', id) ruleId: string, @Body(zodPipe(invitationRuleSchema)) body: z.output<typeof invitationRuleSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.invitations.saveRule(ruleId, body, user.id) };
  }

  @Delete('invitation-rules/:id')
  @RequirePermissions('chat.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRule(@Param('id', id) ruleId: string, @CurrentUser() user: AuthUser) {
    await this.invitations.deleteRule(ruleId, user.id);
  }

  /** Personal invitation to a visitor on the site now (live visitors screen). */
  @Post('invitations')
  @RequirePermissions('chat.handle', 'analytics.read')
  @ApiZodBody(manualInvitationSchema)
  async invite(@Body(zodPipe(manualInvitationSchema)) body: z.output<typeof manualInvitationSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.invitations.invite(body, user) };
  }

  @Get('invitations/recent')
  @RequirePermissions('chat.handle', 'analytics.read')
  async recentInvitations(@Query('visitorIds') ids?: string) {
    const visitorIds = (ids ?? '').split(',').filter((v) => uuidSchema.safeParse(v).success).slice(0, 500);
    return { data: await this.invitations.recentForVisitors(visitorIds) };
  }

  /* ── WhatsApp ── */

  @Get('whatsapp')
  @RequirePermissions('whatsapp.handle')
  whatsappStatus() {
    return { data: this.whatsapp.status() };
  }

  @Get('whatsapp/templates')
  @RequirePermissions('whatsapp.handle')
  async templates(@Query('all') all?: string) {
    return { data: await this.whatsapp.templates(all === 'true') };
  }

  @Post('whatsapp/templates/sync')
  @RequirePermissions('whatsapp.manage')
  async syncTemplates(@CurrentUser() user: AuthUser) {
    return { data: await this.whatsapp.syncTemplates(user.id) };
  }

  @Post('conversations/:id/template')
  @RequirePermissions('whatsapp.handle')
  @ApiZodBody(whatsappTemplateSendSchema)
  async sendTemplate(@Param('id', id) conversationId: string, @Body(zodPipe(whatsappTemplateSendSchema)) body: z.output<typeof whatsappTemplateSendSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.whatsapp.sendTemplate(conversationId, body, user) };
  }

  /** Business-initiated WhatsApp conversation with a CRM contact (approved template only). */
  @Post('whatsapp/conversations')
  @RequirePermissions('whatsapp.handle', 'crm.read')
  @ApiZodBody(whatsappStartSchema)
  async startWhatsapp(@Body(zodPipe(whatsappStartSchema)) body: z.output<typeof whatsappStartSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.whatsapp.start(body, user) };
  }
}

/* ───────────── notification center (any signed-in user) ───────────── */

const readSchema = z.object({ ids: z.array(uuidSchema).max(100).optional(), all: z.boolean().optional() });

@ApiTags('notifications')
@Controller('me')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications')
  @ApiZodQuery(notificationListQuerySchema)
  async list(@Query(zodPipe(notificationListQuerySchema)) q: z.output<typeof notificationListQuerySchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.notifications.list(user.id, q) };
  }

  @Post('notifications/read')
  @ApiZodBody(readSchema)
  async read(@Body(zodPipe(readSchema)) body: z.output<typeof readSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.notifications.markRead(user.id, body.all ? 'all' : (body.ids ?? [])) };
  }

  @Get('notification-preferences')
  async preferences(@CurrentUser() user: AuthUser) {
    return { data: await this.notifications.preferences(user.id, isStaff(user)) };
  }

  @Put('notification-preferences')
  @ApiZodBody(notificationPreferencesSchema)
  async save(@Body(zodPipe(notificationPreferencesSchema)) body: z.output<typeof notificationPreferencesSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.notifications.savePreferences(user.id, isStaff(user), body) };
  }
}

function isStaff(user: AuthUser) {
  return user.roles.some((r) => STAFF_ROLES.includes(r));
}

/* ───────────── WhatsApp webhook (Meta) ───────────── */

@ApiTags('webhooks')
@Public()
@SkipCsrf()
@Controller('webhooks/whatsapp')
export class WhatsappWebhookController {
  constructor(private readonly whatsapp: WhatsappService) {}

  /** Subscription handshake: echo hub.challenge when hub.verify_token matches. */
  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verify(@Query('hub.mode') mode: unknown, @Query('hub.verify_token') token: unknown, @Query('hub.challenge') challenge: unknown, @Res() res: Response) {
    res.type('text/plain').send(this.whatsapp.verify(mode, token, challenge));
  }

  /** Signed with X-Hub-Signature-256 (App Secret) over the raw body. */
  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 1200, ttl: 60_000 } })
  async receive(@Req() req: RawBodyRequest<Request>, @Body() body: WaWebhook) {
    this.whatsapp.checkSignature(req.rawBody, req.headers['x-hub-signature-256']);
    await this.whatsapp.receive(body);
    return { data: { received: true } };
  }
}

/* ───────────── web push ───────────── */

@ApiTags('push')
@Controller()
export class PushController {
  constructor(private readonly push: PushService) {}

  @Public()
  @Get('push/config')
  config() {
    return { data: { enabled: this.push.enabled, publicKey: this.push.publicKey } };
  }

  @Get('me/push-subscriptions')
  async mine(@CurrentUser() user: AuthUser) {
    return { data: { count: await this.push.count(user.id) } };
  }

  @Post('me/push-subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiZodBody(pushSubscriptionSchema)
  async subscribe(@Body(zodPipe(pushSubscriptionSchema)) body: z.output<typeof pushSubscriptionSchema>, @Req() req: Request, @CurrentUser() user: AuthUser) {
    if (!this.push.enabled) throw AppException.badRequest('VALIDATION_FAILED', 'Anlık bildirimler bu sunucuda kapalı.');
    await this.push.subscribe(user.id, body, req.headers['user-agent']);
  }

  @Delete('me/push-subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiZodBody(pushUnsubscribeSchema)
  async unsubscribe(@Body(zodPipe(pushUnsubscribeSchema)) body: z.output<typeof pushUnsubscribeSchema>, @CurrentUser() user: AuthUser) {
    await this.push.unsubscribe(user.id, body.endpoint);
  }
}

/* ───────────── İYS (privacy) ───────────── */

@ApiTags('privacy')
@Controller('system/iys')
export class IysController {
  constructor(private readonly iys: IysService) {}

  @Get()
  @RequirePermissions('privacy.manage')
  async overview() {
    return { data: await this.iys.overview() };
  }

  @Post('sync')
  @RequirePermissions('privacy.manage')
  async sync() {
    return { data: { handled: await this.iys.sync() } };
  }

  @Post('retry')
  @RequirePermissions('privacy.manage')
  async retry() {
    return { data: await this.iys.retryFailed() };
  }
}
