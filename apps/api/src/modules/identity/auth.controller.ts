import { CLIENT_HEADER, COOKIES } from '@cozomia/shared';
import {
  forgotPasswordSchema,
  loginSchema,
  mfaLoginSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@cozomia/validation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type Response } from 'express';
import { type z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { clientIp } from '../../common/throttle/throttler.guard.js';
import { AuditService } from '../system/index.js';
import { type AuthedRequest, type AuthUser, CurrentUser, Public, SkipCsrf } from './auth.decorators.js';
import { clearAuthCookies, setAuthCookies } from './auth.cookies.js';
import { AuthService, type IssuedTokens } from './auth.service.js';
import { type ClientInfo, SessionService } from './session.service.js';

/**
 * Per-IP, per-minute limits for credential endpoints. AUTH_RATE_LIMIT (default 10) scales all of
 * them proportionally — raised in tests, lowered for a test that asserts throttling.
 */
const perMinute = (base: number) => ({
  default: { limit: () => Math.max(1, Math.round((base * Number(process.env.AUTH_RATE_LIMIT ?? 10)) / 10)), ttl: 60_000 },
});
const AUTH_LIMIT = perMinute(10);
const ACCEPTED = { data: { status: 'accepted' } } as const;

function clientInfo(req: AuthedRequest): ClientInfo {
  return {
    client: req.headers[CLIENT_HEADER] === 'mobile' ? 'MOBILE' : 'WEB',
    userAgent: req.headers['user-agent'],
    ip: clientIp(req),
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @SkipCsrf()
  @Throttle(AUTH_LIMIT)
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Register; always 202 (no account enumeration). A verification e-mail is sent.' })
  @ApiZodBody(registerSchema)
  async register(@Body(zodPipe(registerSchema)) body: z.output<typeof registerSchema>) {
    await this.auth.register(body);
    return ACCEPTED;
  }

  @Public()
  @SkipCsrf()
  @Throttle(AUTH_LIMIT)
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(verifyEmailSchema)
  async verifyEmail(@Body(zodPipe(verifyEmailSchema)) body: z.output<typeof verifyEmailSchema>) {
    await this.auth.verifyEmail(body.token);
    return { data: { status: 'verified' } };
  }

  @Public()
  @SkipCsrf()
  @Throttle(perMinute(3))
  @Post('verify-email/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodBody(resendVerificationSchema)
  async resend(@Body(zodPipe(resendVerificationSchema)) body: z.output<typeof resendVerificationSchema>) {
    await this.auth.resendVerification(body.email);
    return ACCEPTED;
  }

  @Public()
  @SkipCsrf()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login. Web: tokens set as HttpOnly cookies. Mobile (x-client: mobile): tokens in body.' })
  @ApiZodBody(loginSchema)
  async login(
    @Body(zodPipe(loginSchema)) body: z.output<typeof loginSchema>,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const info = clientInfo(req);
    const result = await this.auth.login(body, info);
    if ('mfaRequired' in result) return { data: result };
    return this.respondWithTokens(res, info, result.tokens, { userId: result.userId });
  }

  @Public()
  @SkipCsrf()
  @Throttle(AUTH_LIMIT)
  @Post('login/mfa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Second step of login: authenticator code or a recovery code for the challenge from /auth/login.' })
  @ApiZodBody(mfaLoginSchema)
  async loginMfa(
    @Body(zodPipe(mfaLoginSchema)) body: z.output<typeof mfaLoginSchema>,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const info = clientInfo(req);
    const { userId, tokens } = await this.auth.completeMfaLogin(body.challengeToken, { code: body.code, recoveryCode: body.recoveryCode }, info);
    return this.respondWithTokens(res, info, tokens, { userId });
  }

  @Public()
  @Throttle(perMinute(30))
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh token (cookie for web, body for mobile).' })
  @ApiZodBody(refreshSchema)
  async refresh(
    @Body(zodPipe(refreshSchema)) body: z.output<typeof refreshSchema>,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const info = clientInfo(req);
    const token = body.refreshToken ?? (req.cookies as Record<string, string | undefined>)[COOKIES.refresh];
    if (!token) throw AppException.unauthenticated();
    try {
      const tokens = await this.auth.refresh(token, info);
      return this.respondWithTokens(res, info, tokens, {});
    } catch (err) {
      if (info.client === 'WEB') clearAuthCookies(res, this.config);
      throw err;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(refreshSchema)
  async logout(
    @Body(zodPipe(refreshSchema)) body: z.output<typeof refreshSchema>,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = body.refreshToken ?? (req.cookies as Record<string, string | undefined>)[COOKIES.refresh];
    await this.auth.logout(token, req.user?.sessionFamilyId, req.user?.id);
    clearAuthCookies(res, this.config);
    return { data: { status: 'logged_out' } };
  }

  @Public()
  @SkipCsrf()
  @Throttle(perMinute(5))
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodBody(forgotPasswordSchema)
  async forgot(@Body(zodPipe(forgotPasswordSchema)) body: z.output<typeof forgotPasswordSchema>) {
    await this.auth.forgotPassword(body.email);
    return ACCEPTED;
  }

  @Public()
  @SkipCsrf()
  @Throttle(AUTH_LIMIT)
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(resetPasswordSchema)
  async reset(
    @Body(zodPipe(resetPasswordSchema)) body: z.output<typeof resetPasswordSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.resetPassword(body);
    clearAuthCookies(res, this.config);
    return { data: { status: 'password_reset' } };
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Active logins of the current user' })
  async listSessions(@CurrentUser() user: AuthUser) {
    const rows = await this.sessions.listActive(user.id);
    return { data: rows.map((s) => ({ ...s, current: s.familyId === user.sessionFamilyId })) };
  }

  @Delete('sessions/:familyId')
  @HttpCode(HttpStatus.OK)
  async revokeSession(
    @CurrentUser() user: AuthUser,
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Req() req: AuthedRequest,
  ) {
    const owned = (await this.sessions.listActive(user.id)).some((s) => s.familyId === familyId);
    if (!owned) throw AppException.notFound('Oturum bulunamadı.');
    await this.sessions.revokeFamily(familyId, 'USER_REVOKED');
    await this.audit.record({ actorUserId: user.id, action: 'auth.session.revoke', entityType: 'session', entityId: familyId, req });
    return { data: { status: 'revoked' } };
  }

  private respondWithTokens(res: Response, info: ClientInfo, tokens: IssuedTokens, extra: Record<string, unknown>) {
    if (info.client === 'MOBILE') return { data: { ...extra, ...tokens } };
    setAuthCookies(res, this.config, tokens);
    return { data: { ...extra, accessTokenExpiresAt: tokens.accessTokenExpiresAt } };
  }
}
