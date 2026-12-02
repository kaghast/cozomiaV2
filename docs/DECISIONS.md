# Architecture Decision Records

Format: context → decision → consequences. The architecture proposal was approved by the project owner on 2026-11-25; ADR-001…015 are ACCEPTED unless noted. ADR-012 and ADR-015 still await the owner's provider choice.

### ADR-001 Modular monolith, API-first — ACCEPTED
Context: many domains, one small team, Coolify single-host deployment. Decision: one NestJS application with strict module boundaries, facades and domain events; web is an API client. Consequences: simple deploy/transactions now; modules extractable later.

### ADR-002 pnpm workspaces + Turborepo — ACCEPTED
Decision: pnpm monorepo with Turborepo for cached builds/tests and `turbo prune` for Docker images.

### ADR-003 PostgreSQL + Prisma 7.10.x (stable, not the 8.0 RC) — ACCEPTED
Context: npm `latest` tag for `prisma` currently points to `8.0.0-rc.35`. Decision: pin last stable 7.10.x; partitioning, partial indexes, tsvector and materialized views via SQL inside Prisma migrations. Re-evaluate Prisma 8 once GA.

### ADR-004 Worker as second entrypoint of the API codebase — ACCEPTED (deviates from suggested `apps/worker`)
Context: processors need the same domain services (payments, notifications, LMS). A separate app would force domain code into a shared package or duplicate it. Decision: `apps/api/src/worker.ts` boots a Nest application context with only processor/scheduler modules; deployed as a separate `worker` container from the same image. Consequences: no duplicated logic, independent scaling/restarts, one build.

### ADR-005 Own auth in NestJS (no third-party auth SaaS) — ACCEPTED
Context: web + native apps must share auth; KVKK prefers data staying in our infrastructure. Decision: Argon2id, short JWT access + rotating opaque refresh tokens in DB, cookie transport for web, body transport for mobile, Google OIDC optional. Consequences: more code to own and test; full control.

### ADR-006 Zod as the single validation source — ACCEPTED (amended in Phase 0)
Decision: schemas in `packages/validation`, used by React Hook Form and by the API, OpenAPI generated from them. Avoids class-validator/Zod duplication.
Amendment: `nestjs-zod` does not support NestJS 12 (peer `@nestjs/common ^10 || ^11`). The API uses a 40-line `ZodPipe` + `ApiZodBody/ApiZodQuery` (Zod 4 `z.toJSONSchema`) in `apps/api/src/common/http/zod.ts`.

### ADR-007 Unified `Program` entity with `kind`; separate sellable `Product` — ACCEPTED
Context: programs, workshops, short courses, corporate and individual programs share 90 % of fields and the whole curriculum/assessment model. Decision: one `programs` table with `kind`; `program_cohorts` model each run (dates, capacity); every sellable thing is a `Product` with `Price`s (program seats, digital products, services). Consequences: one curriculum builder, one enrollment flow; public site still shows separate "Eğitimler" and "Atölyeler" listings by filtering on `kind`.

### ADR-008 Translation tables for i18n content — ACCEPTED
Decision: `<entity>_translations(entity_id, locale, …)` with per-locale slugs; UI strings via `next-intl` message files. Turkish is the only active locale at launch.

### ADR-009 Generated typed API client — DEFERRED
Original decision: `packages/api-client` generated from OpenAPI. Phase 0 finding: OpenAPI currently documents request bodies/queries (from Zod) but not response bodies, so a generated client would type responses as `unknown`. Interim: response shapes are shared TypeScript types in `packages/shared/src/dto.ts`; the spec is committed at `docs/api/openapi.json` and CI fails if it is stale. Revisit once response schemas are declared (debt item).

### ADR-010 First-party analytics in PostgreSQL with partitions + rollups — ACCEPTED
Decision: no third-party analytics; monthly partitioned raw tables written by the worker, daily rollups, Redis for realtime presence. Consequences: KVKK-friendlier, no extra database to operate; migration path to ClickHouse if volume exceeds ~50 M events/month.

### ADR-011 iyzico via official Checkout Form + server-side verification, transactional outbox — ACCEPTED
Decision: `PaymentProvider` interface with an `IyzicoCheckoutFormProvider` (official `iyzipay` SDK); separate attempts; append-only events; reconciler job; outbox for enrollment/CRM/notification side effects.

### ADR-012 Video via a provider abstraction, not raw S3 — ACCEPTED (provider choice pending)
Context: serving MP4 from S3 gives no adaptive streaming, poor mobile UX and trivial downloading of paid content. Decision: `VideoProvider` interface; recommended default Bunny Stream (EU, low cost, token-signed URLs), alternatives Cloudflare Stream / Vimeo; S3 direct playback kept as fallback for small/free content.

### ADR-013 TypeScript 6.0.3 for the whole repo — ACCEPTED (spike done)
Spike result (2026-11-25): TS 7.0.2 emits `design:paramtypes` decorator metadata correctly, but `typescript-eslint` 8.x supports only `typescript <6.1`. Decision: pin `typescript@6.0.3` everywhere; revisit when typescript-eslint supports TS 7.

### ADR-014 Same-site subdomains with cookie auth — ACCEPTED
Decision: `cozomia.com` (web) + `api.cozomia.com` (api); cookies on `.cozomia.com`, `SameSite=Lax`, CSRF token. Alternative considered: Next.js proxying `/api` to the API (single origin) — rejected because it couples API availability to the web container and complicates WebSockets.

### ADR-015 Compose-embedded Postgres/Redis with backup sidecar — ACCEPTED
Alternative: Coolify-managed database resources (built-in backup UI). Decision: embed in the compose stack for a single deployable unit and identical staging/prod, plus an explicit encrypted backup sidecar. Owner may prefer Coolify-managed DBs; only `DATABASE_URL`/`REDIS_URL` change.

### ADR-016 ESM-only NestJS 12, Vitest + SWC for tests — ACCEPTED
NestJS 12 ships as ESM only, so the API is `"type": "module"` with `nodenext` resolution and `.js` import suffixes. Tests use Vitest with `unplugin-swc` because esbuild does not emit decorator metadata.

### ADR-017 Prisma 7 driver adapter — ACCEPTED
Prisma 7 uses the `prisma-client` generator and the `@prisma/adapter-pg` driver adapter (no Rust query engine binary), which simplifies Docker images. Connection URL lives in `prisma.config.ts`, not in the schema.

### ADR-018 Auth details settled in Phase 0 — ACCEPTED
- Access JWT is HS256 with `JWT_SECRET` (only the API issues and verifies tokens; asymmetric keys add no value yet).
- Registration always answers 202 (no account enumeration); the owner of an existing address gets an "account exists" e-mail.
- Login requires a verified e-mail (`EMAIL_NOT_VERIFIED`); a successful password reset also verifies the address. The first SUPER_ADMIN is seeded **without** a password and sets it through password reset.
- Refresh cookie path is `/` (not `/api/v1/auth`) so the web proxy can refresh during server-side navigation.
- Every authenticated request checks that the session family is still active, so logout/suspension/reuse-revocation take effect immediately rather than after access-token expiry (one indexed query per request).
- Roles/permissions are resolved server-side with a 30 s in-process cache.

### ADR-019 Trusted web→API calls via INTERNAL_API_TOKEN — ACCEPTED
All server-side requests from the web container share its IP, which would merge every visitor into one rate-limit bucket. The web server sends `x-internal-token` + `x-forwarded-for`; the API trusts the forwarded IP only when the token matches.

