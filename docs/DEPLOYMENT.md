# Cozomia — Deployment Guide (Coolify)

Last updated: 2026-11-25 · Applies to: Phase 0 stack

> **Verification status:** the compose file, Dockerfiles and scripts are written and reviewed, and CI builds the images
> (`.github/workflows/ci.yml`). They have **not yet been deployed to a real Coolify server** — the development
> machine has no Docker. Treat the first staging deploy as the acceptance test for this guide and record any
> deviations here.

## 1. Topology

One Coolify **Docker Compose** resource built from this repository: `infrastructure/coolify/docker-compose.yml`.

| Service | Built from | Public? | Internal port | Volume | Health |
|---|---|---|---|---|---|
| `postgres` | `postgres:17-alpine` | no | 5432 | `postgres-data` | `pg_isready` |
| `redis` | `redis:8-alpine` (AOF, password, `noeviction`) | no | 6379 | `redis-data` | `redis-cli ping` |
| `migrate` | `api.Dockerfile` → `prisma migrate deploy` (one-shot) | no | — | — | excluded (`exclude_from_hc`) |
| `api` | `infrastructure/docker/api.Dockerfile` | **yes** `https://api.<domain>` | 4000 | `media-data` (uploads, `STORAGE_DRIVER=local`) | `GET /api/v1/health/ready` |
| `worker` | same image, `node dist/worker.js` | no | — | — | heartbeat file < 60 s old |
| `web` | `infrastructure/docker/web.Dockerfile` (Next standalone) | **yes** `https://<domain>` | 3000 | — | `GET /api/health` |
| `backup` | `infrastructure/docker/backup.Dockerfile` | no | — | — | last backup < 26 h |

Start order: `postgres` healthy → `migrate` completes → `redis` healthy → `api`, `worker` → `web` (after `api` is healthy).
Services address each other by service name (`postgres:5432`, `redis:6379`, `http://api:4000`); **never `localhost`**.
The host needs only Coolify/Docker — no Node.js, PostgreSQL or Redis installation.

## 2. First deployment, step by step

1. **DNS:** `A`/`AAAA` records for `cozomia.com`, `www.cozomia.com`, `api.cozomia.com` → Coolify server.
2. **Coolify → Projects → New resource → Docker Compose** (from your Git provider).
   - Branch: `main` (staging: a `staging` branch or a second resource).
   - Base directory: `/` · Docker Compose location: `/infrastructure/coolify/docker-compose.yml`.
3. **Domains** (Coolify → service settings):
   - `web` → `https://cozomia.com` (and `https://www.cozomia.com`, redirect to apex), port 3000.
   - `api` → `https://api.cozomia.com`, port 4000. WebSockets pass through Coolify's proxy (needed from Phase 2).
   - No domain for `postgres`, `redis`, `worker`, `migrate`, `backup`. Do **not** publish their ports.
4. **Environment variables** (Coolify → Environment Variables; mark secrets as such). Minimum set:

   | Variable | Example / how to generate |
   |---|---|
   | `APP_ENV` | `production` (or `staging`) |
   | `WEB_ORIGIN` | `https://cozomia.com` |
   | `API_PUBLIC_URL` | `https://api.cozomia.com` |
   | `COOKIE_DOMAIN` | `.cozomia.com` |
   | `TRUST_PROXY` | `1` (Coolify proxy in front of the API) |
   | `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | 32+ random chars |
   | `JWT_SECRET`, `INTERNAL_API_TOKEN` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
   | `HASH_PEPPER` | 16+ random chars (never change after go-live: pseudonymized hashes depend on it) |
   | `DATA_ENCRYPTION_KEY` | `openssl rand -base64 32` — encrypts TCKN and payment tokens; **back it up separately from the database** (losing it makes stored TCKNs unreadable) |
   | `PAYMENT_PROVIDER` | `disabled` until the iyzico merchant account is approved, then `iyzico` with `IYZICO_API_KEY`, `IYZICO_SECRET_KEY` (`IYZICO_BASE_URL` defaults to live) |
   | `SMTP_URL` | `smtps://user:pass@smtp.provider.com:465` |
   | `MAIL_FROM` | `Cozomia <no-reply@cozomia.com>` |
   | `BACKUP_*` | see §6 |
   | `STORAGE_DRIVER` | `local` (default; uploads on the `media-data` volume) or `s3` with `S3_*` and `S3_PUBLIC_BASE_URL` |

   `NEXT_PUBLIC_*` values are derived from `API_PUBLIC_URL`/`WEB_ORIGIN` and passed as **build args** — changing a public URL requires a rebuild, not just a restart.
5. **Deploy.** Watch the `migrate` logs: it must end with "All migrations have been successfully applied".
6. **Seed** (once): Coolify → `api` service → Execute command:
   ```
   sh -c "cd /repo/packages/database && SEED_ADMIN_EMAIL=you@cozomia.com node dist/seed.js"
   ```
   Then open `https://cozomia.com/sifremi-unuttum`, enter that e-mail and set the password from the e-mail link.
   The seed is idempotent and can be re-run after adding permissions.
7. **Smoke test:** `https://api.cozomia.com/api/v1/health/ready` → `{"status":"ok"}`; register a test account; log in to `/yonetim`.

## 3. Environments

| | Local | Staging | Production |
|---|---|---|---|
| How | `pnpm db:local` (no Docker) or `docker compose up -d`, then `pnpm dev` | Coolify resource from `staging` branch | Coolify resource from `main` |
| `APP_ENV` | `development` | `staging` | `production` |
| Redis | optional (jobs run in-process) | required | required |
| Mail | `MAIL_TRANSPORT=log` (link printed in API log) or Mailpit | real SMTP to test inboxes | real SMTP |
| `OPENAPI_ENABLED` | `true` | `true` | `false` |
| robots | `Disallow: /` | `Disallow: /` | allow (admin/portal disallowed) |

