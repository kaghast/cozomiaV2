# Cozomia — Phased Implementation Roadmap

Every phase ends with: green type-check, lint, unit + integration tests, the phase's E2E scenarios, a successful Coolify staging deploy, and an updated DEVELOPMENT-STATUS.md. No placeholder screens: a menu item appears only when its screen works.

## Phase 0 — Foundation  ✅ implemented 2026-11-25 (Coolify deploy pending — see DEVELOPMENT-STATUS)
- [x] Compatibility spike → TS 6.0.3, NestJS 12 (ESM), Prisma 7.10 driver adapter, Next 16.4 Turbopack, Tailwind 4 (ADR-013/016/017)
- [x] pnpm + Turborepo monorepo, `packages/config` (tsconfig, ESLint 10 flat config, prettier)
- [x] `docker-compose.yml` for dev (postgres, redis, minio, mailpit) + `pnpm db:local` (Docker-free embedded PostgreSQL)
- [x] `packages/database`: identity, consent, audit, settings, outbox, job-log tables; first migration; idempotent seed
- [x] `apps/api`: env validation, pino logging + request ids, problem+json errors, health endpoints, OpenAPI, deny-by-default guard, Redis-backed rate limiting, Helmet/CORS
- [x] Auth: register, verify e-mail, login, refresh rotation + reuse detection, logout, forgot/reset password, change password, session list/revoke (web cookies + mobile bearer)
- [x] RBAC: permission catalog, 7 system roles, user-role management API with escalation rules, audit log
- [x] Worker entrypoint + BullMQ (inline mode without Redis), job log, transactional outbox dispatcher
- [x] Design system: provisional tokens (brand pending), `packages/ui` base components
- [x] `apps/web`: public/auth/portal/admin layouts, Turkish auth screens, account page, admin Users/Roles/Audit/Jobs, PWA manifest + service worker + offline page, proxy-based silent refresh
- [ ] ~~`packages/api-client` generation~~ → deferred (ADR-009); OpenAPI spec committed and checked in CI
- [x] Dockerfiles, `infrastructure/coolify/docker-compose.yml`, backup/restore scripts, `.env.example`, CI workflow
- [ ] **First staging deploy on Coolify + WebSocket smoke test** — needs a Coolify server (owner)
- [x] Tests: scenarios 1 (registration), 2 (login/logout), 18 (unauthorized admin access) + rotation, reset, rate limit — 29 passing

## Phase 1 — Public website & CMS

### Phase 1A ✅ implemented 2026-11-25
- [x] Media library: upload through the API (content-sniffed; JPEG/PNG/WebP/AVIF/PDF; SVG refused), metadata (EXIF/GPS) stripped, WebP renditions sm/md/lg, alt text & caption, usage check before delete; storage drivers `local` and `s3`
- [x] Pages + block builder: 12 block types defined once (Zod schema + editor descriptor), add/reorder (buttons)/hide/delete, draft working copy, publish now / schedule / unpublish, immutable revisions + restore, preview, home-page selection
- [x] Navigation menus (header/footer, page links survive slug changes), redirects (manual + automatic 301 on slug change, loop protection), SEO fields, `sitemap.xml`, robots, canonical + Open Graph metadata, JSON-LD (Organization, BlogPosting, FAQPage)
- [x] Blog: posts, categories, tags, author, reading time, rich text (TipTap, allow-listed), category listing + pagination
- [x] Public site rendered from the CMS with ISR + on-demand revalidation (API → web `/api/revalidate`); public pages no longer read cookies (debt D4 closed)
- [x] Legal pages as CMS pages (KVKK notice published as marked draft; privacy/cookie/terms seeded as drafts)
- [x] Contact & corporate-training forms → stored submissions (honeypot, rate limit, staff e-mail notification), admin follow-up screen (CRM permissions)
- [x] Cookie consent banner (equal accept/reject, granular choices, server-side consent records, reopen from footer)
- [x] Tests: 15 CMS integration tests (permissions, publish/draft isolation, scheduling, revisions, slug/redirects, block validation, media processing, blog, forms, consent) + validation unit tests

### Phase 1B ✅ implemented 2026-11-25
- [x] Reusable collections (ADR-030): FAQ, testimonials (with publication-consent flag), events, projects, services — admin CRUD with manual drag-and-drop order, groups, draft/published; `COLLECTION_LIST` block; public `/projeler`, `/projeler/[slug]`, `/etkinlikler`, `/etkinlikler/[slug]` (Event JSON-LD); sitemap entries. Inline FAQ/testimonial blocks remain for one-off content
- [x] Drag-and-drop block reordering (native HTML5 DnD on a handle; up/down buttons kept for keyboard and screen-reader users)
- [x] Generated Open Graph cards (`/og/{sayfa|blog|egitim|proje|etkinlik}/[slug]`, text read from published content, never from the URL) for content without its own share image
- [x] Media folders (create/rename/delete, filter, move), bulk upload with per-file progress and drag-and-drop onto the library, focal point (click or percent, crop previews; used as `object-position` on the site)
- [x] Redirect hit counting (web proxy batches hits every 15 s to an internal-token endpoint; shown in the redirects table)
- [x] Content-Security-Policy with pinned origins (no nonces — ADR-027 revised): no third-party scripts, frames only YouTube-nocookie/Vimeo, connections only to the API
- [ ] Owner: publish the remaining legal pages once counsel delivers the texts

