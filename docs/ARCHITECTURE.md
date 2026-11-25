# Cozomia — System Architecture Proposal

Status: **Approved 2026-11-25** · Phase 0 implemented (see DECISIONS.md ADR-016…021 for refinements)
Last updated: 2026-11-25

## 1. Summary

A **modular monolith**, API-first, in a **pnpm + Turborepo monorepo**:

- `apps/web` — Next.js (App Router) app serving the public site, student/instructor portal and admin panel. A **client of the API**; holds no business rules.
- `apps/api` — NestJS application, the single owner of business logic, exposing `/api/v1` (REST + OpenAPI) and Socket.IO namespaces. Built once, run as **two processes**: `api` (HTTP + WebSocket) and `worker` (BullMQ processors + schedulers). See ADR-004.
- PostgreSQL (system of record), Redis (queues, cache, rate limiting, Socket.IO adapter, presence), S3-compatible object storage.

```mermaid
flowchart LR
  subgraph Clients
    B[Browser / PWA]
    M[Future mobile apps]
  end
  subgraph Coolify host
    P[Coolify proxy<br/>Traefik/Caddy · TLS]
    W[web<br/>Next.js SSR]
    A[api<br/>NestJS HTTP + Socket.IO]
    K[worker<br/>NestJS + BullMQ]
    PG[(postgres)]
    R[(redis)]
    BK[backup<br/>pg_dump → S3]
  end
  S3[(S3-compatible storage)]
  IYZ[iyzico]
  META[Meta WhatsApp Cloud API]
  MAIL[SMTP / email provider]
  VID[Video provider]

  B --> P
  M --> P
  P -->|cozomia.com| W
  P -->|api.cozomia.com| A
  W -->|server-side fetch, internal http://api:4000| A
  A --> PG
  A --> R
  K --> PG
  K --> R
  A --> S3
  K --> S3
  A <--> IYZ
  K --> IYZ
  META -->|webhook| A
  K --> META
  K --> MAIL
  A --> VID
  BK --> PG
  BK --> S3
```

## 2. Monorepo layout

```
cozomia/
├─ apps/
│  ├─ web/                     Next.js — public site, portal, admin
│  │  ├─ src/app/(public)/     SSR/ISR marketing + CMS-rendered pages
│  │  ├─ src/app/(portal)/     student + instructor (auth required)
│  │  ├─ src/app/(admin)/      admin panel (auth + permission required)
│  │  ├─ src/features/         UI per domain (forms, tables, hooks) — no business rules
│  │  ├─ src/lib/api/          typed API client (generated from OpenAPI)
│  │  └─ public/               manifest, icons, offline page
│  └─ api/                     NestJS — the business platform
│     ├─ src/main.ts           HTTP + Socket.IO entrypoint
│     ├─ src/worker.ts         BullMQ worker + schedulers entrypoint
│     ├─ src/modules/
│     │  ├─ identity/          auth, sessions, users, roles, permissions
│     │  ├─ cms/               pages, blocks, posts, media, navigation, seo, redirects
│     │  ├─ catalog/           programs, products, prices, coupons, projects
│     │  ├─ lms/               curriculum, lessons, live sessions, enrollment, progress, certificates
│     │  ├─ assessment/        templates, questions, attempts, scoring, reports
│     │  ├─ commerce/          cart, orders, payments, iyzico adapter, refunds, reconciliation
│     │  ├─ crm/               contacts, companies, leads, pipelines, activities, tasks, notes
│     │  ├─ analytics/         ingestion, sessions, realtime presence, rollups, funnels
│     │  ├─ communication/     conversations, live chat, invitations, WhatsApp adapter
│     │  ├─ notification/      templates, preferences, channels (in-app, email, push, WA)
│     │  ├─ privacy/           consents, DSAR export/correction/deletion, retention
│     │  └─ system/            settings, integrations, audit log, job logs, search
│     └─ src/common/           guards, interceptors, filters, pagination, events, config
├─ packages/
│  ├─ database/                Prisma schema, migrations, seed, generated client
│  ├─ shared/                  enums, constants, permission catalog, money/date utils
│  ├─ validation/              Zod schemas shared by web forms and API DTOs
│  ├─ ui/                      design tokens + shadcn-based component library
│  ├─ (api-client/)            deferred — see ADR-009; spec lives in docs/api/openapi.json
│  └─ config/                  tsconfig, eslint, prettier, tailwind presets
├─ infrastructure/
│  ├─ docker/                  Dockerfiles (web, api), entrypoint scripts
│  ├─ coolify/                 docker-compose.coolify.yml + env docs
│  └─ scripts/                 backup/restore, db utilities
├─ docs/
└─ docker-compose.yml          local development (postgres, redis, minio, mailpit)
```

Deviation from the suggested layout: no separate `apps/worker` codebase — the worker is a second entrypoint of `apps/api` deployed as its own container (ADR-004). `packages/api-client` is deferred (ADR-009).

## 3. Module boundaries inside the API

Rules (enforced by lint `no-restricted-imports` + code review):

