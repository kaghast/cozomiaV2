import { SYSTEM_ROLES } from '@cozomia/shared';
import { z } from 'zod';
import { pageQuerySchema } from './common.js';

export const userStatusSchema = z.enum(['PENDING', 'ACTIVE', 'SUSPENDED']);

export const listUsersQuerySchema = pageQuerySchema.extend({
  role: z.enum(SYSTEM_ROLES).optional(),
  status: userStatusSchema.optional(),
});
export type ListUsersQuery = z.output<typeof listUsersQuerySchema>;

export const setUserRolesSchema = z.object({
  roles: z.array(z.enum(SYSTEM_ROLES)).max(SYSTEM_ROLES.length),
});
export type SetUserRolesInput = z.input<typeof setUserRolesSchema>;

export const setUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});
export type SetUserStatusInput = z.input<typeof setUserStatusSchema>;
