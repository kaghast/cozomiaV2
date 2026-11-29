import { COOKIES, CSRF_HEADER, ERROR_CODES, type PermissionKey, STAFF_ROLES } from '@cozomia/shared';
import { type CanActivate, type ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { Reflector } from '@nestjs/core';
import { AppException } from '../../common/http/app-exception.js';
import { safeEqual } from '../../common/security/crypto.js';
import { AccessService } from './access.service.js';
import {
  type AuthedRequest,
  ANY_PERMISSIONS_KEY,
  type AuthUser,
  IS_PUBLIC,
  PERMISSIONS_KEY,
  SKIP_CSRF,
} from './auth.decorators.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard — deny by default.
 * 1. CSRF: unsafe requests that carry auth cookies (and no bearer token) must echo the CSRF cookie in a header.
 * 2. Authentication: bearer token (mobile) or access cookie (web); session family must still be active.
 * 3. Authorization: every permission in @RequirePermissions must be held, and one of
 *    @RequireAnyPermission (SUPER_ADMIN passes both).
 * 4. Staff two-step verification: with STAFF_MFA_REQUIRED, a staff account without TOTP gets
 *    403 MFA_REQUIRED on every permission-protected route until it enrols (ADR-036).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly access: AccessService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) ?? false;
    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, targets) ?? false;
    const required = this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, targets) ?? [];
    const anyOf = this.reflector.getAllAndOverride<PermissionKey[]>(ANY_PERMISSIONS_KEY, targets) ?? [];

    const bearer = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const usesCookies = !bearer && Boolean(cookies[COOKIES.access] || cookies[COOKIES.refresh]);

    if (usesCookies && !skipCsrf && !SAFE_METHODS.has(req.method)) {
      const header = req.headers[CSRF_HEADER];
      const cookie = cookies[COOKIES.csrf];
      if (typeof header !== 'string' || !cookie || !safeEqual(header, cookie)) {
        throw new AppException(ERROR_CODES.CSRF_FAILED, 'Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.', HttpStatus.FORBIDDEN);
      }
    }

    const token = bearer ?? cookies[COOKIES.access];
    const user = token ? await this.authenticate(token, bearer ? 'bearer' : 'cookie') : null;
    if (user) req.user = user;

    if (isPublic) return true;
    if (!user) throw AppException.unauthenticated();
    if ((required.length || anyOf.length) && this.config.staffMfaRequired && !user.mfaEnabled && user.roles.some((r) => STAFF_ROLES.includes(r))) {
      throw new AppException(ERROR_CODES.MFA_REQUIRED, 'Yönetim paneli için iki adımlı doğrulamayı açmanız gerekiyor.', HttpStatus.FORBIDDEN);
    }
    if (required.length && !this.access.can(user, required)) throw AppException.forbidden();
    if (anyOf.length && !anyOf.some((p) => this.access.can(user, [p]))) throw AppException.forbidden();
    return true;
  }

  /** Resolves an access token to a user (also used by the Socket.IO handshake). */
  async authenticate(token: string, via: AuthUser['via']): Promise<AuthUser | null> {
    const claims = await this.tokens.verifyAccess(token);
    if (!claims) return null;
    const ctx = await this.access.forUser(claims.sub);
    if (!ctx || ctx.status === 'SUSPENDED') return null;
    if (!(await this.sessions.isFamilyActive(claims.sid))) return null;
    return {
      id: ctx.userId,
      email: ctx.email,
      sessionFamilyId: claims.sid,
      roles: ctx.roles,
      permissions: ctx.permissions,
      isSuperAdmin: ctx.isSuperAdmin,
      mfaEnabled: ctx.mfaEnabled,
      via,
    };
  }
}