### ADR-020 Hand-written service worker instead of Serwist — ACCEPTED
`@serwist/next` 9.6.0 was published the same day (inside pnpm's minimum-release-age window) and targets webpack builds while Next 16 builds with Turbopack. Phase 0 needs only installability, an offline fallback and push display, so `public/sw.js` (~50 lines) does exactly that and never caches API responses or private pages.

### ADR-021 Dependency supply-chain policy — ACCEPTED
pnpm 12's `minimumReleaseAge` is kept on: versions published in the last 24 h are not installed (e.g. NestJS 12.6.0 instead of 12.6.1 on 2026-11-25). Install scripts run only for packages listed in `allowBuilds` (prisma, argon2, @swc/core, msgpackr-extract, @parcel/watcher, embedded-postgres); `@scarf/scarf` telemetry is denied.

### ADR-022 Draft working copy + immutable published revisions — ACCEPTED (Phase 1)
Editors always edit a working copy (translation row + blocks). Publishing writes an append-only `content_revisions` snapshot; the public API serves only the revision referenced by `published_revision_id` (or a due scheduled revision, promoted lazily on read and by a 1-minute timer). One mechanism gives drafts of live pages, scheduling, revision history, restore (which first saves the current working copy as a restore point), and a live slug (`published_slug`, unique per locale) independent of the draft slug. Slug changes on publish create automatic 301 redirects.

### ADR-023 Storage drivers and API-proxied uploads — ACCEPTED (Phase 1)
No object-storage provider is chosen yet, so `StorageService` supports `local` (disk + Docker volume, served by the API with immutable caching) and `s3` (any S3-compatible store, public base URL/CDN). Uploads go through the API (≤ MEDIA_MAX_MB, in memory) instead of presigned PUTs so every file is content-validated and re-encoded before it is stored. Large video goes to the video provider (ADR-012). The S3 driver is implemented but not yet exercised against a real bucket.

### ADR-024 Blocks: varchar type + shared Zod schema + editor descriptors — ACCEPTED (Phase 1)
`page_blocks.type` is a varchar validated by `BLOCK_SCHEMAS` (not a DB enum), so adding a block needs no migration. The admin form for every block is generated from `BLOCK_DESCRIPTORS`; API field errors (`blocks.2.data.items.0.title`) map back onto the generated fields. Blocks are re-validated at publish time.

### ADR-025 Caching model for the public site — ACCEPTED (Phase 1)
CMS reads use `fetch(..., { next: { tags: ['cms'], revalidate: 300 } })`; the API triggers `revalidateTag('cms', { expire: 0 })` through a queued job after any content change. CMS pages and posts are ISR (generated on first request). The home page and sitemap render per request (`connection()`) because the API is unreachable during `next build` in Docker; their data still comes from the tagged cache. Segment config values must be literals.

### ADR-026 FAQ and testimonials inline in blocks for 1A — ACCEPTED
1A stores FAQ/testimonial items inside their blocks (fully editable and rendered; FAQ emits FAQPage JSON-LD). Reusable entity collections (FAQ, testimonials, events, projects, services) shared across pages are Phase 1B.

### ADR-027 CSP nonces deferred — ACCEPTED
A nonce-based CSP needs a per-request nonce, which forces dynamic rendering of every page and defeats ISR; Next's inline RSC payload scripts need nonces or 'unsafe-inline'. The site ships the other security headers now; a hash-based or nonce-with-PPR approach is evaluated in Phase 1B/6. Risk is limited because all CMS content renders through allow-lists (no raw HTML anywhere).
*Revised in Phase 1B:* a CSP **is** now sent (next.config.ts) — `script-src 'self' 'unsafe-inline'` (no nonces, for the reason above) but every origin is pinned: `default-src 'self'`, connections only to the API (+ its WebSocket), frames only `youtube-nocookie.com`/`player.vimeo.com`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`, `upgrade-insecure-requests` on HTTPS. Nonces stay deferred to Phase 6 (needs PPR or dynamic rendering).

### ADR-028 Phase 2 analytics storage, realtime presence and retention — ACCEPTED (refines ADR-010)
Decision:
- **No table partitions yet.** Prisma Migrate cannot model declarative partitions without permanent drift. `analytics_events`, `visitor_sessions` and `crm_activities` get BRIN indexes on their time column (declared in the schema with `type: Brin`) plus B-tree indexes for the hot filters. Revisit when `analytics_events` exceeds ~20 M rows or the retention sweep takes minutes: then switch to partitions managed by raw SQL migrations (or pg_partman) and drop whole partitions.
- **Reports query raw tables; no rollup tables yet.** Ranges are capped at 400 days, which is inside the raw retention window, so rollups only matter for performance (none needed at launch volume) and for trends older than 13 months. Add daily rollups (`analytics_daily_rollups`) **before the first data reaches 13 months** if multi-year trends are wanted, or when a report's p95 exceeds 1 s.
- **Retention:** a batched sweep (worker; api only in inline-jobs dev mode) deletes sessions/events older than `ANALYTICS_RETENTION_DAYS` (default 395 ≈ 13 months, matching the visitor cookie lifetime; to be confirmed by counsel, SECURITY.md §retention) and anonymous visitors not seen since. CRM-linked visitor rows stay (no personal data in them).
- **Presence over HTTP heartbeats, not a `/visitor` socket.** The tracker already posts to `/collect`; a 30 s `heartbeat` event (never stored) keeps a visitor live for 90 s. This avoids holding a WebSocket per visitor until the chat widget (Phase 5) needs one.
- **`/agent` fan-out by polling the shared store.** Each api replica, while it has watchers, reads presence (Redis hash + sorted set) every 2 s and pushes a snapshot only when it changed. No Socket.IO Redis adapter yet; it arrives with chat in Phase 5, where per-event fan-out is needed. Sockets are re-authenticated every minute (logout/suspension/expiry disconnects; the client refreshes and reconnects). Contact names appear in the feed only for viewers with `crm.read`.
- **Funnels from conversion markers.** The browser sends `form_submit` / `sign_up` markers after a successful submission; they feed funnels only (the CRM timeline keeps the server-side `FORM_SUBMITTED` / `ACCOUNT_REGISTERED` activities). Steps are counted as "reached", not strictly ordered.
Consequences: simpler operations now; the documented triggers above say when to add partitions, rollups and the adapter. GeoIP waits for the MaxMind licence (EXTERNAL-DEPENDENCIES D-11); until then no location data is collected at all.

### ADR-029 Phase 3 commerce implementation choices — ACCEPTED (refines ADR-007, ADR-011)
- **iyzico over REST, not the `iyzipay` SDK.** The SDK is callback-based CommonJS and lightly maintained; the wire protocol (IYZWSv2 HMAC auth, JSON) is small. The adapter sits behind `PaymentProvider`, with a `FakePaymentProvider` (dev/test page with success/decline/abandon) and a `disabled` mode for production before merchant approval.
- **Fail closed on verification.** A success is applied only if the retrieve response matches the order (basket id, conversation id = attempt id, price, currency) and the response signature is valid or absent. A mismatch flags the order for staff (`attention_reason`) and grants nothing.
- **Late success is honoured.** ABANDONED/CANCELLED/FAILED attempts can still become SUCCEEDED; an expired or cancelled order then becomes PAID. If that overbooks a cohort or duplicates a payment, the order is flagged instead of silently refused or refunded.
- **Seat holds** are unpaid, unexpired orders (default 30 min). Checkout locks the affected cohort rows (`FOR UPDATE`) while counting enrollments + holds; a new checkout from the same cart cancels the previous unpaid order.
- **Prices are tax-inclusive** (Turkish consumer pricing). KDV per line = total × rate / (10000 + rate), rounded per line; discounts are allocated pro rata in kuruş with largest-remainder rounding. Prices are immutable once created; changes are new rows (orders keep snapshots).
- **Personal data:** TCKN and provider tokens are AES-256-GCM encrypted (`DATA_ENCRYPTION_KEY`); admin views show a masked TCKN, revealing it needs `payments.refund` and is audited; payment event payloads are redacted.
- **Invoices:** `InvoiceProvider` with a manual implementation until the e-Arşiv integrator is chosen (EXTERNAL-DEPENDENCIES D-13).
- **Programs are minimal** (single-language, plain-text description) — the LMS phase extends the same table with curriculum, instructors and translations.
- **DB sessions pinned to UTC** (`-c TimeZone=UTC` on every pool connection). The Prisma pg adapter sends timestamps without a zone; a server whose default zone is local shifted every stored instant and broke comparisons with SQL `now()` (found by the coupon-limit test).

### ADR-030 CMS collections in one typed table — ACCEPTED (Phase 1B, refines DATABASE §4)
Context: DATABASE.md planned separate tables for FAQ, testimonials, events, projects and services (+ translations). They share 80 % of their shape (title, slug, summary, cover, status, order) and differ only in a few fields.
Decision: one `collection_items` table with `kind`, common columns, an `starts_at` column for events, and kind-specific fields in `data` validated by a Zod schema per kind (`packages/validation/src/collections.ts`) — the same pattern as page blocks (ADR-024). The admin form is generated from per-kind field descriptors with the block editor's field renderer. Kinds with their own page (EVENT, PROJECT) require a slug unique per kind. Publishing needs `content.publish`. No revisions or scheduling for collection items (pages and posts keep them); single-language like programs (D24).
Consequences: adding a kind = schema + descriptor + renderer, no migration; querying by a kind-specific field needs JSONB operators (acceptable at this volume).

### ADR-031 Phase 4A learning delivery choices — ACCEPTED (refines DATABASE §6, ADR-012)
- **Private course files are not media-library items.** They live under `private/lms/{program}/{material}/…`, are never publicly addressable, and are streamed by `GET /learn/materials/:id/file` after the same lock check as the lesson (enrollment live, lesson published and open, prerequisites met). Content is sniffed by magic bytes; responses are `Cache-Control: private, no-store`.
- **Video until a provider is chosen (ADR-012):** YouTube (unlisted) / Vimeo (domain-restricted) embeds via the existing click-to-load embed. This is *not* protected video; the adapter slot is the `VIDEO` material kind.
- **Lesson access rule order:** published → availability (latest of module/lesson fixed dates and "N days after enrollment") → prerequisites. Staff who can manage the program bypass locks; free PREVIEW lessons are open without an account.
- **Progress** = completed required published lessons ÷ required published lessons; at 100 % the enrollment becomes COMPLETED. COMPLETED learners keep access and still receive live-session reminders and announcements (found by tests: they had been dropped).
- **Meeting links** are encrypted at rest and revealed only from 30 minutes before the start until the end, and never put into ICS files (calendars are shared and synced to third parties).
- **Reminders** are claimed per session with a conditional update (`reminder*SentAt IS NULL`), so several workers never double-send; rescheduling re-arms them.
- **Instructor scope:** `program_instructors` rows; `lms.teach` alone grants nothing outside assigned programs.

### ADR-032 Phase 4B assessment and certificate choices — ACCEPTED (refines DATABASE §6–7)
- **Scoring:** single/true-false exact; multiple choice all-or-nothing (no partial credit — predictable, explainable to learners); short answers auto-scored against accepted answers (Turkish-aware, case/space-insensitive) and otherwise sent to staff rather than marked wrong; long answers always staff-graded; rating/Likert never scored. An attempt is GRADED when nothing needs a human, otherwise SUBMITTED until staff finish.
- **Template versioning:** a template becomes immutable once any attempt exists; editing creates version n+1 (same `root_id`), and assessments keep the version they used, so historical reports stay correct. The library shows the newest version per family.
- **Pre/post comparison** uses the learner's first graded pre-test and best graded post-test; outcome comparison averages per-question success by `outcome_tag` (or `pair_key`). Satisfaction surveys are a separate purpose: no pass mark, optionally anonymous, never part of learning scores or certificate rules.
- **Time limits** are enforced server-side: answers after the deadline (+30 s grace) are refused and the attempt is auto-submitted; resuming an expired attempt submits it.
- **Certificates** are issued automatically by re-evaluating the program rule after progress changes, grading and attendance; staff can issue manually or revoke (rows are never deleted — DB trigger). Serial `CZ-XXXX-XXXX` (no ambiguous characters) with a public verification page that shows name, program, date and validity. PDFs are rendered on demand with pdf-lib and an embedded OFL font (Geist) because the standard PDF fonts lack Turkish glyphs.

### ADR-033 Public site design from `_html/` — ACCEPTED (replaces the provisional tokens)
- **Tokens:** brand ink `#2C2C2C`, brand red `#B22B25` (accent/focus), warm neutrals; Inter Tight (display) / Inter (body) / JetBrains Mono (labels), self-hosted with `next/font` (CSP `font-src 'self'`). The official logo and favicon come from `_html/assets/img`. Admin keeps its compact radii; only colours/fonts are shared.
- **Site stylesheet:** `apps/web/src/styles/site.css` ports `_html/assets/css/style.css` with a `cz-` prefix inside `@layer components` (no clashes with Tailwind; utilities still win). The 12-column grid uses Tailwind (`col-span-*`, md 768 / lg 1024 as in the design). Loaded only by the public layout.
- **Navigation:** the primary header is sticky and never hides. All menus are CMS-managed (Yönetim → Menüler): `HEADER` (primary), `HEADER_CTA` (header buttons, last one red), `EDUCATION` (secondary education navigation; falls back to published programmes when empty), `FOOTER`. Menu keys are strings, so no migration.
- **Secondary navigation:** a sticky bar under the header on `/egitimler` and pages linked from the EDUCATION menu; programme pages render their own bar with the sections that actually exist (genel bakış, program, dönemler, görüşler, kayıt, SSS) plus a “Kayıt ol” button, with scroll-spy.
- **Sections stay CMS-driven:** every section-type block gained optional section chrome (label → auto-numbered head, background plain/wash/dark, in-page anchor); new blocks METHOD, STEPS, FEATURE_LIST, MARQUEE, PROGRAM_SPOTLIGHT; FEATURE_CARDS became a bento grid (icon, tag, big number, tone, width); HERO gained the brand “orbit” illustration and stats. Headings support `*accent*` and `|` line breaks (plain text, no HTML). Old block data stays valid (all new fields optional/defaulted).
- **Programme pages** are built from data: catalogue fields, a new public curriculum outline (published lesson titles/types/durations only — no content), cohorts, and CMS collections whose group equals the programme slug (FAQ, testimonials).
- Not ported on purpose: the custom cursor follower and magnetic buttons (motion without content value); scroll reveal and card light are kept and respect `prefers-reduced-motion`.

### ADR-034 Phase 5A live chat, inbox and notification center — ACCEPTED (refines DATABASE §11–12, ARCHITECTURE §6)
- **Split:** Phase 5A = web chat, unified inbox, canned responses, notification center (in-app + e-mail); Phase 5B = WhatsApp Cloud API, proactive invitations, web push, İYS hook.
- **Customer identity:** a conversation belongs to a signed-in user, or to an anonymous visitor holding a random token in an HttpOnly `cz_chat` cookie (180 days; native apps get it in the body with `X-Client: mobile` and send `X-Chat-Token`). Only its SHA-256 is stored. Chat is a service the visitor asks for, so it works without analytics consent; the analytics visitor id is attached only with consent. When nobody is online (or the setting requires it) an e-mail is mandatory so the reply can reach the visitor.
- **CRM:** a chat with an e-mail matches or creates a contact (lead source “Canlı destek”) and records `CHAT_STARTED`; agents can link/create later.
- **Status flow:** customer message → OPEN (needs an agent), agent reply → PENDING (waiting for the customer) and auto-assigns an unassigned thread; CLOSED shows a customer-visible line and is reopened by a new customer message. Internal notes (`NOTE`) and staff system lines never reach the customer; all text is rendered as text.
- **Simplified tables:** no `conversation_participants`; read state is `agent_read_at` / `customer_read_at` on the conversation. `chat_invitation_*`, `whatsapp_*`, `external_message_mappings`, `notification_templates`, `notification_deliveries` arrive with 5B (e-mail templates stay in code; delivery is the existing mail job with retries).
- **Realtime:** namespaces `/chat` (customer, joins only its conversation room), `/inbox` (`chat.handle`; presence of this room = “online” in the widget) and `/user` (bell). Socket.IO uses the Redis adapter when Redis is configured (rooms span replicas); the worker pushes through the Redis emitter. The HTTP throttler skips socket events (typing); chat messages are posted over HTTP and rate-limited (start 5/min, messages 30/min per IP).
- **Offline replies:** if the customer isn't connected, signed-in users get a `CHAT_REPLY` notification (in-app + e-mail per preference); anonymous visitors who left an e-mail get at most one reply e-mail per conversation per 15 minutes (a reply they asked for, not marketing).
- **Notifications:** one `notify()` writes the in-app row, pushes it over `/user` and queues the e-mail copy, each per user preference (default on). Events: ORDER_PAID (e-mail locked on — contractual), LMS_ANNOUNCEMENT, LMS_SESSION, LMS_GRADED, CERTIFICATE_ISSUED, CHAT_REPLY, staff-only CHAT_NEW and CHAT_ASSIGNED. Marketing consent stays separate (`consent_records`). Existing LMS and order e-mails now go through it.

### ADR-035 Phase 5B WhatsApp, proactive invitations, web push, İYS — ACCEPTED (refines DATABASE §11–12, SECURITY §KVKK)
- **WhatsApp Cloud API** behind a provider interface like payments: `WHATSAPP_PROVIDER=cloud` (Meta Graph), `fake` (local adapter: sends are recorded, templates are samples; refused in production), `disabled` (default). One number per installation, configured by environment (System User token, phone number id, WABA id, App Secret, verify token) instead of `whatsapp_accounts` + `integration_secrets` rows; the table can come back if several numbers are needed.
- **Webhook:** `GET /webhooks/whatsapp` echoes `hub.challenge` for the verify token; `POST` checks `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the App Secret, timing-safe) and is processed in the request — Meta retries on non-2xx, so a failure is retried by Meta. Dedupe: `messages.external_id` is unique (the provider message id) instead of a separate `external_message_mappings` table. Statuses only move forward (sent → delivered → read; failed wins); read sets the conversation's `customer_read_at`.
- **Threads and CRM:** one conversation per customer number (`external_thread_id` = wa_id) in the unified inbox; a new customer message reopens it. The contact is matched by phone digits in any stored format, otherwise created (lead source “WhatsApp”); `WHATSAPP_STARTED` is recorded. Media is described (“[Görsel] caption”) with the media id in `meta`; files are not downloaded yet (D42).
- **24 h rule:** free-form replies only within 24 h of the customer's last message (409 `WHATSAPP_WINDOW_CLOSED`); otherwise and for business-initiated threads only approved templates, synced from Meta into `whatsapp_templates`. MARKETING templates require the contact's latest `COMMUNICATION_WHATSAPP` consent to be a grant (409 `CONSENT_REQUIRED`); “DUR/STOP” from the customer records a withdrawal (source WHATSAPP) and a system line.
- **Delivery:** agent messages are written QUEUED and sent by the `whatsapp.send` job (worker); transient errors (5xx, rate limits) retry with backoff, final ones mark the message FAILED with Meta's reason. Agents see statuses live (`message:status`).
- **Channel permissions:** `chat.handle` sees web chat, `whatsapp.handle` sees WhatsApp (`RequireAnyPermission` on generic inbox endpoints; agents join `agents:WEB_CHAT` / `agents:WHATSAPP` rooms). A conversation on a channel the agent can't handle answers 404.
- **Proactive invitations:** only for visitors who accepted analytics (pseudonymous visitor id) and only while an agent is online. Rules (pages with `*` prefix patterns, delay, minimum page views, returning visitors) are timed by the widget; the server decides and enforces the limits: per-rule daily cap, global cooldown after any invitation, one pending at a time, none while a conversation is open; unanswered invitations expire after 10 minutes. Agents can also invite a visitor from the live visitors screen (`/visitor` namespace, by visitor id; at most every 2 minutes). Accepting starts a new chat that opens with the invitation text and, for a personal invitation, is assigned to the inviting agent. Acceptance statistics per rule.
- **Web push:** VAPID keys from the environment (`pnpm --filter @cozomia/api vapid`); off without them. `PUSH` is a third notification channel (default on, per-event opt-out); subscriptions are per browser (max 10 per user), endpoints must be https, and 404/410 responses delete them. The existing service worker shows the notification and opens its link.
- **İYS hook:** a five-minute sweep (worker) registers every `COMMUNICATION_EMAIL/SMS/WHATSAPP` consent record in İYS (`iys_syncs` row per record): EPOSTA for e-mail, MESAJ for SMS and WhatsApp, ONAY/RET with the consent time in Istanbul time. A RET is sent only if an approval was given before; records without a recipient are SKIPPED. Transient errors retry (10 attempts), others are FAILED and can be retried from the admin. With `IYS_PROVIDER=disabled` nothing is recorded, so enabling it later registers the whole history. The ADMIN → `HS_FIZIKSEL_ORTAM` and WHATSAPP → `HS_MESAJ` source mappings, and treating WhatsApp as MESAJ, need legal confirmation (R-05).
- **Deferred:** WhatsApp as a notification channel and notification templates in the admin (need approved Meta templates per event; D40), media download/sending (D42).

### ADR-036 Phase 6A staff 2FA, KVKK data requests, retention — ACCEPTED (refines SECURITY §2, §4)
- **Split:** Phase 6A = staff two-step verification, KVKK Art. 11 request workflow, retention sweep. Phase 6B = performance budget, WCAG audit, E2E/load tests, CSP nonces, backup drill and runbooks.
- **TOTP, no SMS:** RFC 6238 (SHA-1, 6 digits, 30 s, ±1 step) implemented in-house (`common/security/totp.ts`, RFC test vectors in the suite); QR as SVG from the `qrcode` package. The secret is AES-256-GCM encrypted (`DATA_ENCRYPTION_KEY`); the last accepted time step is stored so a code works once. Ten one-time recovery codes (stored as SHA-256), shown once, regenerable with a code. Enrolment signs out the user's other sessions; on/off is e-mailed and audited.
- **Login:** with 2FA on, `POST /auth/login` returns `{ mfaRequired, challengeToken }` instead of a session; `POST /auth/login/mfa` finishes it with a code or a recovery code. Challenges live 5 minutes, allow 5 attempts (counted atomically before checking) and are single-use. Mobile uses the same two calls.
- **Enforcement:** `STAFF_MFA_REQUIRED` (default on in production/staging, off in development/test). A staff account without 2FA gets `403 MFA_REQUIRED` on every permission-protected route, while `/me/*` keeps working; the admin layout sends it to *Hesabım → Güvenlik*. Learners may turn 2FA on voluntarily. A lost device is handled by an administrator (`DELETE /admin/users/:id/mfa`, `users.manage`; super admins only by super admins), which also ends the user's sessions.
- **Data requests:** `data_requests` with types EXPORT, ERASURE, CORRECTION, OTHER and a 30-day due date (Art. 13/2). EXPORT is self-service and generated at once as JSON in private storage (account, consents, orders with decrypted billing, enrolments with attempts/submissions/certificates, chats, notifications, CRM records, form submissions, logins), downloadable for `DATA_EXPORT_TTL_DAYS` (7) by the requester and privacy staff; one per hour. ERASURE needs the password and is processed by staff (`privacy.manage`), who see open orders/enrolments first. Staff can log requests received by e-mail, letter or KEP for people without an account. New portal requests notify privacy staff (`PRIVACY_REQUEST`).
- **Erasure = anonymization:** the user row stays (orders and enrolments reference it) with a `.invalid` address, no password, SUSPENDED and soft-deleted; profile, CRM contacts (+ notes, tasks, activities, tags), chats (messages redacted), form submissions, submissions (files deleted), push/2FA/notification data are removed or replaced; certificates are revoked and renamed. Kept on purpose: order billing snapshots (tax law, KVKK Art. 5/2-ç), append-only consent and audit records (evidence). The final notice goes to the original address, which is then dropped from the request too.
- **Retention sweep** (worker, every 6 h; `POST /privacy/retention/run`): closed chats after `RETENTION_CHAT_DAYS` (3 y), CRM activities after `RETENTION_CRM_ACTIVITY_DAYS` (3 y), notifications after `RETENTION_NOTIFICATION_DAYS` (1 y), restore-point revisions beyond the newest `RETENTION_CONTENT_REVISIONS` (50) per translation (closes D14; the append-only trigger now allows deleting RESTORE_POINT rows only), expired export files, old MFA challenges, used e-mail links and dead sessions. Periods are defaults for counsel to confirm; 0 keeps the data.

### ADR-037 Form validation, top bar, icons and heading font — ACCEPTED (2026-11-29 owner revisions; refines ADR-033)
- **Shared field rules** (`packages/validation/src/fields.ts`), used by every web form and the API: names letters only (Turkish included); phones normalized to E.164 from any common writing (0532…, 532…, +90…, with spaces/brackets); **mobile phone required** on registration and on information/contact forms (Turkish numbers must be 5xx; foreign numbers with +country code), stored on the profile and passed to the CRM contact; T.C. kimlik no 11 digits with checksum and a separate "digits only" message; tax number = VKN with the GİB checksum or an 11-digit TCKN (sole proprietors); postal code 5 digits with a province prefix; il/ilçe/vergi dairesi letters only. Inputs help too: phone fields format while typing (`0532 682 07 17`) and drop letters, TCKN/VKN/postal code fields accept digits only; forms validate when a field is left, then live.
- **Top bar** above the sticky header: slogan on the left (`topBarText` in site settings, default “Anlamak. Tasarlamak. Üretmek.”), corporate e-mail and phone on the right from the site contact settings (defaults bilgi@cozomia.com, 0532 682 07 17). It scrolls away; the header stays sticky. The site phone setting must now be a valid number.
- **Icons:** lucide icons across the site and admin (admin navigation, portal navigation, header cart/account, footer contact, cart). Empty states get a default icon. The empty cart is a full page: illustration, two ways forward, up to three featured programmes, and trust points (secure payment, certificate, small groups, support).
- **Heading font:** Plus Jakarta Sans (sans-serif, latin-ext) replaces Inter Tight for headings, semibold with normal tracking; heading sizes reduced (hero max 4.25rem instead of 8.25rem, h1 3.25rem, h2 2.625rem). Body text stays Inter.

### ADR-038 Header layout and CMS-managed mega menus — ACCEPTED (2026-11-29 owner revision; refines ADR-033)
- **Layout:** logo left, main navigation centred, right side only a cart icon and a joined button pair — “Giriş yap | Kayıt ol” for visitors, “Hesabım | Yönetim” (staff) or “Hesabım | Eğitimlerim” (learners) plus the notification bell when signed in. The HEADER_CTA buttons are emptied (still editable; shown only on very wide screens).
- **Menu tree:** `navigation_items.parent_id` (self relation, cascade), `description` and `style` (DEFAULT | MUTED). A top-level HEADER item with columns opens a mega menu; columns have a heading (optionally linked) and up to 12 links with a short description; MUTED links render as the small “see all” link at the end of a column. Up to 4 columns. The item's own link becomes the panel's “Genel bakış”. Same rules as before: links to unpublished pages are omitted, empty columns disappear. Edited in Yönetim → Menüler (“Mega menüye dönüştür”, “Sütun ekle”).
- **Behaviour:** full-width panel under the sticky header; opens on hover (short delay), click or keyboard; Escape and outside clicks close it; route changes close it. On mobile, mega items are collapsible groups.
- **Initial content** (seed step `navigation.version = 2`, runs once per database, never overwrites later edits): Anasayfa · Hakkımızda (shown once the page is published) · LABS (Cozomia Apps: inkwell, PERDOS, “Uygulama Vitrini”; Platformlar: DoInteractive, BeyazTahta, “Tüm Labs projeleri”) · Eğitimler (published programmes with summaries + “Tüm eğitimler”; Kurumsal: Kurumsal eğitim, Etkinlikler, “Teklif isteyin”) · İletişim. Blog is no longer in the main navigation. Placeholder landing pages `/labs`, `/inkwell`, `/perdos`, `/dointeractive`, `/beyaztahta` are published with a “page in preparation” hero and contact button until the real landing pages are designed.

### ADR-039 Catamaran headings, three-column Eğitimler menu, content-sized mega panels — ACCEPTED (2026-11-29 owner revision; refines ADR-037/038)
- **Heading font:** Catamaran (sans-serif, latin-ext) replaces Plus Jakarta Sans everywhere headings used it; sizes and weights from ADR-037 stay.
- **Mega panel:** no longer full width — the panel is as wide as its columns (max 900 px), anchored under its menu item, rounded, and slides softly down from the top (opacity + 12 px translate, 0.4 s ease-out; only a fade with reduced motion). The item's own link is a “… — genel bakış” footer row.
- **Column types** (`style` on the column row): LINKS (heading + links), NEXT_PROGRAM (the soonest upcoming cohort of a published programme — open-for-enrolment first — with type, date, seats, price; its links are shown under the card; “Yeni dönem tarihleri yakında açıklanacak” when nothing is scheduled), CTA (links as buttons, first one red, first link's description above it). Chosen per column in Yönetim → Menüler.
- **Eğitimler** (seed `navigation.version = 3`, renames LABS columns to “Dijital ürünlerimiz” / “Eğitim teknolojilerimiz” and rebuilds only the Eğitimler columns): Yaklaşan eğitim (automatic) · Eğitim programları (Kısa süreli uygulamalı atölyeler, Sertifikalı uygulamalı eğitim programları, Ömür boyu eğitim programları) · Kurumsal (“Kurumsal katalog” button → `/kurumsal-katalog`, a published page with the corporate request form until the catalogue is ready).
- **Programme categories:** new programme type LIFELONG (“Ömür boyu eğitim”); PROGRAM is labelled “Sertifikalı program”. `/egitimler?tur=atolye|sertifikali|omur-boyu` filters by WORKSHOP+SHORT_COURSE / PROGRAM / LIFELONG, with filter chips on the page.

### ADR-040 Programme landing pages built from CMS sections — ACCEPTED (2026-11-29 owner request)
- **Model:** `programs.landing_page_id` (unique, SET NULL) links a programme to a CMS page. When the page is published, `/egitimler/{slug}` renders that page's blocks instead of the built-in layout; the education sub-navigation is built from the sections that have a label and an anchor; the page's own path permanently redirects to the programme. One landing page per programme; the home page cannot be one. Chosen in Yönetim → Programlar → “Landing sayfası”, edited with the normal page builder (drafts, revisions, preview, drag-and-drop).
- **Sections from the design files** (`_html/atolye-yazilimci-gibi-dusunmek.html`, `_html/solo-developer.html`; only the content sections — header, fonts and site chrome stay the site's own): existing blocks cover hero (with stats), bento cards (new “Yarım satır” width), feature list, steps, marquee, FAQ and CTA (new optional tag chip). New blocks: AGENDA (Roman-numbered agenda), MODULES (module accordion with code, tag, duration line, text and link), ENROLL (price card + information form: live price, cohort choice, start date, seats and add-to-cart from the programme, “what's included” list with gift lines, optional related-programme card, contact form). Hero stats that are words or dates use heading size, numbers stay large.
- **Live values:** landing text may contain `{{baslangic}}`, `{{kontenjan}}`, `{{fiyat}}`, `{{sure}}`, `{{donem}}`, replaced with the current catalogue data (or “Yakında” / “Sınırlı” / “Belirlenecek”), so dates, seats and prices are never typed twice.
- **Content:** the seed CLI (not the test seed) creates the programmes “Atölye: Yazılımcı Gibi Düşünmek” (WORKSHOP, live) and “Yapay Zekâ Destekli Solo Developer” (PROGRAM, hybrid) with products (`ATOLYE-YGD`, `SOLO-DEV`) and published, noindex landing pages carrying the design files' copy. Prices, dates and seats are not invented: add a cohort and a price in the admin to open enrolment. Also seeded: the workshop “UX Dedektifliği” (WORKSHOP, 3 hours, case analyses on best practices; `ATOLYE-UXD`) and the lifelong “Kapsamlı Figma Eğitimi” (LIFELONG, self-paced; `FIGMA-OB`), which the workshop gives as a gift. The gift is granted automatically (ADR-041).
- **Home page:** the marquee band is hidden (block kept, can be re-enabled in the page editor); every hero now sits on a soft, blurred warm gradient (red/peach colour fields, slow drift, none with reduced motion) with a hairline separating it from the content.

### ADR-041 Gift programmes granted automatically — ACCEPTED (2026-11-29 owner request)
- **Model:** `program_gifts (program_id, gift_program_id)` — up to 5 gift programmes per programme, chosen in Yönetim → Programlar → “Hediye programlar”; a programme cannot gift itself. Enrolment source `GIFT` and `enrollments.gift_of_id` (the purchased enrolment that brought the gift).
- **On payment:** in the same transaction that creates the purchased enrolment, each gift programme gets an ACTIVE enrolment with lifetime access (`access_expires_at` null, no cohort, no order item). A buyer who already has an active or completed enrolment in the gift programme gets nothing extra.
- **On refund:** when an order item is fully refunded, its enrolment becomes REFUNDED and the gifts it brought become CANCELLED; partial refunds change nothing.
- **Communication:** the payment notification and confirmation e-mail list the gifts (“Hediye: … — ömür boyu erişimle hesabınıza tanımlandı”); the public programme carries `gifts`, shown under the price in the enrolment card with a link to the gift programme.
- **Seeded link:** UX Dedektifliği → Kapsamlı Figma Eğitimi.

### ADR-042 Sign-in/sign-up layout and liquid glass header — ACCEPTED (2026-11-30 owner request)
- **Auth pages** (giriş, kayıt, şifre): glass top bar with “Geri dön” (returns to the last page visited outside the auth flow in this tab — stored in `sessionStorage` by the root providers, because client-side navigation does not update `document.referrer`; falls back to the home page), “Ana sayfa” and a shortcut to the other form. Form on a frosted card over the soft brand gradient, a benefits panel with icons on desktop, an icon badge per page, leading icons in every field and a show/hide toggle for passwords.
- **Liquid glass header:** translucent white gradient, `backdrop-filter: blur(32px) saturate(190%) brightness(1.05)`, bright inner top edge, specular highlight and soft shadow; stronger tint once scrolled; solid fallback without backdrop-filter support.
- **Build gotcha:** Lightning CSS (Next/Tailwind build) collapses `backdrop-filter` + `-webkit-backdrop-filter` into the last one written. Write the prefixed line first and the unprefixed line last, otherwise Chromium gets no blur at all (this had silently disabled the header blur since the design port).

### ADR-043 DoInteractive landing page and request types on forms — ACCEPTED (2026-11-30 owner request)
- **Page:** `/dointeractive` (CMS page) built from the owner's product description: hero, problem, how it works (QR → join), four features (quick join, shared answer, anonymous question, attendance in the lesson flow), a C# classroom example, who it is for, a “why” band, the demo/purchase form and FAQ. No prices, integrations or numbers beyond the description were invented.
- **Form:** new form definition `dointeractive` (“DoInteractive demo ve satın alma talebi”); submissions land in Yönetim → Form gönderimleri like the others. The CONTACT_FORM block gained `topics` (comma-separated choices shown as a required “Talep türü” select, stored as the subject — here: Demo talebi, Satın alma bilgisi, Kurumsal lisans, Diğer) and `showCompany`.
- **Seed:** `seedDoInteractive` (now `seedLabsPages`, ADR-044) replaces the navigation-v2 placeholder only while the placeholder is still live (an edited page is never overwritten), creates the form and adds a short description under DoInteractive in the LABS mega menu.

### ADR-044 BeyazTahta landing page; shared Labs page seed — ACCEPTED (2026-11-30 owner request)
- **Page:** `/beyaztahta` (CMS page) built from the owner's description of the digital whiteboard: hero, why a digital whiteboard (a good tool gets out of the way; visual thinking), making ideas visible (class/object diagrams, user journeys, game mechanics, project structure), where it is used (education, software, game design, design work), the design approach (“design the experience, not the technology”), a “why” band, the demo/purchase form and FAQ. No features, prices or numbers beyond the description were invented.
- **Form:** new form definition `beyaztahta` (“BeyazTahta demo ve satın alma talebi”) with the same request types as DoInteractive (ADR-043); selectable in the CONTACT_FORM block.
- **Seed:** `seedDoInteractive` became `seedLabsPages`, one list of Labs product pages (slug, form, blocks, SEO, menu description) sharing the same rule: replace the navigation-v2 placeholder only while it is still live. BeyazTahta's LABS menu line: “Çizerek anlatın, birlikte düşünün”.

### ADR-045 Phase 6B quality gates: dependency audit, E2E + axe, Lighthouse budget, restore drill — ACCEPTED (2026-11-30)
- **Dependencies:** `pnpm audit --audit-level high` runs in CI. Fixed now: nodemailer 7 → 10 (SMTP injection/DoS advisories), sharp 0.34 → 0.35, workspace overrides for `effect` (via Prisma config) and `uuid` (via exceljs).
- **E2E:** new workspace package `apps/e2e` (Playwright). It runs against a production build of api + web with seeded content: public pages render without console errors, 404, empty cart, client-side validation, keyboard (skip link, mega menu + Escape), auth back button. Locally `E2E_BROWSER_CHANNEL=msedge` uses an installed browser; CI installs Chromium.
- **Accessibility:** axe with WCAG 2.0/2.1/2.2 A+AA and best-practice rules on every public page, desktop and mobile; a failing rule fails the build. axe cannot measure contrast over gradients, pseudo-element washes or backdrop blur, so contrast is re-checked with those layers switched off (text measured against the solid surface beneath). Findings fixed: `--cz-ink-subtle` darkened to #716c67 (≥ 4.5:1 on paper, surface and sunken), top bar is a labelled `aside` landmark.
- **Performance budget:** Lighthouse CI (mobile, 3 runs, median) on five key pages. Budgets: LCP ≤ 2.5 s, TBT ≤ 400 ms, CLS ≤ 0.1, performance ≥ 0.85, accessibility ≥ 0.95, best practices ≥ 0.9; no console errors or browser issues. SEO is asserted per audit because non-production builds disallow crawling by design. Fixes:
  - **Cookie banner:** it was the largest element on mobile and was mounted only after hydration (LCP 5.2 s). It is now in the server HTML. A one-line inline script hides it before first paint when a consent cookie exists, and an outdated consent version still shows it after hydration.
  - **Reveal effect:** the scroll-reveal setup reads positions before writing classes, so it no longer forces one layout per element.
  - **Zod:** runs `jitless` in the browser. Its `new Function` probe was blocked by the CSP and logged as a violation on every page.
- **Backup drill:** `restore-drill.sh` (in the backup image) takes a backup exactly like `backup.sh` with a throwaway age key. It restores the backup with `restore.sh` into a scratch database and compares every table's row count. CI runs it on the seeded E2E database. The quarterly restore of the real backup to staging stays a manual runbook step (RUNBOOKS R6).
- **Runbooks:** `docs/RUNBOOKS.md` covers:
  - deploy/rollback and the post-deploy smoke test
  - outages, stale content, e-mail and payment problems
  - restore, breach handling (KVKK 72-hour notification) and secret rotation, including which secrets must never be rotated
  - disk full, 2FA lockout and KVKK deadlines
  - the release quality gates
- **CSP nonces (D5) stay deferred.** A nonce has to be unique per response, so every page would have to render per request. That would give up the static/ISR delivery the performance budget depends on. Hashes cannot cover Next's per-page inline RSC payload scripts. The CSP keeps pinned origins with `'unsafe-inline'` scripts and no eval. Revisit when Next's cache components/PPR can combine a static shell with per-request nonces.
- **Still open in 6B:**
  - load tests (payments, collect, chat)
  - axe on authenticated admin/portal pages and a manual screen-reader pass
  - OWASP ASVS checklist and container image scanning
  - first production deploy verification

### ADR-046 Footer redesign and secure-payment strip — ACCEPTED (2026-11-30 owner request)
- **Secure-payment strip** (`PaymentTrustBar`): a white card as the first row of every footer with three parts:
  - iyzico logo and “Güvenli ödeme / iyzico güvenli ödeme altyapısı”
  - ETBİS and 3D Secure / SSL / Verified by Visa / Mastercard SecureCode
  - Visa and Mastercard

  It stays white because the partner logos are made for light backgrounds. Layout: three columns on desktop; the brand row goes on top below 1024 px; every group is stacked and centred below 560 px. Logos are served from `apps/web/public/logos` (own origin, `img-src 'self'` unchanged; lazy-loaded; descriptive alt texts). The ETBİS QR is shown without a link until the ETBİS verification URL is known.
- **Footer** (`SiteFooter`, styles in `styles/footer.css`, independent of `site.css`):
  - dark ink band with a soft brand-red glow and an almost invisible oversized logo along the bottom
  - brand column with tagline and two shortcuts (“Eğitimleri keşfet”, “Bize ulaşın”)
  - CMS columns: Kurumsal (FOOTER menu), Eğitimler (education menu, max 7) and İletişim, with icon tiles
  - bottom bar with copyright, KVKK/cookie-policy links (only when published) and “Çerez tercihleri”

  Columns collapse 4 → 3 → 2 with screen width. Muted text on the footer background is ≥ 7:1.

  The footer uses a deeper tone (#1a1918) than the dark page sections, with a hairline, a fading brand-red line along the top edge and a soft upward shadow. A dark last section (the home page's “Birlikte başlayalım.” contact block) therefore stays visibly separate and does not read as part of the footer.
- **Every page:** the public site gets the full footer. The sign-in pages and the learner portal get `CompactFooter` (strip + copyright + link home). The admin has no footer.
- **Checks:**
  - E2E: the strip and all five logos load on `/`, `/sepet` and `/giris`, desktop and mobile.
  - axe: the footer is included in the WCAG scans of every public page.
  - Lighthouse: an A/B run with and without the footer gave the same TBT, so the footer adds no main-thread cost.

### ADR-047 Price plans, special-day pricing rules and lifelong course pages — ACCEPTED (2026-12-01 owner request)
- **Price plan per programme / cohort** (Programlar → Fiyatlar → “Fiyat planı”):
  - a normal price and the **normal price date**
  - up to 6 **early-bird tiers**, each “N days before → price”, with ¼ ⅓ ½ ¾ shortcuts and a live sales timeline in the editor

  A tier applies from (date − N days) until the next, closer tier starts. The earliest tier also covers every sale before it, and the normal price starts on the date (without tiers it applies at once). Example: 60 days before → X/4 and 30 days before → X/2 means X/4 until day −30, X/2 until the date, then X.

  Saving deactivates the active prices of that scope and creates new rows (`prices.early_days` marks a tier; null = normal price). Prices stay immutable for orders.
- **Pricing rules** (new page Yönetim → Satış → Fiyatlandırma, `pricing_rules`):
  - special-day percentage discounts (1–90 %) with a start and an end, for every programme or selected ones
  - presets for Yılbaşı, 8 Mart, 23 Nisan, 19 Mayıs, 30 Ağustos, 29 Ekim and 24 Kasım

  Rules discount **normal prices only**; early-bird tiers are never discounted further. When several rules are live, the highest percentage wins. Coupons still apply on top in the cart.
- **One price function** (`effectivePrice`, unit-tested) is used by both the catalogue and the cart, so the shown price, the cart line and the order snapshot always agree. The public price carries the label (“Erken kayıt (60 gün kala)”, “23 Nisan · %20 indirim”), the struck-through normal price and its end date.
- **Lifelong courses:**
  - listing cards show “Satın al” (adds to the cart and opens it) instead of a start date
  - no start date on the course page facts or the price card
- **New landing blocks:**
  - `GIFT_SHOWCASE`: a dark, ribbon-wrapped band that stresses that the course is a **free gift** (“Ücretsiz hediye”, 0 TL, optional struck-through value). It shows one card per programme that gives it (live date and price, link to enrolment), from the new `giftedBy` list of the public programme endpoint.
  - `CONTENT_UPDATES`: content refreshed every N months (default 3), the next four update months computed automatically, and what gets updated.

  The seeded Figma landing page is upgraded once by `upgradeFigmaLanding`: its “Bu eğitim hediye” band becomes the gift showcase and a content-updates section goes before enrolment. The upgrade publishes a new revision and skips pages with editor changes.
- **Known limit:** prices created before this change have no `early_days`, so a special-day rule treats them as normal prices even when they are labelled “Erken kayıt”. Saving a price plan for the programme replaces them.

### ADR-048 Repository move and data-preserving deploys — ACCEPTED (2026-12-01 owner request)
- **New repository:** the code moves to `github.com/kaghast/cozomiaV2`. The old `kaghast/cozomia` is no longer a remote of the working copy.
- **Same Coolify resource:** the existing resource is pointed at the new repository instead of creating a new one. Its volumes (`<resource-uuid>_postgres-data`, `_media-data`, `_redis-data`) are kept.
- **Volume keys and the postgres major version (17) are frozen,** and the compose file says so.
- **Pre-deploy dump:** every deploy runs a `predeploy-backup` one-shot (`pg_dump`) before `migrate`. `migrate` depends on its success, so the schema is never changed without a fresh dump.
- **Dump rotation:** two generations are kept (latest, previous), rotated by `mv`, so nothing is deleted by a script.
- **Recovery:** procedures for a resource created by mistake (copy the volumes, or restore the dump) are in DEPLOYMENT.md §9.

### ADR-049 Labs projects collection, “Tüm Labs projeleri” page, blog removed — ACCEPTED (2026-12-01 owner request)
- **Labs projects** are a CMS collection kind `LABS_PROJECT`, edited under Yönetim → İçerik → Labs projeleri. Each project has:
  - name, short description, cover and order (drag/arrows)
  - **Labs grubu**: Dijital ürünlerimiz or Eğitim teknolojilerimiz
  - a link to the product page
  - **“LABS mega menüsünde göster”**, a menu line and a badge
- **“Tüm Labs projeleri”** (`/labs-projeleri`) lists every published project in the two groups.
- **The LABS mega menu is filled from the projects.** Its columns use the new automatic types `LABS_PRODUCT` / `LABS_EDTECH`: projects of that group marked for the menu, in admin order, then any hand-made links of the column.
  - The menu's foot link “LABS — genel bakış” is replaced by **“Tüm Labs projeleri”**, and the top item's link points to `/labs-projeleri`.
  - Navigation seed v4 copied the existing menu products (inkwell, PERDOS, DoInteractive, BeyazTahta) into the collection and switched the columns. It also removed the hand-made “Uygulama Vitrini” and “Tüm Labs projeleri” links.
  - The `/labs` CMS page is untouched; it is simply no longer linked from the menu.
- **Blog removed entirely:**
  - API: admin posts and taxonomies, the public posts endpoints, the sitemap entries, global search hits, media usage
  - web: `/blog`, `/yonetim/blog`, post preview, the “Son yazılar” block, the blog OG cards
  - validation schemas, the seed and the tests

  Migration `20261201120000_remove_blog_labs_projects` drops the post and taxonomy tables and deletes the POST revision history: the append-only trigger is paused only for that statement, and the `RevisionEntity` enum becomes `PAGE` only. It also deletes menu links to `/blog` and “Son yazılar” draft blocks. On a server the pre-deploy dump (ADR-048) holds the last copy of any posts.

### ADR-050 PersonaLoop landing page and early-access list — ACCEPTED (2026-12-01 owner request)
- **What:** `/personaloop` was the first international (English, `lang="en"`) Labs product page. **Amended 2026-12-02 (owner request): the page, its form, validation messages, use-case options, mockups, OG card, form texts and the Labs menu entry are now Turkish.** The seed switches the form and menu texts only where they still equal the English defaults; submissions made before keep their English use case as the subject / lead title. It validates demand for PersonaLoop, an AI roleplay + synthetic user research product, before it is built.
- **Built in code, not CMS blocks:** the brief needs custom product mockups that blocks cannot express:
  - the hero simulation diagram
  - the Roleplay Studio and Synthetic User Testing screens
  - the persona profile and the evaluation bars

  It uses only the site's design system (charcoal, vermilion, paper; display and mono fonts; `cz-` components; `pl-` styles in `styles/personaloop.css`) and keeps the site header and footer. Copy changes are code changes.
- **Positioning** (from a scan of Saltana, Woxa, Smart Role and Synthetic Users):
  - one persona library shared by training and research
  - findings and scores linked to the evidence they came from
  - every simulated result labelled as simulated

  No statistics, customer names or testimonials are invented, and every mockup is marked “Illustrative”.
- **Early-access form:** a new `earlyAccessSchema` and `POST /public/forms/:key/early-access`. It takes name, e-mail, optional organization and role, a required primary use case (6 options), the privacy acknowledgement and an optional product-updates consent; there is no phone field.
  - It is stored as a normal form submission of the new `personaloop` form: the use case is the subject and the role/organization go in the message.
  - The usual `cms.form.submitted` sync creates a CRM contact and a lead **titled with the use case**, plus the e-mail consent record.
  - Staff see entries in Yönetim → Form gönderimleri; notifications are set there.
  - The studio links preselect the matching use case.
- **Measurement** (first-party, consent-gated tracker):
  - page views
  - CTA clicks labelled `PersonaLoop · hero|interest|form · …`, which include interest per studio
  - conversions `form_submit` labelled `personaloop: <use case>`
  - submissions and CRM leads by use case for the real counts
- **Other wiring:**
  - Labs project entry (Eğitim teknolojileri, shown in the LABS menu)
  - OG card `/og/labs/personaloop`
  - sitemap entries for coded pages
  - `personaloop` reserved as a CMS slug
- **Open:** the privacy notice is Turkish-only, so the form says so. An English notice is needed before international promotion.

### ADR-051 Hakkımızda page from CMS blocks — ACCEPTED (2026-12-01 owner request)
- **What:** `/hakkimizda` is designed with existing blocks: hero (orbit), "Biz kimiz" text, the five-verb marquee and method, the three divisions (Labs → /labs-projeleri, Academy → /egitimler, Business → /kurumsal-katalog), four working principles and the contact form. Editors change every line in Yönetim → Sayfalar.
- **Copy:** taken from the Cozomia design files (positioning, method, divisions). No founding date, figures or team members are invented; a team or founder section can be added with a TEXT_IMAGE block once a photo and bio exist.
- **Reaching production:** `seedAboutPage` (seed) replaces the starter "[İçerik eklenecek]" draft and publishes it, only while that placeholder is still the page's content — a page already written in the admin is never overwritten. Running the seed once after the deploy publishes it.
- **Known gap:** pages designed only in a local admin (not in a seed) have no export/import path to production yet; they must be recreated in the production admin or moved into a seed.

### ADR-052 Page export / import between environments — ACCEPTED (2026-12-01 owner request)
- **Why:** pages designed in a local admin (e.g. the home page) had no way to reach production; only seed-defined pages did.
- **Export:** Yönetim → Sayfalar → a page → **Dışa aktar** (`GET /cms/pages/:id/export`, `content.read`) downloads one JSON file (`format: "cozomia-page"`, `version: 1`). It holds the page's **saved working copy** (title, slug, template, SEO, blocks) and every image it uses (block images, gallery items, share image) embedded as base64, with alt text, caption and focal point. Unsaved editor changes are not included; the button is disabled until the draft is saved.
- **Import:** Yönetim → Sayfalar → **İçe aktar** (`POST /cms/pages/import`, multipart `file`, needs `content.create` + `content.update` + `media.manage`, max 80 MB):
  - Images go through the normal media upload (content check, re-encoding, variants). An identical file already in the library (same checksum) is re-used instead of uploaded again. Block and share-image ids are rewritten to the new ids.
  - A reference without an embedded file is kept only if that image exists in the target; otherwise it is dropped, and a block that requires an image is reported ("N. blok: …").
  - Blocks are validated with the same schemas as the editor.
  - The page always arrives as a **draft** — nothing is published by an import.
  - If a page with the same slug exists, the import stops with `409 PAGE_EXISTS`; after confirmation (`overwrite=true`) it replaces that page's **draft** only. The replaced working copy is kept as a restore point ("İçe aktarma öncesi çalışma kopyası"). The live version changes only when an editor publishes.
  - Export and import are audited (`content.page.export`, `content.page.import`).
- **Limits:** one page per file; menus, forms, collections and programmes are not included (forms referenced by a contact block must exist in the target). If an import fails after images were uploaded, those images stay in the media library.

### ADR-053 Sign in with Google (web) — ACCEPTED (2026-12-01 owner request)
- **Why:** visitors should be able to sign up and sign in with their Google account in one step, without a password or a verification e-mail.
- **Flow:** OpenID Connect authorization code flow with PKCE, run by the API (the client secret never reaches the browser). The "Google ile giriş yap / kayıt ol" link opens `GET /auth/oauth/google?next=…` on the API, which sets a signed, HttpOnly state cookie (`cz_oauth`: state, nonce, PKCE verifier, `next`; 10 minutes; path `/api/v1/auth/oauth`) and redirects to Google. Google returns to `GET /auth/oauth/google/callback`; the API checks the state against the cookie, exchanges the code, and checks the id_token's issuer, audience, expiry and nonce. The id_token comes directly from Google's token endpoint over TLS, so its signature is not checked separately (OIDC Core §3.1.3.7).
- **Accounts:** the Google identity is stored in `oauth_accounts` (provider `google`, Google's `sub`).
  - Known Google identity → that account.
  - Otherwise an account with the same e-mail → Google is linked to it. Only Google-verified addresses are accepted. If that account had never verified its e-mail, it becomes active and verified, its password is removed and its sessions end: whoever registered it never proved they own the address (pre-account-takeover defence). The owner can set a password with "Şifremi unuttum".
  - Otherwise a new **active, verified** account without a password (STUDENT role, name from Google). The sign-up page states that continuing with Google acknowledges the privacy notice; that is recorded as `PRIVACY_NOTICE_ACK` (source REGISTRATION). Marketing e-mail consent is recorded as **not granted**.
  - Suspended accounts are refused. Two-step verification still applies: the API returns to `/giris` with the challenge in the URL fragment and the web shows the code step.
- **Result:** the API sets the usual session cookies and redirects to the web's `/giris/devam`, which sends staff to Yönetim and others to Hesabım (or to a same-site `next`). Errors return to `/giris?hata=google-<reason>`. Audited: `auth.oauth.register`, `auth.oauth.link`.
- **Configuration:** off until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; the web asks `GET /auth/oauth/providers` whether to show the buttons. Setup: DEPLOYMENT.md §7d-2.
- **Not included:** the mobile app (needs its own OAuth client and a native flow); unlinking Google from an account in Hesabım.

### ADR-054 Google Analytics 4 alongside the first-party tracker — ACCEPTED (2026-12-02 owner request)
- **Why:** the owner wants the site in Google Analytics (property 559459397) next to the built-in, first-party analytics.
- **Consent first:** gtag.js is loaded only after the visitor accepts **analytics** cookies in the banner, exactly like the first-party tracker. Before that there is no Google script, cookie or request. Consent Mode is set from the choice: `analytics_storage` granted; `ad_storage`, `ad_user_data`, `ad_personalization`, Google signals and ad personalisation follow the **marketing** choice. Withdrawing consent stops sending (`ga-disable-<id>`), sets consent to denied and deletes the `_ga*` cookies.
- **What is sent:** a `page_view` on every route change (automatic page views are off because navigation is client-side), `sign_up` after registration and `generate_lead` after a form submission. Staff screens (`/yonetim`) and previews are not measured. No form values or personal data are sent.
- **Configuration:** `GA_MEASUREMENT_ID` (the web stream's `G-…` id; the property id is for reports, not tracking) is passed to the web build as `NEXT_PUBLIC_GA_MEASUREMENT_ID`. Empty = off. The CSP allows Google's hosts (`www.googletagmanager.com`, `*.google-analytics.com`, `*.analytics.google.com`) only when it is set.
- **Legal:** GA processes data in Google's systems abroad; the cookie policy and the privacy notice must name Google Analytics, its cookies (`_ga`, `_ga_<id>`) and the transfer (KVKK art. 9) — content for the owner/counsel to update in the CMS.
- **Not included:** reports from the GA Data API inside Yönetim (would need a service account with access to the property).

### ADR-055 Live discounts on the site, deletable prices, compact page builder — ACCEPTED (2026-12-02 owner request)
- **Discounts on the site:** special-day rules from Yönetim → Fiyatlandırma (ADR-047) now advertise themselves while they run.
  - `GET /public/promotions` lists the rules that are live now, strongest first, each with the programmes it actually discounts (where rules overlap, the highest percentage wins per programme, so a weaker rule may be left out). Prices come from the same `effectivePrice` as the catalogue and cart.
  - **Strip under the header:** the strongest live discount (percentage, name, scope, last day, link), sticky with the header on every public page. It hides itself when the campaign ends and can be closed for the visit.
  - **Campaign section:** after the hero on the home page, at the top of /egitimler, and on programme pages (after the hero, also on CMS landing pages). On a discounted programme it leads with that programme's own price ("Bu eğitimde %20 indirim"); other discounted programmes follow as cards.
  - Pages pick up a rule within a minute of it starting or ending (catalogue cache); editing a rule revalidates at once.
- **Deleting prices** (Programlar → Fiyatlar): a price that was never sold can be deleted (`DELETE /admin/prices/:id`), and "Pasif fiyatları temizle" deletes all unsold inactive prices of the programme (`DELETE /admin/programs/:id/prices/inactive`). A sold price is refused with 409 and can only be deactivated: order lines keep the price they were bought at. Audited (`catalog.price.delete`, `catalog.price.purge`).
- **Page builder:** sections are folded to one line (type, number, heading) and only one is open at a time; a "Bölümler" outline in the side column jumps to a section and reorders by drag; sections can be copied and inserted below any section from a searchable, grouped picker; layout fields (background, anchor, tone, layout…) sit under "Görünüm ve bağlantı"; list items (cards, steps, questions) fold to one line each; a failed save opens the section with the error.

### ADR-056 Campaigns during early-bird sales, direct chat from invitations, welcome e-mail — ACCEPTED (2026-12-02 owner request)
- **Campaigns are always announced:** a running special-day rule (ADR-047) now shows in the strip and the campaign section even while programmes are in an early-bird tier. Before, early-bird prices were never touched by a rule, so a live rule matched no price and `GET /public/promotions` returned nothing (production on 2026-12-02: every programme was in early bird).
  - **Pricing: the buyer gets the better price, never both.** While an early-bird tier runs, the special-day discount on the normal price replaces it when that is cheaper. Otherwise the early-bird price stays and the campaign card shows it, marked "Erken kayıt fiyatı". Discounts still never stack.
  - `GET /public/promotions` lists every published programme the rule is the strongest live discount for, at its current best price, with `earlyBird` when the tier is what is sold.
  - **Home page showcase:** a large discount figure, a live countdown (client-side only, so cached pages never show a stale count) and up to six large programme cards. On programme pages the heading shows the programme's real saving.
- **Live chat invitations:**
  - **Delivery fix:** personal invitations from Canlı ziyaretçiler never reached the visitor. The widget opened its `/visitor` socket only when an agent was on the inbox page at page load, and the agent sending the invitation is usually on the live visitors screen. The socket now opens whenever chat is enabled and the visitor accepted analytics; rule timers still need an online agent.
  - **Pop-up:** the invitation shows as a centred dialog, "Eğitim danışmanı sizinle konuşmak istiyor", with the agent's name and message, "Sohbeti başlat" and "Şimdi değil".
  - **Direct start:** accepting creates the conversation at once (`POST /chat/invitations/:id/accept`). It opens with the invitation text, is assigned to the inviting agent and needs no pre-chat form.
  - **Contact details inside the thread:** a thread without an e-mail offers a small name and e-mail form (`POST /chat/conversation/contact`). Sending it links the conversation to a CRM contact, creating one if needed.
- **Welcome e-mail:** anyone who leaves an e-mail on any site form gets a welcome, sent from the CRM sync after the contact is created or matched. The same goes for live chat: the pre-chat form, the in-thread form, and an agent creating the contact.
  - Sent once per contact; the timeline entry `WELCOME_EMAIL_SENT` is the marker.
  - Not sent to contacts with an account, who already received the sign-up mails.
  - A reply to the person's own request: informational, no offers, so it needs no marketing consent (İYS).
  - Text in `welcomeMail` (mail templates). A failure is logged and never fails the form or the chat.
- The test harness now truncates `pricing_rules` between tests.

### ADR-057 Branded e-mails and customer requests (Taleplerim) — ACCEPTED (2026-12-02 owner request)
- **One e-mail frame:** every e-mail is built with `mailShell` (`common/mail/layout.ts`): account, order, chat, programme, welcome, form and request mails.
  - The frame leaves two markers. MailService fills them at delivery: the Cozomia logo in the header, and in the footer the contact channels from Site ayarları (e-mail, phone, address, website, social links). The same block is appended to the text part.
  - Settings are cached for five minutes, so a change in Site ayarları shows in new e-mails without a deploy.
  - The logo is a PNG made from the official SVG (`apps/web/public/brand/cozomia-logo-email.png`, served from the site), because e-mail clients do not show SVG.
- **Customer requests (Hesabım → Taleplerim):** a request is a form submission of the new `support-request` form ("Müşteri talebi"). It appears in Yönetim → Formlar like every form, with a request status and a message thread.
  - **Statuses:** Cevap bekliyor (on creation, and again when the customer writes a follow-up), Cevaplandı (when staff reply, or mark it answered for example after a phone call), Çözüldü.
  - **Resolving:** only the customer resolves a request, and only after an answer, by rating the answer 1–5 with an optional comment. A resolved request is closed to further messages; the customer opens a new one.
  - **Notifications:** a staff reply e-mails the customer with a link to the request. New requests and follow-ups e-mail the form's notification address (Formlar → form settings).
  - **CRM:** the request lands on the customer's contact timeline. It is support, not sales, so it creates no lead and no marketing-consent record.
  - **API:** `GET/POST /me/requests`, `GET /me/requests/:id`, `POST /me/requests/:id/replies`, `POST /me/requests/:id/resolve`; staff use `POST /cms/form-submissions/:id/replies` and `PUT /cms/form-submissions/:id/request-status` (crm.update). The list filters by `requestStatus`.
  - **Data:** `form_submissions` gains `user_id`, `request_status`, `answered_at`, `resolved_at`, `rating` (1–5) and `rating_comment`; the new table `form_submission_replies` holds the thread. The migration also creates the form type.

### ADR-058 Live pricing rules override price plans; Google Search Console — ACCEPTED (2026-12-02 owner request)
- **Pricing:** while a pricing rule is live for a programme, it overrides the programme's price plan. Early-bird tiers pause and the rule's discount applies to the normal price, even when a tier would be cheaper. This replaces the ADR-056 "better of the two" choice. Cart, checkout and the public prices use the same `effectivePrice`, so they always agree. When the rule ends, the tiers apply again. Discounts still never stack.
- **Campaign section:** half the usual section padding, plus 20 % of it as space above and below. On the programme list the "Tüm eğitimler" button moved under the programme cards.
- **Google:**
  - Site ayarları has a Search Console verification field. The whole `<meta name="google-site-verification">` tag or just its token can be pasted; the site renders the meta tag.
  - `robots.txt` in production points to `/sitemap.xml`.
  - Every public page carries Organization + WebSite JSON-LD (name, logo, contact channels, social profiles from Site ayarları).
  - Google Analytics stays as in ADR-054. Site Kit itself is a WordPress plugin; these pieces are its equivalent here.

### ADR-059 Google Tag Manager and ad traffic tracking — ACCEPTED (2026-12-02 owner request)
- **Google Tag Manager:** the container id is set in Site ayarları. The whole snippet Google gives can be pasted, and only the `GTM-…` id is kept.
  - Like GA4 (ADR-054), nothing from Google loads until the visitor accepts analytics or marketing cookies.
  - Consent Mode v2 tells the container's tags what was accepted: `analytics_storage` follows the analytics choice, the three ad signals the marketing choice.
  - dataLayer events for tags: `cz_page_view` (every page, client-side navigation included), `generate_lead`, `sign_up`, and `purchase` with `ecommerce` (transaction id = order number, value, currency TRY, items) on a paid order's result page. Google Ads conversion tags in GTM fire on `purchase`.
  - The CSP allows Google's tag hosts (googletagmanager, googleadservices, doubleclick, google.com), because the id is set at runtime, not at build time.
- **Ad traffic (Yönetim → Reklam trafiği, analytics.read):**
  - The first-party tracker records the Google Ads click id (`gclid`, `gbraid`, `wbraid`), `utm_term` and `utm_content` of the landing page.
  - A click id without UTM tags is stored as google / cpc.
  - The landing URL is kept in memory, never stored, so a visitor who accepts cookies on a later page still counts under the ad that brought them.
- **Report:**
  - Paid sessions are those with a click id or a paid `utm_medium` (cpc, ppc, paid, display, cpm…). "Tüm kampanya bağlantıları" includes every tagged visit.
  - The report shows campaigns, landing pages and keywords with sessions, single-page sessions, forms and sign-ups in the ad session, paid orders and revenue, plus a daily chart and the list of credited orders.
  - Orders are credited by last click: the visitor's last ad session in the 30 days before payment. This needs the buyer's visitor id linked to their account, which happens after login with analytics consent.
  - Only visitors who accept analytics cookies are counted.
- **Data:** `visitor_sessions` gains `utm_term`, `utm_content`, `ad_click_type` and `ad_click_id`.