1. A module exposes a **public service interface** (`*.facade.ts`) and **domain events**; other modules may only import those, never another module's repositories or Prisma models directly.
2. Cross-module side effects go through an **in-process domain event bus** (`@nestjs/event-emitter`) for synchronous-in-transaction reactions, and through **BullMQ jobs** for anything slow, external or retryable. Example: `PaymentSucceeded` → `lms.activateEnrollment` (same transaction via outbox) → `crm.recordActivity`, `notification.send` (queued).
3. **Transactional outbox**: events that must not be lost (payments, enrollments) are written to an `OutboxEvent` table in the same DB transaction and dispatched by the worker. This keeps "payment succeeded but CRM never heard" impossible.
4. Each module owns its tables. Shared reference data (users, contacts) is read through facades.

This layout lets a module be extracted to a service later without rewriting callers.

## 4. Request flow & API conventions

- Base path `/api/v1`; OpenAPI at `/api/docs` (disabled or auth-protected in production).
- Validation: Zod schemas from `packages/validation` used through a Nest pipe (`nestjs-zod`), so web forms and API share one source of truth and OpenAPI is generated from them.
- Response envelope: `{ data, meta? }` for success, RFC 9457 `application/problem+json` for errors with a stable `code` field.
- Pagination: cursor-based for feeds/timelines, offset for admin tables; `?sort=-createdAt&filter[status]=PUBLISHED`.
- Every handler declares `@RequirePermission('crm.read')` (or `@Public()`); a global guard denies by default.
- Resource-level checks (e.g. "instructor may grade only their programs") live in policy classes in the owning module, never only in the UI.

## 5. Authentication

Own implementation inside `identity` (ADR-005), because the API must serve web and native apps identically:

- Passwords: **Argon2id**.
- Access token: short-lived JWT (15 min) with `sub`, `sid`, role ids; permissions resolved server-side and cached in Redis per session.
- Refresh token: opaque random token, stored **hashed** in `Session`, **rotated on each use**, reuse detection revokes the whole session family.
- Web: tokens held in `HttpOnly; Secure; SameSite=Lax` cookies scoped to the parent domain; Next.js server components forward the cookie to the API. CSRF: double-submit token on state-changing cookie-authenticated requests.
- Mobile: same endpoints, tokens returned in body (`X-Client: mobile`), stored in Keychain/Keystore.
- Email verification, password reset (single-use, hashed, 30 min), session list & revoke, optional Google OIDC (architecture now, enabled when credentials exist).

## 6. Realtime

Socket.IO on the API with the **Redis adapter** (horizontal scaling ready). Namespaces:

| Namespace | Who | Purpose |
|---|---|---|
| `/visitor` | site visitors (consented) | presence heartbeat, page changes, chat widget, invitations |
| `/agent` | operators with `chat.*` / `analytics.read` | live visitors feed, inbox, typing, assignment |
| `/user` | authenticated users | in-app notifications, live-session reminders |

Presence lives in Redis (TTL keys, sorted sets per page); durable data (messages, page views) goes to PostgreSQL.

> **Phase 2 state (ADR-028):** only `/agent` exists (live visitors feed). Visitor presence comes from HTTP heartbeats to `/collect`, not a `/visitor` socket; replicas poll the shared presence store instead of using the Redis adapter, which is added with chat in Phase 5.

## 7. Analytics pipeline

1. Browser loads the tracker **only after analytics consent** (strictly-necessary chat/session cookies excepted, documented in the cookie policy).
2. Events are sent via `navigator.sendBeacon` to `POST /api/v1/collect` (batched) and page changes via the `/visitor` socket.
3. API validates against an allow-listed event schema (no free-form form fields, no passwords, no card data), drops IP after GeoLite2 country/city lookup, enqueues.
4. Worker writes to a **monthly range-partitioned** `analytics_event` table and updates **rollup tables** (daily page/source/device stats, funnel step counts).
5. Dashboards read rollups + Redis presence; raw events are retained per the retention policy then dropped by partition.

This keeps analytics writes off the transactional hot path and allows a later move to ClickHouse/Timescale without changing the collector.

> **Phase 2 state (ADR-028):** events are sent with `fetch(keepalive)`; no IP is stored and GeoIP is not active yet (licence pending); tables are not partitioned and reports read raw tables (BRIN-indexed); rollups are deferred; raw data is removed by a retention sweep.

## 8. Payments (iyzico Checkout Form)

```mermaid
sequenceDiagram
  participant U as Browser
  participant W as web
  participant A as api
  participant I as iyzico
  participant K as worker
  U->>W: Checkout
  W->>A: POST /orders/{id}/payment-attempts
  A->>A: create PaymentAttempt(CREATED), idempotency key
  A->>I: CheckoutForm initialize (conversationId=attemptId, basketId=orderId)
  I-->>A: token, paymentPageUrl
  A->>A: attempt → REDIRECTED, outbox CRM "checkout_initialized"
  A-->>U: redirect to iyzico page
  U->>I: pays / abandons
  I->>A: POST callbackUrl (token)
  A->>I: CheckoutForm retrieve(token)
  A->>A: verify signature, amount, currency, basketId, conversationId
  A->>A: SELECT … FOR UPDATE attempt; transition once (idempotent)
  A->>A: SUCCEEDED → order PAID → enrollment ACTIVE (same tx + outbox)
  A-->>U: 303 → web /odeme/sonuc?order=… (shows server state)
  K->>I: reconcile REDIRECTED/PROCESSING attempts older than N min
  K->>A: → SUCCEEDED / FAILED / ABANDONED
```

