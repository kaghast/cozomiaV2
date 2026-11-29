import { COOKIES } from '@cozomia/shared';
import { createPrismaClient } from '@cozomia/database';
import { seed } from '@cozomia/database/seed';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import webpush from 'web-push';
import { createApp } from '../src/bootstrap.js';
import { loadConfig } from '../src/config/env.js';
import { JobsService } from '../src/common/jobs/jobs.service.js';
import { createLogger } from '../src/common/logging/logger.js';
import { MailService } from '../src/common/mail/mail.service.js';
import { PrismaService } from '../src/common/prisma/prisma.service.js';
import { PasswordService } from '../src/modules/identity/password.service.js';

export const PASSWORD = 'güvenliParola2026';
export const WA_APP_SECRET = 'test-whatsapp-app-secret';
export const WA_VERIFY_TOKEN = 'test-verify-token';
export const WA_PHONE_ID = '1000000001';

export interface Harness {
  app: INestApplication;
  http: () => ReturnType<typeof request>;
  prisma: PrismaService;
  mail: MailService;
  jobs: JobsService;
  close: () => Promise<void>;
}

export async function createHarness(overrides: Record<string, string> = {}): Promise<Harness> {
  process.env.AUTH_RATE_LIMIT ??= '1000';
  const url = process.env.TEST_DATABASE_URL!;
  const db = createPrismaClient({ url, max: 2 });
  await db.$executeRawUnsafe(
    `TRUNCATE users, roles, permissions, sessions, verification_tokens, outbox_events, background_job_logs, settings, pages, page_translations, page_blocks, posts, post_translations, taxonomies, media, media_variants, navigation_menus, navigation_items, redirects, form_definitions, form_submissions, companies, contacts, customer_tags, contact_tags, crm_notes, crm_tasks, pipelines, pipeline_stages, leads, lead_stage_history, crm_activities, visitors, visitor_sessions, analytics_events, collection_items, media_folders, programs, course_modules, lessons, lesson_prerequisites, lesson_materials, lesson_progress, live_sessions, attendances, announcements, program_instructors, assignments, submissions, assessment_templates, assessment_questions, assessment_options, assessments, assessment_attempts, assessment_answers, program_cohorts, products, prices, coupons, carts, cart_items, orders, order_items, payments, payment_attempts, refunds, refund_items, checkout_recovery_actions, enrollments, conversations, messages, canned_responses, notifications, notification_preferences, chat_invitation_rules, chat_invitations, whatsapp_templates, push_subscriptions, iys_syncs, user_mfa, mfa_recovery_codes, mfa_challenges, data_requests RESTART IDENTITY CASCADE`,
  );
  // audit_logs / consent_records are append-only (triggers); TRUNCATE bypasses row triggers.
  await db.$executeRawUnsafe(`TRUNCATE audit_logs, consent_records, content_revisions, payment_events, certificates`);
  await seed(db);
  await db.$disconnect();

  const vapid = webpush.generateVAPIDKeys();
  const config = loadConfig({
    APP_ENV: 'test',
    NODE_ENV: 'test',
    DATABASE_URL: url,
    DATABASE_POOL_MAX: '4',
    JWT_SECRET: 'test-secret-test-secret-test-secret-123',
    HASH_PEPPER: 'test-pepper-test-pepper',
    MAIL_TRANSPORT: 'memory',
    OPENAPI_ENABLED: 'false',
    LOG_LEVEL: 'fatal',
    WEB_ORIGIN: 'http://localhost:3000',
    STORAGE_LOCAL_DIR: process.env.TEST_STORAGE_DIR ?? '../../.local/test-storage',
    WHATSAPP_PROVIDER: 'fake',
    WHATSAPP_APP_SECRET: WA_APP_SECRET,
    WHATSAPP_VERIFY_TOKEN: WA_VERIFY_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID: WA_PHONE_ID,
    IYS_PROVIDER: 'fake',
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    ...overrides,
  });
  const app = await createApp(config, createLogger((process.env.TEST_LOG_LEVEL as 'fatal') ?? 'fatal'));
  await app.init();
  const server = app.getHttpServer();
  return {
    app,
    http: () => request(server),
    prisma: app.get(PrismaService),
    mail: app.get(MailService),
    jobs: app.get(JobsService),
    close: () => app.close(),
  };
}

/** Creates an ACTIVE, verified user directly (bypassing e-mail) with the given roles. */
export async function createUser(h: Harness, email: string, roles: string[] = ['STUDENT']) {
  const passwordHash = await h.app.get(PasswordService).hash(PASSWORD);
  return h.prisma.user.create({
    data: {
      email,
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      profile: { create: { firstName: 'Test', lastName: 'Kullanıcı' } },
      roles: { create: roles.map((key) => ({ role: { connect: { key } } })) },
    },
  });
}

export function cookiesFrom(res: { headers: Record<string, unknown> }): Record<string, string> {
  const raw = (res.headers['set-cookie'] as string[] | undefined) ?? [];
  const jar: Record<string, string> = {};
  for (const c of raw) {
    const [pair] = c.split(';');
    const idx = pair!.indexOf('=');
    jar[pair!.slice(0, idx)] = decodeURIComponent(pair!.slice(idx + 1));
  }
  return jar;
}

export function cookieHeader(jar: Record<string, string>): string {
  return Object.entries(jar)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('; ');
}

/** Logs in as a web client; returns the cookie jar and CSRF token. */
export async function webLogin(h: Harness, email: string, password = PASSWORD) {
  const res = await h.http().post('/api/v1/auth/login').send({ email, password }).expect(200);
  const jar = cookiesFrom(res);
  return { jar, csrf: jar[COOKIES.csrf]!, cookie: cookieHeader(jar) };
}

/** Logs in as a mobile client; returns bearer tokens. */
export async function mobileLogin(h: Harness, email: string, password = PASSWORD) {
  const res = await h.http().post('/api/v1/auth/login').set('x-client', 'mobile').send({ email, password }).expect(200);
  return res.body.data as { accessToken: string; refreshToken: string; userId: string };
}

export function tokenFromMail(h: Harness, to: string): string {
  const msg = [...h.mail.outbox].reverse().find((m) => m.to === to);
  if (!msg) throw new Error(`No mail sent to ${to}`);
  const match = msg.text.match(/token=([A-Za-z0-9_\-%]+)/);
  if (!match) throw new Error('No token in mail');
  return decodeURIComponent(match[1]!);
}
