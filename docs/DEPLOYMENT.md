# Cozomia — Deployment Guide (Coolify)

Last updated: 2026-11-25 · Applies to: Phase 0 stack

> **Verification status:** the compose file, Dockerfiles and scripts are written and reviewed, and CI builds the images
> (`.github/workflows/ci.yml`). They have **not yet been deployed to a real Coolify server** — the development
> machine has no Docker. Treat the first staging deploy as the acceptance test for this guide and record any
> deviations here.

## 1. Topology

One Coolify **Docker Compose** resource built from this repository: `docker-compose.yml` at the repository root (Coolify's default location). Local development uses `docker-compose.dev.yml` — never point Coolify at it.

| Service | Built from | Public? | Internal port | Volume | Health |
|---|---|---|---|---|---|
| `postgres` | `postgres:17-alpine` | no | 5432 | `postgres-data` | `pg_isready` |
| `redis` | `redis:8-alpine` (AOF, password, `noeviction`) | no | 6379 | `redis-data` | `redis-cli ping` |
| `predeploy-backup` | `postgres:17-alpine` → `pg_dump` before migrations (one-shot) | no | — | `predeploy-backups` | excluded (`exclude_from_hc`) |
| `migrate` | `api.Dockerfile` → `prisma migrate deploy` (one-shot) | no | — | — | excluded (`exclude_from_hc`) |
| `api` | `infrastructure/docker/api.Dockerfile` | **yes** `https://api.<domain>` | 4000 | `media-data` (uploads, `STORAGE_DRIVER=local`) | `GET /api/v1/health/ready` |
| `worker` | same image, `node dist/worker.js` | no | — | — | heartbeat file < 60 s old |
| `web` | `infrastructure/docker/web.Dockerfile` (Next standalone) | **yes** `https://<domain>` | 3000 | — | `GET /api/health` |
| `backup` | `infrastructure/docker/backup.Dockerfile` | no | — | — | last backup < 26 h |

Start order: `postgres` healthy → `predeploy-backup` completes → `migrate` completes → `redis` healthy → `api`, `worker` → `web` (after `api` is healthy).
Services address each other by service name (`postgres:5432`, `redis:6379`, `http://api:4000`); **never `localhost`**.
The host needs only Coolify/Docker — no Node.js, PostgreSQL or Redis installation.

## 2. First deployment, step by step

1. **DNS:** `A`/`AAAA` records for `cozomia.com`, `www.cozomia.com`, `api.cozomia.com` → Coolify server.
2. **Coolify → Projects → New resource → Docker Compose** (from your Git provider).
   - Branch: `main` (staging: a `staging` branch or a second resource).
   - Base directory: `/` · Docker Compose location: `/docker-compose.yml` (the default).
   - If a deploy pulls `mailpit` or `minio`, the resource points at the wrong file — that is the development stack (the production stack has no such services).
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
   | `BACKUP_*` | see §6 — optional for the first deploy; without them the `backup` container stays up, logs a warning every hour and shows as unhealthy in `docker ps` (left out of Coolify's resource status, so the site is not shown as “Degraded”) |
   | `STORAGE_DRIVER` | `local` (default; uploads on the `media-data` volume) or `s3` with `S3_*` and `S3_PUBLIC_BASE_URL` |

   Required by the compose file (the deploy stops with “… is required” if one is missing): `WEB_ORIGIN`, `API_PUBLIC_URL`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET`, `HASH_PEPPER`, `INTERNAL_API_TOKEN`, `DATA_ENCRYPTION_KEY`, `SMTP_URL`. Everything else has a safe default (WhatsApp, İYS, web push and payments start disabled; staff 2FA starts on).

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
| How | `pnpm db:local` (no Docker) or `docker compose -f docker-compose.dev.yml up -d`, then `pnpm dev` | Coolify resource from `staging` branch | Coolify resource from `main` |
| `APP_ENV` | `development` | `staging` | `production` |
| Redis | optional (jobs run in-process) | required | required |
| Mail | `MAIL_TRANSPORT=log` (link printed in API log) or Mailpit | real SMTP to test inboxes | real SMTP |
| `OPENAPI_ENABLED` | `true` | `true` | `false` |
| robots | `Disallow: /` | `Disallow: /` | allow (admin/portal disallowed) |

## 4. Migrations

- `predeploy-backup` dumps the live database first (§9); `migrate` runs only after that dump succeeded, before `api`/`worker` start. A failed dump or migration stops the deploy and the old containers keep running.
- Only `prisma migrate deploy` runs on a server: never `migrate reset`, `migrate dev` or `db push`. The seed never runs automatically.
- Write backward-compatible migrations (expand → deploy → contract) so the previous image can still run against the new schema during rollback.
- Status from inside the api container: `cd /repo/packages/database && node node_modules/prisma/build/index.js migrate status`.

## 5. Operations

Incident and maintenance procedures: [RUNBOOKS.md](RUNBOOKS.md).


- **Logs:** structured JSON (pino) on stdout; Coolify shows them per service. Every response has `x-request-id`; errors include it as `requestId`.
- **Graceful shutdown:** `tini` as PID 1; API drains requests on SIGTERM; worker waits for running jobs (`stop_grace_period: 40s`).
- **Restart recovery:** app containers are stateless; Postgres/Redis use named volumes; BullMQ jobs persist in Redis (AOF); the outbox poller re-dispatches anything not delivered.
- **Scaling:** more `worker` replicas are safe (BullMQ + `SKIP LOCKED` outbox). More `api` replicas are safe for HTTP; from Phase 2 the Socket.IO Redis adapter is required (planned).

## 6. Backups & restore

Until `BACKUP_AGE_RECIPIENT`, `BACKUP_BUCKET` and `BACKUP_S3_*` are set, **no backups are taken**: the container only logs a warning and reports unhealthy (in `docker ps`; it is excluded from Coolify's resource status). Configure it before real data goes in.

The `backup` service runs `pg_dump -Fc` daily at `BACKUP_HOUR` (Istanbul time), encrypts it with [age](https://age-encryption.org) to `BACKUP_AGE_RECIPIENT`, uploads to `BACKUP_BUCKET` via rclone, keeps `BACKUP_RETENTION_DAYS` daily and 12 monthly copies.

1. Create a key pair **off the server**: `age-keygen -o cozomia-backup.key` → put the `age1…` public key in `BACKUP_AGE_RECIPIENT`; store the private key in the company password manager. Without it, backups cannot be restored.
2. Use a bucket with a **different provider/region** than primary storage. Set `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_PROVIDER` (`Cloudflare`, `AWS`, `Other`…).
3. Manual backup: execute `backup.sh once` in the `backup` container.
4. Restore (staging first): in the `backup` container (it has `pg_restore`, `rclone`, `age`, and `restore.sh` on the PATH), with PG* variables pointing at the target DB:
   `AGE_IDENTITY_FILE=/tmp/key.txt restore.sh backup:<bucket>/daily/cozomia-<stamp>.dump.age` — full procedure in [RUNBOOKS.md R6](RUNBOOKS.md#r6-restore-from-backup).
5. Drill: CI runs `restore-drill.sh` on every push (throwaway key, encrypted dump, restore into a fresh database, every table's row count compared). In addition, restore the real latest backup to staging **quarterly** and record the date in DEVELOPMENT-STATUS.md.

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

## 7b. WhatsApp go-live checklist (Meta Cloud API)

Prerequisites (EXTERNAL-DEPENDENCIES D-07): verified Meta Business, a WhatsApp Business Account, a phone number not used in the WhatsApp app, a System User with a permanent token (`whatsapp_business_messaging`, `whatsapp_business_management`), the app's App Secret.

1. Set `WHATSAPP_PROVIDER=cloud`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_APP_SECRET`, a random `WHATSAPP_VERIFY_TOKEN`, optionally `WHATSAPP_DISPLAY_PHONE`; redeploy api + worker.
2. In the Meta app → WhatsApp → Configuration: callback URL `https://api.cozomia.com/api/v1/webhooks/whatsapp`, the same verify token, subscribe to the **messages** field. Meta calls the GET handshake; it must succeed.
3. Create templates in WhatsApp Manager (Turkish, UTILITY for service follow-ups, MARKETING only with consent), wait for approval, then *İletişim ayarları → WhatsApp → Meta'dan senkronize et*.
4. Test from a personal phone: message the number → thread in the inbox (contact matched/created); reply → delivered/read ticks; wait > 24 h or use a test thread → free text refused, template accepted; send “DUR” → WhatsApp consent withdrawn; a FAILED message shows Meta's reason.

## 7c. İYS go-live

Requires İYS brand registration and API credentials (D-14, legal R-05). Set `IYS_PROVIDER=iys`, `IYS_USERNAME`, `IYS_PASSWORD`, `IYS_CODE`, `IYS_BRAND_CODE` (`IYS_BASE_URL` defaults to production; use İYS's test URL on staging first). The worker registers every e-mail/SMS/WhatsApp consent within five minutes, including the history recorded before; check *İletişim ayarları → İYS* for failures. Confirm the source-code mappings with legal before go-live (DEVELOPMENT-STATUS D44).

## 7d. Web push

Generate keys once (`pnpm --filter @cozomia/api vapid`) and set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (optionally `VAPID_SUBJECT`). Rotating the keys invalidates all browser subscriptions; users re-enable push on *Hesabım → Bildirimler*.

## 7d-2. Sign in with Google (ADR-053)

The "Google ile giriş yap / kayıt ol" buttons appear only when the API has both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

1. [Google Cloud Console](https://console.cloud.google.com/) → create (or pick) a project → **APIs & Services → OAuth consent screen**: user type *External*, app name *Cozomia*, support e-mail, logo, the domain `cozomia.com`, links to the privacy notice (`https://cozomia.com/kvkk-aydinlatma-metni`). Scopes: `openid`, `email`, `profile` only (no verification review needed). **Publish** the app (while it is in *Testing*, only listed test users can sign in).
2. **Credentials → Create credentials → OAuth client ID** → *Web application*.
   - Authorized JavaScript origins: `https://cozomia.com`
   - Authorized redirect URIs: `https://api.cozomia.com/api/v1/auth/oauth/google/callback` (for local development add `http://localhost:4000/api/v1/auth/oauth/google/callback`)
3. Put the client ID and secret into Coolify as `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (runtime only — they are not build-time values) and redeploy. `API_PUBLIC_URL` must be the public API address: the redirect URI is built from it and must match Google's list exactly.
4. Test: */giris → Google ile giriş yap* with a new Google account (lands on *Hesabım*, account created and verified), then with an address that already has a password account (linked; the password keeps working).

## 7d-3. Google Analytics 4 (ADR-054)

1. In Google Analytics, open property **559459397** → *Admin → Data streams*. If there is no web stream yet, add one for `https://cozomia.com`. Copy its **Measurement ID** (`G-…`).
2. In the same stream, open *Enhanced measurement* and turn **off** "Page changes based on browser history events". The site sends its own page view on every navigation; leaving it on would count page views twice.
3. In Coolify, set `GA_MEASUREMENT_ID=G-…`. It is a **build-time** value (it is passed as a build argument), so redeploy afterwards.
4. Check: open the site in a private window. Before you accept cookies, the browser's network tab shows no request to Google. After you accept analytics, *Reports → Realtime* in GA shows the visit.
5. Update the cookie policy and the privacy notice in the CMS so they name Google Analytics, its cookies (`_ga`, `_ga_<id>`, up to 2 years) and that data goes abroad. Have counsel confirm the wording.

## 7e. Staff 2FA and KVKK operations (Phase 6A)

- **2FA:** `STAFF_MFA_REQUIRED` is on by default in production and staging. After the first deploy, every staff member is sent to *Hesabım → Güvenlik* on their first visit to the admin and enrols with an authenticator app; ask them to store the recovery codes. Make sure `DATA_ENCRYPTION_KEY` is set before anyone enrols — the TOTP secrets are encrypted with it, and losing or changing the key without re-encryption means everyone must enrol again (an administrator resets a user's 2FA on the user page). Keep at least two super admins with 2FA so one can reset the other.
- **KVKK requests:** give the data-protection contact a role with `privacy.manage` (CRM Yöneticisi has it). Requests arrive in *Yönetim → KVKK başvuruları* with a 30-day deadline; requests received by e-mail, letter or KEP are logged there after checking the person's identity. Erasure runs the anonymization (irreversible); export files are kept for 7 days in private storage.
- **Retention:** the worker sweeps every 6 hours with the `RETENTION_*` periods (defaults: chats and CRM activities 3 years, notifications 1 year, 50 restore points per page). Confirm the periods with counsel together with the privacy policy; analytics keeps its own `ANALYTICS_RETENTION_DAYS`.

## 8. Local development quickstart

```
pnpm install
cp .env.example .env            # then fill JWT_SECRET, HASH_PEPPER, INTERNAL_API_TOKEN
pnpm db:local                   # terminal 1: embedded PostgreSQL on :54329 (or: docker compose -f docker-compose.dev.yml up -d)
pnpm db:generate && pnpm --filter @cozomia/database build
pnpm db:deploy && SEED_ADMIN_EMAIL=you@example.com pnpm db:seed
pnpm build                      # builds packages, api and web
pnpm dev                        # api :4000 (Swagger at /api/docs), web :3000
```
Tests: `TEST_DATABASE_URL=postgresql://cozomia:cozomia@127.0.0.1:54329/cozomia_test pnpm test`.

## 9. Keeping server data across deploys and repository changes

Data lives only in the named volumes `postgres-data`, `redis-data`, `media-data` (and `predeploy-backups`). Containers are rebuilt on every deploy and hold nothing. Coolify names the volumes `<resource-uuid>_<key>`. The data therefore survives as long as **the same Coolify resource** keeps the **same volume keys**.

**Changing the Git repository** (e.g. `kaghast/cozomia` → `kaghast/cozomiaV2`), done on the existing resource:

1. Coolify → the Cozomia resource → **Configuration → General / Source**. Change the repository (and the GitHub App access if it is private) and keep the branch `main`. Do **not** create a new resource and do **not** delete the old one: deleting a resource with “delete volumes” wipes the data.
2. Keep every environment variable as it is. In particular, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` must match the initialized database, and `DATA_ENCRYPTION_KEY`, `HASH_PEPPER` and `JWT_SECRET` protect the stored data and sessions.
3. **Redeploy.** In the logs, `predeploy-backup` prints “pre-deploy backup written”, then `migrate` applies only the new migrations.
4. Check:
   - `https://api.<domain>/api/v1/health/ready` returns ok
   - log in to `/yonetim`
   - existing users, orders and media are present

**If a new resource was created anyway**, its volumes are empty. Stop it before it serves traffic, then do one of the following.

- **Copy the old volumes into the new ones (server shell; both stacks stopped):**
  ```
  docker volume ls | grep -E 'postgres-data|media-data|redis-data'
  docker run --rm -v <old-uuid>_postgres-data:/from -v <new-uuid>_postgres-data:/to alpine sh -c "cp -a /from/. /to/"
  ```
  Repeat for `media-data` and `redis-data`, then start the new resource.
- **Or restore the last pre-deploy dump** into the new database (below).

**Pre-deploy dumps:** `predeploy-latest.dump` and `predeploy-previous.dump` (pg_dump custom format; the time is in `predeploy-latest.txt`) are on the `predeploy-backups` volume. These dumps cover the database only; media is covered by the nightly backup (§6). To restore one:
```
docker run --rm --network <resource-network> -v <uuid>_predeploy-backups:/backups -e PGPASSWORD=<POSTGRES_PASSWORD> postgres:17-alpine \
  pg_restore --clean --if-exists --no-owner -h postgres -U cozomia -d cozomia /backups/predeploy-latest.dump
```
Stop `api`, `worker` and `web` during a restore, and take a fresh dump first.

**Never** do any of these on a server with data:
- change the postgres major version (17)
- rename a volume key
- run `docker compose down -v`
- delete a Coolify resource with its volumes

## 10. Moving pages from local to production

Pages designed in a local admin are moved with **export / import** (ADR-052):

1. Local: Yönetim → Sayfalar → open the page → save the draft → **Dışa aktar**. A `cozomia-sayfa-<slug>-<date>.json` file is downloaded; its images are inside it.
2. Production: Yönetim → Sayfalar → **İçe aktar** → choose that file.
   - New address: the page is created as a draft.
   - Existing address (e.g. `ana-sayfa`): confirm “Taslağı değiştir”. The production page's current draft is kept under Sürüm geçmişi and can be restored.
3. Check it with **Önizle**, then **Şimdi yayınla**.

Pages created by the seed (Hakkımızda, Labs landing pages, programme landings) reach production with the one-off seed command in §2 step 6 instead; the seed never overwrites a page that was edited in the admin.