Key rules: frontend redirect never grants access; retries create new attempts; every inbound/outbound call is stored as a `PaymentEvent`; "left the page" is `REDIRECTED`, becomes `ABANDONED` only after the configurable timeout **and** a reconciliation retrieve shows no payment. A late success can still move `ABANDONED → SUCCEEDED`.

## 9. Background jobs (BullMQ queues)

`notifications`, `email`, `push`, `whatsapp-outbound`, `analytics-ingest`, `analytics-rollup`, `payment-reconcile`, `outbox-dispatch`, `cms-scheduled-publish`, `lms-reminders`, `certificates`, `exports`, `privacy-dsar`, `retention-cleanup`, `media-processing`. Every job run is summarized in `BackgroundJobLog`; failed jobs are visible and retryable from **System → Background Jobs**.

## 10. Frontend architecture

- Next.js App Router, React Server Components for public pages (SSR + ISR with on-demand revalidation triggered by the API when content is published).
- Portal/admin are mostly client components using TanStack Query against the API; forms with React Hook Form + shared Zod schemas.
- `packages/ui`: design tokens (CSS variables, Tailwind v4 `@theme`) + shadcn/ui components restyled to the Cozomia identity. Public site and admin share tokens, not layouts.
- i18n: `next-intl`, Turkish default without prefix (`/egitimler`), English later under `/en`. Translatable DB content uses `*Translation` tables (ADR-008).
- PWA: Serwist service worker (precache shell, offline fallback page, runtime caching for public pages only — **never** private API responses), web manifest, Web Push via VAPID.
- Block renderer: each CMS block type has a Zod schema (shared) + a React component; unknown/invalid blocks render nothing in production and an error badge in preview.

## 11. Storage & media

`StorageService` abstraction over the AWS S3 SDK (works with MinIO, Cloudflare R2, Hetzner, AWS). Two buckets/prefixes: **public** (CMS images, served via CDN/public URL) and **private** (course materials, submissions, exports, certificates — served only via short-lived presigned URLs after a permission check). Uploads: presigned PUT with server-side MIME sniffing + size limits, image variants generated by the worker (`sharp`).

## 12. Observability

Structured JSON logs (`pino`) with request id / user id / job id correlation; `/health/live` and `/health/ready` (DB + Redis) endpoints; optional OpenTelemetry exporter and Sentry DSN via env. Audit log is a domain feature, not a log line.

## 13. Technology versions (checked on npm, 2026-11-25)

| Area | Package | Latest stable seen | Plan |
|---|---|---|---|
| Runtime | Node.js | 26.x (local), 24 LTS | Docker images on **Node 24 LTS**; verify 26 LTS status in Phase 0 |
| Package manager | pnpm | 12.23 | pin via `packageManager` + Corepack |
| Web | next / react | 16.4.6 / 19.3.1 | use |
| Styling | tailwindcss / shadcn | 4.3.5 / 4.23 | use |
| API | @nestjs/core, swagger | 12.6.1 / 12.1.2 | use |
| ORM | prisma / @prisma/client | **7.10.1 stable** (npm `latest` tag currently points at 8.0.0-rc) | pin **7.10.x**; do not use the RC |
| Language | typescript | 7.0.2 (native compiler), 6.0.3 | **6.0.x** for the API until TS 7 decorator-metadata parity with NestJS is verified (Phase 0 spike, ADR-013) |
| Validation | zod / nestjs-zod | 4.6.7 / 5.6.0 | use |
| Data fetching | @tanstack/react-query | 5.108 | use |
| Forms | react-hook-form | 7.92 | use |
| Realtime | socket.io / @socket.io/redis-adapter | 4.8.4 / 8.3.0 | use |
| Jobs | bullmq / @nestjs/bullmq | 6.7.10 / 12.0.2 | use |
| Redis client | ioredis | 6.1.0 | use |
| i18n | next-intl | 4.16.2 | use |
| PWA | @serwist/next (+ @serwist/turbopack) | 9.6.0 | use; verify Turbopack build in Phase 0 |
| Payments | iyzipay (official iyzico Node SDK) | 2.0.71 | use behind an adapter |
| Hashing | argon2 | 0.45.2 | use |
| Tests | vitest / @playwright/test | 5.1.1 / 1.65.1 | use |
| Build | turbo | 2.11 | use |
| Excel export | exceljs | 4.4.0 | use (streaming writer) |
| Storage | @aws-sdk/client-s3 | 3.x | use |

Exact versions are locked in Phase 0 after the compatibility spike.
