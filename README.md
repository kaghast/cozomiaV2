# Cozomia Platform

Integrated digital business platform for Cozomia — public website, CMS, CRM, LMS, e-commerce (iyzico), analytics, live chat and WhatsApp — built as an API-first modular monolith and deployed on Coolify.

| Path | What |
|---|---|
| `apps/api` | NestJS 12 API (`/api/v1`, Swagger at `/api/docs`) + worker entrypoint |
| `apps/web` | Next.js 16 — public site, student portal (`/hesabim`), admin panel (`/yonetim`) |
| `packages/database` | Prisma 7 schema, migrations, seed |
| `packages/shared` | permission catalog, roles, error codes, DTO types |
| `packages/validation` | Zod schemas shared by web forms and the API |
| `packages/ui` | design tokens + UI components |
| `infrastructure/` | Dockerfiles, Coolify compose, backup/restore scripts |
| `docs/` | PRD, architecture, database, security, API, deployment, roadmap, decisions, status |

**Status:** Phase 0 (foundation) done — see [docs/DEVELOPMENT-STATUS.md](docs/DEVELOPMENT-STATUS.md).

## Quick start

Requirements: Node.js 24+, pnpm 12.

```
pnpm install
cp .env.example .env     # fill JWT_SECRET, HASH_PEPPER, INTERNAL_API_TOKEN
pnpm db:local            # embedded PostgreSQL on :54329 (or: docker compose -f docker-compose.dev.yml up -d)
```

In a second terminal:

```
pnpm db:generate
pnpm -r --filter "!@cozomia/web" build
pnpm db:deploy
SEED_ADMIN_EMAIL=you@example.com pnpm db:seed
pnpm dev
```

Web: http://localhost:3000 · API: http://localhost:4000/api/docs. Without SMTP, e-mails (verification, password reset) are printed to the API log.

Tests need a disposable database: `TEST_DATABASE_URL=postgresql://cozomia:cozomia@127.0.0.1:54329/cozomia_test pnpm test`.

Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
