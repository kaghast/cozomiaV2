import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

/**
 * Environment contract for api + worker. Validated once at boot; the process refuses to
 * start with a descriptive error if anything required is missing or malformed.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    WEB_ORIGIN: z.url().default('http://localhost:3000'),
    API_PUBLIC_URL: z.url().default('http://localhost:4000'),
    /** Extra allowed CORS origins, comma separated. */
    CORS_ORIGINS: z.string().default(''),
    /** e.g. `.cozomia.com` in production; empty = host-only cookie (localhost). */
    COOKIE_DOMAIN: z.string().default(''),
    COOKIE_SECURE: bool.optional(),

    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),
    /** Optional. Without Redis, jobs run in-process (dev/test only — refused in production). */
    REDIS_URL: z.string().optional(),

    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_ISSUER: z.string().default('cozomia-api'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().default(15 * 60),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(14),
    SESSION_MAX_AGE_DAYS: z.coerce.number().int().default(60),
    /** Pepper for hashing IPs in logs/sessions (pseudonymization). */
    HASH_PEPPER: z.string().min(16),
    /** Shared secret proving a request comes from our own web server (forwarded client IP is trusted). */
    INTERNAL_API_TOKEN: z.string().min(32).optional(),

    MAIL_TRANSPORT: z.enum(['smtp', 'log', 'memory']).default('log'),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default('Cozomia <no-reply@cozomia.com>'),

    /** Where the web app's server can be reached from the API (on-demand ISR revalidation). */
    WEB_INTERNAL_URL: z.string().optional(),

    /** local = files on disk (single host; mount a volume) | s3 = any S3-compatible store. */
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('.local/storage'),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: bool.default(true),
    /** Public base URL for objects under public/ (CDN or bucket website). Required with s3. */
    S3_PUBLIC_BASE_URL: z.string().optional(),
    MEDIA_MAX_MB: z.coerce.number().int().min(1).max(100).default(15),

    /** Raw web analytics (sessions + events) are deleted after this many days (SECURITY.md §retention: 13 months). */
    ANALYTICS_RETENTION_DAYS: z.coerce.number().int().min(30).default(395),

    OPENAPI_ENABLED: bool.default(true),
    SEED_ADMIN_EMAIL: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV === 'production') {
      if (!env.REDIS_URL)
        ctx.addIssue({ code: 'custom', path: ['REDIS_URL'], message: 'required in production' });
      if (env.MAIL_TRANSPORT !== 'smtp')
        ctx.addIssue({ code: 'custom', path: ['MAIL_TRANSPORT'], message: 'must be smtp in production' });
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const k of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_BASE_URL'] as const)
        if (!env[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'required when STORAGE_DRIVER=s3' });
    }
    if (env.MAIL_TRANSPORT === 'smtp' && !env.SMTP_URL)
      ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'required when MAIL_TRANSPORT=smtp' });
  });

export type Env = z.output<typeof envSchema>;

export interface AppConfig extends Env {
  isProduction: boolean;
  cookieSecure: boolean;
  corsOrigins: string[];
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const env = parsed.data;
  const isProduction = env.APP_ENV === 'production' || env.APP_ENV === 'staging';
  return {
    ...env,
    isProduction,
    cookieSecure: env.COOKIE_SECURE ?? env.WEB_ORIGIN.startsWith('https://'),
    corsOrigins: [
      env.WEB_ORIGIN,
      ...env.CORS_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ],
  };
}

/** Injection token for the validated configuration. */
export const APP_CONFIG = Symbol('APP_CONFIG');
