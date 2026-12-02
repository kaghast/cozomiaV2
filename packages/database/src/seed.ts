/**
 * Idempotent seed: permissions, system roles + default grants, default settings,
 * and (optionally) the first SUPER_ADMIN.
 *
 * The admin is created WITHOUT a password. Set it through "Şifremi unuttum" — the reset
 * e-mail goes to SEED_ADMIN_EMAIL. No credential ever lives in env files or the repo.
 *
 * Usage: DATABASE_URL=... SEED_ADMIN_EMAIL=you@example.com pnpm db:seed
 */
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  PERMISSION_KEYS,
  ROLE_LABELS,
  SYSTEM_ROLES,
  permissionModule,
} from '@cozomia/shared';
import { createPrismaClient, type DbClient } from './index.js';
import { seedAboutPage } from './seed-about.js';
import { seedContent } from './seed-content.js';
import { seedAcademy } from './seed-academy.js';
import { seedLabsPages } from './seed-labs.js';
import { seedNavigation } from './seed-navigation.js';

export { seedAboutPage, seedLabsPages };

const DEFAULT_SETTINGS: Record<string, unknown> = {
  'site.name': 'Cozomia',
  'site.defaultLocale': 'tr',
  'site.timezone': 'Europe/Istanbul',
  'site.currency': 'TRY',
  'privacy.policyVersion': '2026-01',
  'payments.abandonTimeoutMinutes': 30,
  /** Versions of the pre-information form and distance sales contract shown at checkout. */
  'commerce.legalVersions': { preInfo: '2026-11-taslak', distanceSales: '2026-11-taslak' },
};

export async function seed(db: DbClient, adminEmail?: string): Promise<void> {
  for (const key of PERMISSION_KEYS) {
    await db.permission.upsert({
      where: { key },
      create: { key, module: permissionModule(key), description: PERMISSIONS[key] },
      update: { module: permissionModule(key), description: PERMISSIONS[key] },
    });
  }
  const permissions = await db.permission.findMany({ select: { id: true, key: true } });
  const permissionId = new Map(permissions.map((p) => [p.key, p.id]));

  for (const roleKey of SYSTEM_ROLES) {
    const role = await db.role.upsert({
      where: { key: roleKey },
      create: { key: roleKey, name: ROLE_LABELS[roleKey], isSystem: true },
      update: { name: ROLE_LABELS[roleKey], isSystem: true },
    });
    // System role grants are reset to the catalog defaults on every seed run.
    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    const grants = DEFAULT_ROLE_PERMISSIONS[roleKey].map((k) => ({
      roleId: role.id,
      permissionId: permissionId.get(k)!,
    }));
    if (grants.length) await db.rolePermission.createMany({ data: grants });
  }

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.setting.upsert({ where: { key }, create: { key, value: value as never }, update: {} });
  }

  await seedContent(db);
  await seedNavigation(db);
  await seedLabsPages(db);
  await seedAboutPage(db);

  if (adminEmail) {
    const email = adminEmail.trim().toLowerCase();
    const superAdmin = await db.role.findUniqueOrThrow({ where: { key: 'SUPER_ADMIN' } });
    const existing = await db.user.findFirst({ where: { email, deletedAt: null } });
    const user =
      existing ??
      (await db.user.create({
        data: {
          email,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          profile: { create: { firstName: 'Cozomia', lastName: 'Yönetici' } },
        },
      }));
    await db.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: superAdmin.id } },
      create: { userId: user.id, roleId: superAdmin.id },
      update: {},
    });
    console.warn(
      `[seed] SUPER_ADMIN ${email} ready. Set the password via "Şifremi unuttum" (password reset).`,
    );
  }
}

const isDirectRun = process.argv[1]?.replace(/\\/g, '/').endsWith('/seed.js');
if (isDirectRun) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const db = createPrismaClient({ url, max: 2 });
  seed(db, process.env.SEED_ADMIN_EMAIL)
    // Academy programmes from the design files (ADR-040) — CLI seed only, not in the test seed.
    .then(() => seedAcademy(db))
    .then(() => console.warn('[seed] done'))
    .catch((err: unknown) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => void db.$disconnect());
}
