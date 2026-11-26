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
  notificationListQuerySchema,
  notificationPreferencesSchema,
  uuidSchema,
} from '@cozomia/validation';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type Request, type Response } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { type AuthUser, CurrentUser, Public, RequirePermissions } from '../identity/index.js';
import { ChatService } from './chat.service.js';
import { CHAT_COOKIE } from './communication.gateways.js';
import { NotificationsService } from './notifications.service.js';

const id = zodPipe(uuidSchema);
const CHAT_COOKIE_DAYS = 180;

/* ───────────── website widget / app ───────────── */

@ApiTags('public: chat')
@Public()
@Controller('chat')
export class PublicChatController {
  constructor(
    private readonly chat: ChatService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('status')
  async status() {
    const s = await this.chat.status();
    return { data: { enabled: s.enabled, online: s.online, title: s.title, greeting: s.greeting, offlineMessage: s.offlineMessage, requireEmail: s.requireEmail } };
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
    return { data: { ...r.conversation, ...(mobile && r.token ? { chatToken: r.token } : {}) } };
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
  constructor(private readonly chat: ChatService) {}

  @Get('conversations')
  @RequirePermissions('chat.handle')
  @ApiZodQuery(conversationListQuerySchema)
  async list(@Query(zodPipe(conversationListQuerySchema)) q: z.output<typeof conversationListQuerySchema>, @CurrentUser() user: AuthUser) {
    return this.chat.list(q, user);
  }

  @Get('counts')
  @RequirePermissions('chat.handle')
  async counts(@CurrentUser() user: AuthUser) {
    return { data: await this.chat.counts(user) };
  }

  @Get('conversations/:id')
  @RequirePermissions('chat.handle')
  async get(@Param('id', id) conversationId: string) {
    return { data: await this.chat.get(conversationId) };
  }

  @Post('conversations/:id/messages')
  @RequirePermissions('chat.handle')
  @ApiZodBody(agentMessageSchema)
  async reply(@Param('id', id) conversationId: string, @Body(zodPipe(agentMessageSchema)) body: z.output<typeof agentMessageSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.reply(conversationId, body, user) };
  }

  @Put('conversations/:id')
  @RequirePermissions('chat.handle')
  @ApiZodBody(conversationUpdateSchema)
  async update(@Param('id', id) conversationId: string, @Body(zodPipe(conversationUpdateSchema)) body: z.output<typeof conversationUpdateSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.update(conversationId, body, user) };
  }

  @Post('conversations/:id/read')
  @RequirePermissions('chat.handle')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@Param('id', id) conversationId: string) {
    await this.chat.markRead(conversationId);
  }

  @Post('conversations/:id/contact')
  @RequirePermissions('chat.handle', 'crm.update')
  async contact(@Param('id', id) conversationId: string, @Body(zodPipe(conversationContactSchema)) body: z.output<typeof conversationContactSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.linkContact(conversationId, body, user) };
  }

  @Get('agents')
  @RequirePermissions('chat.handle')
  async agents() {
    return { data: await this.chat.agents() };
  }

  @Get('canned')
  @RequirePermissions('chat.handle')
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
  @RequirePermissions('chat.handle')
  async settings() {
    return { data: await this.chat.settings() };
  }

  @Put('settings')
  @RequirePermissions('chat.manage')
  @ApiZodBody(chatSettingsSchema)
  async saveSettings(@Body(zodPipe(chatSettingsSchema)) body: z.output<typeof chatSettingsSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.chat.saveSettings(body, user.id) };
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
