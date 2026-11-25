import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_KEYS, SYSTEM_ROLES } from './permissions.js';

describe('permission catalog', () => {
  it('uses <module>.<action> keys', () => {
    for (const key of PERMISSION_KEYS) expect(key).toMatch(/^[a-z]+\.[a-z]+$/);
  });

  it('defines defaults for every system role using only known permissions', () => {
    for (const role of SYSTEM_ROLES) {
      for (const p of DEFAULT_ROLE_PERMISSIONS[role]) expect(PERMISSION_KEYS).toContain(p);
    }
  });

  it('keeps privilege boundaries', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.STUDENT).toEqual([]);
    expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).not.toContain('roles.manage');
    expect(DEFAULT_ROLE_PERMISSIONS.INSTRUCTOR).not.toContain('users.read');
    expect(DEFAULT_ROLE_PERMISSIONS.SUPPORT_AGENT).not.toContain('payments.refund');
    expect(DEFAULT_ROLE_PERMISSIONS.CONTENT_MANAGER).not.toContain('crm.read');
  });
});
