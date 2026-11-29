import { type SystemRole } from './permissions.js';

/**
 * Response shapes of the identity/system endpoints, shared by the web app (and future
 * mobile clients). Request shapes live in @cozomia/validation.
 */

export interface MeDto {
  id: string;
  email: string;
  emailVerified: boolean;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
  locale: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  roles: SystemRole[];
  /** `['*']` for SUPER_ADMIN. */
  permissions: string[];
  isStaff: boolean;
  /** Two-step verification (TOTP) is on for this account. */
  mfaEnabled: boolean;
  /** Staff account that must turn on two-step verification before using the admin. */
  mfaSetupRequired: boolean;
  createdAt: string;
}

export interface SessionDto {
  familyId: string;
  client: 'WEB' | 'MOBILE';
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface AdminUserDto {
  id: string;
  email: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  profile: { firstName: string; lastName: string; phone: string | null } | null;
  roles: SystemRole[];
  mfaEnabled: boolean;
}

export interface RoleDto {
  id: string;
  key: SystemRole;
  name: string;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

export interface PermissionDto {
  key: string;
  module: string;
  description: string;
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
  requestId: string | null;
  actor: { id: string; email: string } | null;
}

export interface JobLogDto {
  id: string;
  queue: string;
  jobId: string;
  name: string;
  status: 'COMPLETED' | 'FAILED';
  attempts: number;
  durationMs: number;
  error: string | null;
  createdAt: string;
}