## 4. Migrations

- `migrate` runs on every deploy before `api`/`worker` start; a failed migration stops the deploy and the old containers keep running.
- Write backward-compatible migrations (expand → deploy → contract) so the previous image can still run against the new schema during rollback.
- Status from inside the api container: `cd /repo/packages/database && node node_modules/prisma/build/index.js migrate status`.

## 5. Operations

- **Logs:** structured JSON (pino) on stdout; Coolify shows them per service. Every response has `x-request-id`; errors include it as `requestId`.
- **Graceful shutdown:** `tini` as PID 1; API drains requests on SIGTERM; worker waits for running jobs (`stop_grace_period: 40s`).
- **Restart recovery:** app containers are stateless; Postgres/Redis use named volumes; BullMQ jobs persist in Redis (AOF); the outbox poller re-dispatches anything not delivered.
- **Scaling:** more `worker` replicas are safe (BullMQ + `SKIP LOCKED` outbox). More `api` replicas are safe for HTTP; from Phase 2 the Socket.IO Redis adapter is required (planned).

## 6. Backups & restore

The `backup` service runs `pg_dump -Fc` daily at `BACKUP_HOUR` (Istanbul time), encrypts it with [age](https://age-encryption.org) to `BACKUP_AGE_RECIPIENT`, uploads to `BACKUP_BUCKET` via rclone, keeps `BACKUP_RETENTION_DAYS` daily and 12 monthly copies.

1. Create a key pair **off the server**: `age-keygen -o cozomia-backup.key` → put the `age1…` public key in `BACKUP_AGE_RECIPIENT`; store the private key in the company password manager. Without it, backups cannot be restored.
2. Use a bucket with a **different provider/region** than primary storage. Set `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_PROVIDER` (`Cloudflare`, `AWS`, `Other`…).
3. Manual backup: execute `backup.sh once` in the `backup` container.
4. Restore (staging first): in a container with `pg_restore`, `rclone`, `age` and PG* variables pointing at the target DB:
   `AGE_IDENTITY_FILE=/path/key.txt infrastructure/scripts/restore.sh backup:<bucket>/daily/cozomia-<stamp>.dump.age`
5. Drill: restore the latest backup to staging **quarterly** and record the date in DEVELOPMENT-STATUS.md.

Uploaded media on the `media-data` volume (local storage driver) is synced to `BACKUP_BUCKET/media` by the same job. With `STORAGE_DRIVER=s3`, enable versioning/replication on the bucket instead. Redis is not a system of record.

## 7. Environment variable reference

See `.env.example` (authoritative, commented). The API validates its environment at boot and refuses to start with a list of missing/invalid variables; in `production`/`staging` it additionally requires `REDIS_URL` and SMTP.

## 7a. Payments go-live checklist (iyzico)

The adapter (`apps/api/src/modules/commerce/payments/iyzico.provider.ts`) talks to the iyzico REST API with IYZWSv2 auth. It has **not** been run against the sandbox yet (no credentials on the build machine). Before switching production to `PAYMENT_PROVIDER=iyzico`, run this matrix on staging with sandbox keys (`IYZICO_BASE_URL=https://sandbox-api.iyzipay.com`) and iyzico's test cards:

| # | Case | Expected |
|---|---|---|
| 1 | Successful card | Result page "Ödemeniz alındı"; order PAID; enrollment ACTIVE; events show `RETRIEVE_RESPONSE` with **signature valid** |
| 2 | Declined card (insufficient funds test card) | Attempt FAILED with the bank message; "Tekrar dene" opens a new attempt |
| 3 | Close the iyzico page | After `PAYMENT_ABANDON_MINUTES` the reconciler marks ABANDONED; order EXPIRED after `ORDER_HOLD_MINUTES`; listed under *Yarım kalan ödemeler* |
| 4 | 3-D Secure test card | Same as 1 after the 3DS step |
| 5 | Installments (2–9) | `paidPrice` may exceed `price`; order still PAID (price is verified, not paidPrice) |
| 6 | Partial refund of one item, then the rest | Refund rows SUCCEEDED; order PARTIALLY_REFUNDED → REFUNDED; enrollment REFUNDED |
| 7 | Replay the callback POST | No second enrollment, no extra events beyond CALLBACK/RETRIEVE |
| 8 | "Sağlayıcıdan doğrula" on an attempt | Same state as before (idempotent) |

If case 1 shows `VERIFICATION_FAILED … imza doğrulanamadı`, the response-signature field order differs from the documented one: fix `verify()` field lists, never disable the check (it fails closed — nothing is granted). Also confirm in the iyzico merchant panel that the callback URL host (`api.cozomia.com`) is allowed.

## 8. Local development quickstart

```
pnpm install
cp .env.example .env            # then fill JWT_SECRET, HASH_PEPPER, INTERNAL_API_TOKEN
pnpm db:local                   # terminal 1: embedded PostgreSQL on :54329 (or: docker compose up -d)
pnpm db:generate && pnpm --filter @cozomia/database build
pnpm db:deploy && SEED_ADMIN_EMAIL=you@example.com pnpm db:seed
pnpm build                      # builds packages, api and web
pnpm dev                        # api :4000 (Swagger at /api/docs), web :3000
```
Tests: `TEST_DATABASE_URL=postgresql://cozomia:cozomia@127.0.0.1:54329/cozomia_test pnpm test`.