## Phase 2 — CRM & analytics ✅ implemented 2026-11-25
- [x] Contacts, companies, tags, notes, tasks, owners; global search (permission-scoped sections)
- [x] Pipelines (individual/corporate), custom stages, leads board (kanban; stage select / next-stage buttons) + stage history, lost reason
- [x] Activity timeline (CRM activities + linked web events), filters, export CSV/XLSX (audited, formula-injection safe)
- [x] Tracker (consent-gated), `/collect`, visitor/session model, worker ingestion, coarse UA parsing (no raw UA stored)
- [x] Realtime live visitors (Socket.IO `/agent`, heartbeat presence in Redis / memory), `Yönetim → Canlı ziyaretçiler`
- [x] Traffic report + conversion funnel (sessions → engaged → CTA → form → sign-up) with date/source/device filters
- [x] Raw analytics retention sweep (`ANALYTICS_RETENTION_DAYS`, default 395) — ADR-028
- [x] Anonymous → authenticated identity linking (scenario 17), CRM timeline tests (16); form submissions → contact + lead + consent record (closes D12)
- [ ] Deferred (ADR-028): monthly partitions, daily rollup tables, GeoIP (needs MaxMind licence, D-11), program filter on funnels (needs Phase 3/4 catalog), drag-and-drop on the leads board

## Phase 3 — E-commerce & payments ✅ implemented 2026-11-25
- [x] Programs (minimal, ADR-007) + products, prices (cohort-specific, validity windows, early-bird), coupons (percent/fixed, limits, product scope), cohorts with capacity and enrollment windows
- [x] Cart (anonymous cookie → user merge on login), live re-pricing and availability per line
- [x] Checkout with billing info (individual TCKN encrypted at rest / corporate tax no), pre-information + distance-sales acceptance with versions, seat hold until `ORDER_HOLD_MINUTES`
- [x] Orders, payments, attempts, append-only payment events; iyzico Checkout Form adapter (REST, IYZWSv2) + local fake provider
- [x] Callback → server-side retrieve + verification (signature, amount, currency, basket, conversation), row-locked idempotent state machine, outbox → enrollment / CRM / e-mail / invoice
- [x] Reconciler (backoff, abandon after timeout, late-success re-check, order expiry), abandoned-checkout screen with recovery statuses and notes
- [x] Refunds (full/partial per item, enrollment revoked when an item is fully refunded), admin order screens with re-verify, revenue report
- [x] `InvoiceProvider` interface; manual provider (finance marks e-Arşiv invoices issued) until D-13 is chosen
- [x] Tests: success, failure, abandon, retry, duplicate callback, late success, refund, tamper, capacity, coupons, free order, cart merge (scenarios 6–10)
- [ ] Owner/external: iyzico sandbox run (DEPLOYMENT.md §7a), live merchant keys, legal texts for the pre-information form and distance-sales contract, e-Arşiv provider

## Phase 4 — LMS ✅ (4A delivery and 4B assessment, 2026-11-26)

### Phase 4A ✅ implemented 2026-11-26
- [x] Curriculum builder (Yönetim → Eğitim yönetimi): modules and lessons with drag-and-drop order (lessons can move between modules), lesson types, rich-text body, draft/published, required/optional, free preview, availability (fixed date or N days after enrollment, module and lesson level), prerequisites with cycle detection
- [x] Materials: private files (PDF, images, ZIP/Office, CSV/TXT; content-sniffed) stored under `private/lms/…` and streamed only after the lesson access check; YouTube/Vimeo embeds; links
- [x] Instructor scope: `lms.teach` users only see programs they are assigned to; assignment needs `lms.manage`
- [x] Live sessions per cohort: schedule, encrypted meeting link revealed from 30 min before start, reschedule (learners e-mailed, reminders re-armed), cancel with reason, recording link, attendance (present/late/absent/excused), 24 h and 1 h reminders, ICS per session and for the whole calendar
- [x] Announcements per program or cohort (optional e-mail)
- [x] Manual enrollment by e-mail (`enrollments.manage`), learner list with progress and attendance, cancellation of non-purchased enrollments
- [x] Student portal: Eğitimlerim dashboard (progress, upcoming sessions, announcements), program view with lock reasons, lesson player (content, materials, live-session join, mark complete → next lesson, resume position), Takvim with .ics export
- [x] Tests: curriculum creation (3–4), enrollment + access rules (5), progress (13), live sessions/attendance/announcements

