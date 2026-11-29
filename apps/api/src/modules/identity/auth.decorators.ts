import { type PermissionKey, type SystemRole } from '@cozomia/shared';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { type Request } from 'express';

export interface AuthUser {
  id: string;
  email: string;
  /** Session family id — revoking it ends this login everywhere it was refreshed. */
  sessionFamilyId: string;
  roles: SystemRole[];
  permissions: ReadonlySet<PermissionKey>;
  isSuperAdmin: boolean;
  mfaEnabled: boolean;
  /** How the request authenticated (CSRF applies to cookies only). */
  via: 'cookie' | 'bearer';
}

export type AuthedRequest = Request & { user?: AuthUser; id?: string };

export const IS_PUBLIC = 'auth:public';
export const PERMISSIONS_KEY = 'auth:permissions';
export const ANY_PERMISSIONS_KEY = 'auth:any-permissions';
export const SKIP_CSRF = 'auth:skip-csrf';

/** Route needs no authentication (a valid session is still attached when present). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Authenticated user must hold ALL listed permissions (SUPER_ADMIN always passes). */
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** Authenticated user must hold AT LEAST ONE of the listed permissions (e.g. any inbox channel). */
export const RequireAnyPermission = (...permissions: PermissionKey[]) =>
  SetMetadata(ANY_PERMISSIONS_KEY, permissions);

/** For endpoints that establish a session rather than rely on one (login, register…). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});
