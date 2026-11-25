import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const bearer = (t: { accessToken: string }) => `Bearer ${t.accessToken}`;

describe('Scenario 18 — unauthorized admin access', () => {
  it('rejects anonymous requests to admin endpoints with 401', async () => {
    for (const path of ['/api/v1/admin/users', '/api/v1/admin/roles', '/api/v1/admin/audit-logs', '/api/v1/admin/jobs']) {
      const res = await h.http().get(path).expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects students with 403 on every admin endpoint', async () => {
    const student = await createUser(h, 'student@example.com');
    const t = await mobileLogin(h, 'student@example.com');
    const checks: [string, string, object?][] = [
      ['get', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/roles'],
      ['get', '/api/v1/admin/audit-logs'],
      ['get', '/api/v1/admin/jobs'],
      ['put', `/api/v1/admin/users/${student.id}/roles`, { roles: ['SUPER_ADMIN'] }],
      ['patch', `/api/v1/admin/users/${student.id}/status`, { status: 'ACTIVE' }],
    ];
    for (const [method, path, body] of checks) {
      const req = (h.http() as unknown as Record<string, (p: string) => ReturnType<ReturnType<Harness['http']>['get']>>)[method]!(path);
      const res = await req.set('authorization', bearer(t)).send(body ?? {});
      expect(res.status, `${method} ${path}`).toBe(403);
    }
    // A student cannot escalate themselves.
    const after = await h.prisma.userRole.findMany({ where: { userId: student.id }, include: { role: true } });
    expect(after.map((r) => r.role.key)).toEqual(['STUDENT']);
  });

  it('rejects forged or foreign tokens', async () => {
    await h.http().get('/api/v1/me').set('authorization', 'Bearer not.a.jwt').expect(401);
    const forged =
      'eyJhbGciOiJIUzI1NiJ9.eyJzaWQiOiJ4Iiwic3ViIjoieCIsInR5cCI6ImFjY2VzcyIsImlzcyI6ImNvem9taWEtYXBpIn0.' +
      'x'.repeat(43);
    await h.http().get('/api/v1/me').set('authorization', `Bearer ${forged}`).expect(401);
  });
});

describe('Role management rules', () => {
  it('CONTENT_MANAGER cannot read users (missing users.read)', async () => {
    await createUser(h, 'content@example.com', ['CONTENT_MANAGER']);
    const t = await mobileLogin(h, 'content@example.com');
    await h.http().get('/api/v1/admin/users').set('authorization', bearer(t)).expect(403);
  });

  it('ADMIN can list and suspend users but cannot change roles', async () => {
    await createUser(h, 'admin@example.com', ['ADMIN']);
    const target = await createUser(h, 'target@example.com');
    const t = await mobileLogin(h, 'admin@example.com');
    const targetSession = await mobileLogin(h, 'target@example.com');

    const list = await h.http().get('/api/v1/admin/users?q=target').set('authorization', bearer(t)).expect(200);
    expect(list.body.data.map((u: { email: string }) => u.email)).toEqual(['target@example.com']);
    expect(list.body.meta.total).toBe(1);

    await h.http().put(`/api/v1/admin/users/${target.id}/roles`).set('authorization', bearer(t)).send({ roles: ['ADMIN'] }).expect(403);

    await h.http().patch(`/api/v1/admin/users/${target.id}/status`).set('authorization', bearer(t)).send({ status: 'SUSPENDED' }).expect(200);
    // Suspension takes effect immediately for existing sessions.
    await h.http().get('/api/v1/me').set('authorization', bearer(targetSession)).expect(401);
    const audit = await h.prisma.auditLog.findFirstOrThrow({ where: { action: 'users.status.update', entityId: target.id } });
    expect(audit.after).toEqual({ status: 'SUSPENDED' });
  });

  it('SUPER_ADMIN grants roles (audited) and the last super admin cannot be demoted', async () => {
    const root = await createUser(h, 'root@example.com', ['SUPER_ADMIN']);
    const user = await createUser(h, 'promote@example.com');
    const t = await mobileLogin(h, 'root@example.com');

    const res = await h.http().put(`/api/v1/admin/users/${user.id}/roles`).set('authorization', bearer(t)).send({ roles: ['CRM_MANAGER', 'STUDENT'] }).expect(200);
    expect(res.body.data.roles.sort()).toEqual(['CRM_MANAGER', 'STUDENT']);
    const promoted = await mobileLogin(h, 'promote@example.com');
    await h.http().get('/api/v1/admin/users').set('authorization', bearer(promoted)).expect(200);

    const demote = await h.http().put(`/api/v1/admin/users/${root.id}/roles`).set('authorization', bearer(t)).send({ roles: ['ADMIN'] }).expect(409);
    expect(demote.body.code).toBe('CONFLICT');
    const audit = await h.prisma.auditLog.findFirstOrThrow({ where: { action: 'users.roles.update', entityId: user.id } });
    expect(audit.actorUserId).toBe(root.id);
  });

  it('audit logs are append-only at the database level', async () => {
    const row = await h.prisma.auditLog.findFirstOrThrow();
    await expect(h.prisma.auditLog.update({ where: { id: row.id }, data: { action: 'tampered' } })).rejects.toThrow(/append-only/);
  });
});

describe('Health', () => {
  it('reports readiness', async () => {
    const res = await h.http().get('/api/v1/health/ready').expect(200);
    expect(res.body.data.checks).toEqual({ database: true, redis: 'disabled' });
  });
});