### Phase 4B ✅ implemented 2026-11-26
- [x] Assignments per lesson: text / link / private file submissions, deadlines (fixed or N days after enrollment), late policy, attempts, return-for-revision, grading with feedback (e-mailed); a passed assignment completes its lesson
- [x] Assessment engine: reusable templates with versioning (locked once answered → new version), question types single / multi / true-false / short answer (auto with accepted answers, otherwise staff) / long answer (staff) / rating / Likert, outcome tags and pair keys; assessments per program with purpose (pre-test, lesson quiz, post-test, satisfaction), cohort, window, attempts, time limit (auto-submit), pass mark, result visibility, anonymity for surveys; autosaving attempt page; staff grading queue
- [x] Reports: pre/post per learner and per learning outcome, satisfaction (averages, distributions, comments; anonymous when set) — never mixed; CSV/XLSX export
- [x] Certificates: per-program rule (progress, best post-test, live-session attendance), automatic issue (on progress, grading, attendance), manual issue/revoke, PDF with Turkish-capable font, public verification page `/sertifika/{serial}`
- [x] Tests: pre-test (11), post-test + report (12), time limit, surveys, assignments, certificates; scoring unit tests
- [ ] Owner: protected video provider (ADR-012)

## Phase 5 — Communication ✅ (5A chat + notifications · 5B WhatsApp, invitations, push, İYS — 2026-11-27)

### Phase 5A ✅ implemented 2026-11-26 (ADR-034)
- [x] Web chat widget (pre-chat form, offline e-mail capture, typing, unread badge, reopen), agent inbox with filters/search, assignment/transfer, internal notes, tags, canned responses (“/shortcut”), read state, CRM contact matching/creation
- [x] Unified inbox (channel-aware; WhatsApp threads land here in 5B)
- [x] Notification center: in-app bell (admin, portal, site header), live over `/user`, e-mail copies, per-event preferences; LMS and order e-mails routed through it
- [x] Socket.IO Redis adapter + worker emitter
- [x] Tests: live chat (scenario 14), notifications/preferences

### Phase 5B ✅ implemented 2026-11-27 (ADR-035)
- [x] WhatsApp Cloud API: webhook verify + signature, inbound/outbound, statuses, contact matching/creation, templates sync, 24 h window, marketing consent + “DUR” opt-out, business-initiated threads (scenario 15) — verified with the local adapter; **live run needs Meta credentials (D-07)**
- [x] Proactive invitations: rules + frequency limits, personal invitations from the live visitors screen, acceptance stats
- [x] Web push (VAPID) as a notification channel with per-event opt-out
- [x] İYS hook (consent sweep, ONAY/RET, retries, admin status) — live run needs İYS access (D-14)
- [ ] WhatsApp as a notification channel; notification templates in the admin (D40 — needs approved Meta templates per event)

## Phase 6 — Optimization & hardening
### Phase 6A ✅ implemented 2026-11-29 (ADR-036)
- [x] Staff 2FA (TOTP + recovery codes, enforced for staff, admin reset)
- [x] KVKK requests end-to-end: self-service export, erasure by anonymization, correction/other, staff queue with 30-day deadline, requests logged on behalf
- [x] Retention sweep (chats, CRM activities, notifications, content restore points, exports, auth leftovers)
- [ ] Legal review handoff: retention periods, erasure scope, export contents (with the privacy policy)

### Phase 6B (first part ✅ 2026-11-30, ADR-045)
- [x] Performance budget (Lighthouse CI) — LCP/TBT/CLS budgets, fixes for cookie-banner LCP and reveal reflow
- [ ] Query review, caching
- [x] Dependency scanning (audit in CI, vulnerable packages upgraded)
- [ ] Security review (OWASP ASVS checklist), image scanning, CSP nonces (D5 — deferred, see ADR-045)
- [x] WCAG 2.2 AA audit with axe on all public pages (desktop + mobile), keyboard checks
- [ ] Authenticated pages (admin, portal) in the axe suite; manual screen-reader pass (NVDA/VoiceOver)
- [x] E2E suite in CI (Playwright)
- [ ] Load test on payments/collect/chat
- [x] Backup restore drill (automated in CI), runbooks (docs/RUNBOOKS.md)
- [ ] Production deployment verification (first Coolify deploy)

## Rough sizing

Phase 0 ≈ 2–3 weeks · Phase 1 ≈ 3 weeks · Phase 2 ≈ 3 weeks · Phase 3 ≈ 2–3 weeks · Phase 4 ≈ 4–5 weeks · Phase 5 ≈ 3 weeks · Phase 6 ≈ 2 weeks (single full-time developer-equivalent pace; AI-assisted pace will differ, the order and gates are what matter).

Rationale for order: Phase 2 before 3 so payment/checkout events land in an existing CRM timeline; Phase 3 before 4 so paid enrollment exists when the LMS ships. If launch of paid programs is urgent, Phases 3 and 4 can swap with a minimal "manual enrollment" LMS.
