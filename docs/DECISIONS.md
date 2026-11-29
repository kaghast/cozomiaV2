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
