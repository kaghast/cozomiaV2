# Development Status

Last updated: 2026-11-30

## Current stage

**Phase 4 — LMS (4A delivery + 4B assessment): implemented and verified locally** (2026-11-26), on branch `phase-4-lms` (4A + 4B uncommitted). Branches are stacked: `phase-2-crm-analytics` → `phase-3-commerce` → `phase-1b-cms` → `phase-4-lms`; none is merged into `main` and the repository has no git remote.
**Site design (ADR-033):** public site restyled from `_html/` — brand tokens, logo, sticky primary nav, CMS-managed header buttons and education (secondary) menu, section blocks (method, steps, bento cards, marquee, programme spotlight), programme landing pages with section subnav (uncommitted).
**Phase 5A — live chat, unified inbox, notification center (ADR-034): implemented and verified locally** (2026-11-26) on branch `phase-5-communication` (uncommitted; stacked on `phase-4-lms`).
**Phase 5B — WhatsApp Cloud API, proactive invitations, web push, İYS hook (ADR-035): implemented and verified locally** (2026-11-27) on branch `phase-5b-communication` (committed; stacked on `phase-5-communication`). WhatsApp and İYS run against local adapters; live runs need Meta (D-07) and İYS (D-14) access — see DEPLOYMENT.md §7b–7c.
**Phase 6A — staff 2FA, KVKK data requests, retention (ADR-036): implemented and verified locally** (2026-11-29) on branch `phase-6a-security-privacy` (stacked on `phase-5b-communication`).
**Owner revisions (ADR-037, 2026-11-29):** strict shared form validation (mobile phone required on registration and information forms, TCKN/VKN checksums, digits-only inputs, live phone formatting), top bar with slogan + corporate e-mail/phone, icons across site and admin, a full empty-cart page, moderate heading sizes (font now Catamaran, ADR-039).
**Header & mega menus (ADR-038, 2026-11-29):** centred main navigation (Anasayfa, Hakkımızda, LABS, Eğitimler, İletişim), LABS and Eğitimler as CMS-managed mega menus, cart icon + “Giriş yap | Kayıt ol” group; placeholder LABS landing pages published until the real ones are designed. Hakkımızda appears in the menu once its page is published.
**Menu revision (ADR-039, 2026-11-29):** Catamaran headings; content-sized mega panels with a soft slide-in; Eğitimler = soonest programme · three catalogue categories · corporate catalogue button; programme type “Ömür boyu eğitim” and `/egitimler?tur=` filter.
**Programme landing pages (ADR-040, 2026-11-29):** programmes can use a CMS page as their landing page; new sections AGENDA, MODULES, ENROLL; the workshops “Yazılımcı Gibi Düşünmek” and “UX Dedektifliği”, “Yapay Zekâ Destekli Solo Developer” and the lifelong “Kapsamlı Figma Eğitimi” added from the design files (no price/cohort yet — enrolment opens when they are added). Home: marquee hidden, gradient hero.
**Labs landing pages (ADR-043/044, 2026-11-30):** DoInteractive and BeyazTahta pages with demo / purchase request forms (request types, organisation field).
**Phase 6B, first part (ADR-045, 2026-11-30):** dependency audit clean (nodemailer 10, sharp 0.35, overrides for `effect`/`uuid`) and enforced in CI; Playwright E2E suite (`apps/e2e`) with axe WCAG 2.2 AA scans of every public page on desktop and mobile, plus a contrast re-check without decorative layers; Lighthouse CI budget; encrypted backup → restore drill in CI; operations runbooks (docs/RUNBOOKS.md). Fixed on the way: cookie banner pushed mobile LCP to 5.2 s (now server-rendered, 0.8–1.1 s), layout thrashing in the reveal effect, Zod's eval probe reported as a CSP violation, subtle text colour below 4.5:1, top bar outside landmarks.
**Footer + secure-payment strip (ADR-046, 2026-11-30):** iyzico / ETBİS / 3D Secure / Visa / Mastercard strip above every footer (site, sign-in pages, portal); redesigned dark footer.
**UI touch-ups (2026-12-01):** `/egitimler` shows only the type filters (no education subnav, no divider above the filters); the learner portal now uses the site's primary navigation and footer (shared `getSiteChrome`), with its account menu in a left sidebar (a scrolling row on mobile); the certificate verification page uses the sign-in page's warm glass style.
**Pricing (ADR-047, 2026-12-01):** price plans with early-bird tiers (N days before the normal price date); special-day discount rules under Yönetim → Fiyatlandırma; lifelong cards with “Satın al”; gift showcase and content-updates landing blocks.
**Labs & blog (ADR-049, 2026-12-01):** Labs projects collection + “Tüm Labs projeleri” page (/labs-projeleri); LABS mega menu filled from projects marked for the menu; blog removed (code, tables, menu links).
**PersonaLoop (ADR-050, 2026-12-01):** English Labs landing page /personaloop with custom mockups and an early-access list (form → CRM lead by use case); listed under LABS → Eğitim teknolojilerimiz.
**Hakkımızda (ADR-051, 2026-12-01):** /hakkimizda designed from CMS blocks (method, three divisions, principles, contact form); published by the seed over the starter placeholder, never over an edited page.
**Page export / import (ADR-052, 2026-12-01):** Yönetim → Sayfalar: “Dışa aktar” downloads a page with its images as one JSON file; “İçe aktar” brings it in as a draft (images re-uploaded or re-used, same-slug pages only after confirmation, replaced draft kept as a restore point).
**Sign in with Google (ADR-053, 2026-12-01):** “Google ile giriş yap / kayıt ol” on /giris and /kayit (OIDC + PKCE through the API); new users are created active and verified, existing accounts with the same address are linked, two-step verification still applies. Off until GOOGLE_CLIENT_ID/SECRET are set (DEPLOYMENT.md §7d-2).
**Google Analytics 4 (ADR-054, 2026-12-02):** GA4 loads only after analytics cookie consent (Consent Mode; ads signals follow the marketing choice); page views on every route change, sign_up and generate_lead events; off until GA_MEASUREMENT_ID is set (DEPLOYMENT.md §7d-3).
**PersonaLoop in Turkish (ADR-050 amended, 2026-12-02):** /personaloop, its early-access form (labels, errors, use cases), mockups, OG card and the LABS menu entry are Turkish; the seed upgrades the form and menu texts only where they are still the English defaults.
**Live discounts, price deletion, compact page builder (ADR-055, 2026-12-02):** running special-day discounts show as a sticky strip under the header and a campaign section on the home page, /egitimler and programme pages; unsold prices can be deleted (sold ones only deactivated); page sections fold to one line with an outline, copy and insert-below.
**Campaigns during early bird, chat invitations, welcome e-mail (ADR-056, 2026-12-02):** a live rule is announced even while early-bird tiers run, and the buyer gets the cheaper of the two prices; the home page has a campaign showcase with a countdown. Personal chat invitations reach the visitor again, open as a centred pop-up and start the chat at once. Every form and chat e-mail creates or matches a CRM contact and gets a one-time welcome e-mail.
**Branded e-mails, customer requests (ADR-057, 2026-12-02):** every e-mail carries the logo and the contact channels from Site ayarları. Hesabım → Taleplerim lets customers open requests that land in Formlar as "Cevap bekliyor"; staff answer or mark them answered, and the customer resolves them by rating the answer.
**Pricing rules override price plans, Google Search Console (ADR-058, 2026-12-02):** a live rule replaces early-bird tiers with the discounted normal price; tighter campaign section; Search Console verification in Site ayarları, sitemap in robots.txt, Organization/WebSite structured data.
**Google Tag Manager, ad traffic (ADR-059, 2026-12-02):** consent-gated GTM container from Site ayarları with page view, lead, sign-up and purchase events; Google Ads clicks (gclid) and keywords are recorded, and Yönetim → Reklam trafiği shows campaigns, landing pages, keywords and the orders they led to.
Next: Phase 6B remainder — load test on payments/collect/chat, authenticated (admin/portal) accessibility scans and a manual screen-reader pass, OWASP ASVS checklist, image scanning, CSP nonces (D5, see ADR-045). Payments go live only after the iyzico sandbox run (DEPLOYMENT.md §7a) and merchant approval. Payments go live only after the iyzico sandbox run (DEPLOYMENT.md §7a) and merchant approval.
Still not done: first deploy to a real Coolify server.

## Verified

| Check | Result |
|---|---|
| `build`, `typecheck`, `lint` (all packages) | ✅ |
| Dependency audit (`pnpm audit`) | ✅ no known vulnerabilities (2026-11-30) |
| E2E + accessibility (`apps/e2e`, local production build, Edge) | ✅ 59 passing — 12 public pages + programme pages render without console errors and have no axe WCAG 2.2 AA / best-practice violations (desktop and Pixel 7), contrast re-checked with gradients and pseudo-element layers off; skip link and keyboard mega menu; 404 page; empty cart; client validation on login, registration (landline refused) and the DoInteractive form; auth back button |
| Lighthouse budget (mobile, 3 runs, Chrome) | ✅ `/`, `/egitimler`, `/dointeractive`, `/iletisim`, `/giris`: performance 0.92–0.99, accessibility 1.0, LCP 0.8–1.1 s, TBT 120–340 ms, CLS 0, no console errors or browser issues |
| Backup restore drill | ⏳ script + CI step added; no `pg_dump`/Docker on this machine, so it runs first in CI |
| Tests | ✅ 151 passing — API 134 (incl. gift-programme, landing-page and mega-menu tests; 13 Phase 6A tests: TOTP vectors, staff 2FA enrolment/login/replay/lockout/recovery/admin reset, KVKK export/erasure/on-behalf requests, retention sweep; 15 Phase 5B tests: WhatsApp scenario 15, invitations, web push, İYS; 9 live chat / notification tests, incl. 6 assessment/assignment/certificate tests + 4 scoring unit tests, 6 LMS scenario tests, 6 collections/media/redirect tests, 10 commerce scenarios + 6 pricing unit tests, 14 CRM/analytics, 3 realtime, 15 CMS), validation 17, shared 3 |
| Phase 6A in the browser | ✅ (with `STAFF_MFA_REQUIRED=true` locally) staff without 2FA opening `/yonetim` is sent to Hesabım → Güvenlik → QR + manual key shown → first code turns it on, recovery codes shown once → admin works in the same session; sign out → login asks for the code, a wrong code is refused, the right one opens the admin; user page shows “2FA açık”; KVKK screen: request logged for a test contact by e-mail → 30-day deadline → anonymized (contact, chat and messages replaced in the database); Gizlilik page prepares a copy and the JSON downloads with the expected sections. Found and fixed: summary labels in English, “continue to admin” button lost after the page refresh, portal header wrapping with the new links. Afterwards the test 2FA was removed and the flag turned off again |
| Phase 5B in the browser | ✅ signed inbound WhatsApp webhook → thread appears live in the inbox with the WhatsApp label → agent reply delivered by the fake adapter with live status; templates synced and listed with approval state; İYS sweep reported 2 consents; invitation rule created → consented visitor on `/egitimler` gets the invitation after the delay; agent invites a visitor from the live list → shown instantly with the agent's name → accepting opens a new chat starting with the invitation, assigned to that agent; notifications page shows the push card (blocked in the embedded browser) and the “Anlık” column. Found and fixed: delivery status arriving before the message, invitations blocked for visitors with a closed chat, re-invite button hidden after an answered invitation |
| Phase 4B in the browser | ✅ template created in the question builder → published as the program's pre-test → learner takes it (autosave, submit) → result 100 % with the correct answer revealed; certificate rule switched on → the qualifying learner gets a certificate automatically; PDF renders correctly (Turkish letters, serial, verification link); public `/sertifika/{serial}` shows it as valid |
| Phase 4A in the browser | ✅ admin adds a module and lesson, writes content, publishes, uploads a PDF (stored privately); plans a live session 10 min ahead → learner dashboard shows it with "Derse katıl" (inside the 30-min window); program view with lock state and a staff-only draft label; lesson player with join button, content and material; PDF download 200 for the learner / 401 without a session; "Dersi tamamladım" → progress 100 %; no CSP violations. Found and fixed: download file names were hidden by CORS (`content-disposition` now exposed) |
| Phase 1B in the browser | ✅ admin creates a published project (Turkish title → slug) → `/projeler/…` renders; generated OG card shows Turkish letters correctly; two images dropped on the media library upload in parallel with progress; focal point set by clicking, crop previews follow, saved; page blocks reorder by drag-and-drop; new "Koleksiyon listesi" block in the picker; login, admin and public pages run under the new CSP without violations |
| Scenarios 6–10 | ✅ success, failure + retry, abandon + seat release, late success, duplicate callback, refund (partial/full), tampered response, capacity, coupons, free order, cart merge |
| Browser, local API + web (fake provider) | ✅ admin creates a program, cohort (capacity 12) and price → `/egitimler` lists it → cart (KDV shown) → checkout with billing + contracts → test payment page: declined → result page with bank message → "Tekrar dene" → success → result page, cart cleared; admin order detail with both attempts and the full event log; revenue report; abandoned list excludes the recovered order |
| iyzico sandbox | ⚠️ **not run** (no credentials) — adapter and signature scheme unverified against the real API |
| Docker images / Coolify deploy | ⚠️ not run (no Docker on this machine) |
| Worker + real Redis | ⚠️ not run (inline jobs; reconciler runs in the api process locally) |

Critical scenarios covered: 1–18 (15 against the local WhatsApp adapter; not yet against Meta).

Bugs found and fixed during Phase 3 (pre-existing): every timestamp was stored shifted by the DB session time zone (local Postgres runs Europe/Istanbul; now pinned to UTC — **local dev data written before this fix is off by 3 hours**); the outbox dispatcher's 5 s transaction timeout was too short for batches with handlers (now 60 s, batch 20).

## Decisions needed from the project owner

1. **Brand assets** → `brand/` (UI still uses provisional tokens and a text wordmark).
2. **Content**: real copy for Hakkımızda, Hizmetler, Kurumsal eğitim, SSS (seeded as drafts with `[İçerik eklenecek]`).
3. **Legal texts**: KVKK notice (published, marked draft), privacy policy, cookie policy, terms (drafts) — need counsel.
4. **Object storage**: keep local volume storage on the Coolify host, or choose an S3-compatible provider/CDN.
5. **Notification e-mail** for form submissions (set per form in Yönetim → Site ayarları), plus SMTP provider.
6. **iyzico**: sandbox keys for the staging test run, then the live merchant account (needs the company documents and published legal pages).
7. **Legal texts for checkout**: pre-information form (`/on-bilgilendirme-formu`) and distance-sales contract (`/mesafeli-satis-sozlesmesi`) are seeded as drafts; publish them and bump the `commerce.legalVersions` setting (database row, no editor yet — D26) when counsel delivers.
8. **e-Arşiv / invoicing provider** (D-13) — until then finance marks invoices issued by hand on each order.
9. **MaxMind GeoLite2 licence key** (free account) if country/city in analytics is wanted (D-11). Until then no location data is collected.
10. **Analytics retention** (default 13 months raw data) — confirm with counsel together with the cookie policy.
11. Still open: Coolify server/domains, backup bucket + age key, video provider (ADR-012), invoicing (e-Arşiv).

## How to run locally

See [DEPLOYMENT.md §8](DEPLOYMENT.md#8-local-development-quickstart). On this machine: `pnpm db:local`, `.env` filled with local-only secrets, `.claude/launch.json` defines `api` and `web`. Test logins: `.local/DEV-ACCOUNTS.md` (git-ignored; regenerate with `node --env-file=.env infrastructure/scripts/dev-accounts.mjs`). Uploaded files: `.local/storage`.

## Incomplete features / technical debt

| # | Item | Plan |
|---|---|---|
| D1 | OpenAPI lacks response schemas → typed client deferred (ADR-009) | add response schemas; then generate |
| D2 | Module-boundary lint rule not enforced (now 5 API modules; CRM/analytics import each other only via exported services) | `eslint-plugin-boundaries` before Phase 3 |
| D3 | Role/permission cache per process (30 s) | Redis pub/sub invalidation when api > 1 replica |
| ~~D4~~ | ~~Public pages dynamic because of `/me` in header~~ | **closed in 1A** (client-side account menu) |
| D5 | CSP without nonces (`'unsafe-inline'` scripts; origins pinned) | kept for now — ADR-045 (nonces would make every page dynamic); revisit with Next's cache components / PPR |
| D6 | E-mail templates in code | Phase 5 |
| D7 | Turborepo fails on this Windows machine (broken global `pnpm.cmd` shim); `pnpm -r run …` works | machine-local |
| D8 | API image keeps workspace layout | Phase 6 |
| ~~D10~~ | ~~Google OAuth flow not implemented~~ | **closed** (ADR-053; web only — the mobile app needs its own client and a native flow) |
| ~~D11~~ | ~~Staff 2FA~~ | **closed in 6A** (ADR-036) |
| ~~D12~~ | ~~Form marketing consent not tied to a person~~ | **closed in Phase 2** (consent record per contact on form sync) |
| ~~D13~~ | ~~Block reordering via buttons only~~ | **closed in 1B** (drag handle + buttons) |
| ~~D14~~ | ~~`content_revisions` grows without pruning~~ | **closed in 6A** (restore points beyond 50 per translation are pruned; published kept) |
| D15 | Media backup excludes `private/` and is not encrypted (public files only today) | encrypted target before Phase 4 stores private files |
| D16 | Schedule promotion runs in every api/worker process (idempotent, but duplicated work) | move to a single BullMQ repeatable job when Redis is mandatory everywhere |
| D17 | Media `alt`/`caption` are single-language columns (ADR-008 expects translations) | add `media_translations` with the English locale |
| D18 | Analytics tables not partitioned; no daily rollups (reports read raw tables) | ADR-028 triggers: partitions at ~20 M events, rollups before data reaches 13 months or report p95 > 1 s |
| D19 | No GeoIP | when the MaxMind licence exists (owner) |
| D20 | Leads board moves cards by select/buttons, no drag-and-drop | reuse `components/admin/cms/sortable.tsx` (cross-column drop needed) |
| D21 | Socket.IO without Redis adapter (`/agent` polls shared presence) | add `@socket.io/redis-adapter` with chat in Phase 5 |
| D22 | ICU `tr-TR` collation applies only to freshly initialized databases (compose `POSTGRES_INITDB_ARGS`) | production volume is created fresh; an older dev volume must be recreated (`pnpm db:local` creates ICU databases only when missing) |
| D23 | Funnel has no program filter | Phase 3/4 (catalog exists then) |
| D24 | Programs are single-language with a plain-text description | Phase 4 program builder (rich text, translations) |
| D25 | Program seats are one per buyer (no multi-seat corporate purchase in the cart) | corporate sales stay manual via CRM leads; revisit with Phase 4 |
| D26 | Legal-version strings are a database setting without an editor | small admin field when the legal texts arrive |
| D27 | No e-mail for failed/abandoned payments to the buyer (staff follow up from the abandoned list) | Phase 5 notification center |
| D28 | Collection items have no revisions or scheduled publishing (pages/posts do) | add if editors need it |
| D29 | Inline FAQ/testimonial blocks and the collections coexist (two ways to show FAQs) | migrate inline content into collections when real content arrives, then hide the inline blocks |
| D30 | Generated OG cards use the default font (Geist) and provisional colours | switch to brand font/colours with the brand assets |
| D31 | Course video is YouTube/Vimeo embed, not protected streaming | ADR-012 provider decision (owner), then a `VIDEO` adapter |
| D32 | No per-user calendar subscription URL (ICS is a download) | add a tokenised feed URL if learners ask |
| D33 | Lessons have no revisions; editing a published lesson changes it immediately | add drafts/revisions if instructors need them |
| D34 | Live-session reminders and announcements are e-mail only | Phase 5 notification center (in-app, push, WhatsApp) |
| D35 | Multiple-choice questions have no partial credit | add a per-question "partial" option if instructors ask |
| D36 | No question bank / random question selection | later, if tests need pools |
| D37 | Certificate PDFs use a provisional font and layout (Geist, OFL) | brand typeface/design with the brand assets; consider storing issued PDFs |
| D38 | Report screens query live tables (no materialized views yet, DATABASE §13) | add views if reports slow down |
| D39 | No conversation participants table; read state lives on the conversation | add if multi-agent watchers are needed |
| D40 | Notification templates live in code (no admin editor yet); no delivery log table; WhatsApp is not a notification channel yet | needs approved Meta templates per event |
| D41 | Chat attachments not supported (text only) | add with media scanning |
| D42 | WhatsApp media is referenced (id + caption), not downloaded; agents can't send media | add with media scanning (D41) |
| D43 | One WhatsApp number per installation, credentials in env (no `whatsapp_accounts` / `integration_secrets`) | add tables if several numbers are needed |
| D44 | İYS source mappings (ADMIN, WHATSAPP) and WhatsApp-as-MESAJ need legal confirmation; consents changed directly in İYS are not pulled back | legal review (R-05); pull sync later |
| D45 | KVKK export is a single JSON file (SECURITY §4.5 mentions JSON + CSV zip); uploaded submission files are listed by name, not included | add CSV/zip and files if counsel or users ask |
| D46 | Erasure keeps order billing snapshots and append-only consent/audit rows; enrolments stay (anonymized user) | confirm scope with counsel (retention periods, tax-law basis) |
| D47 | No KVKK request deadline reminder (overdue count is shown on the screen only) | daily reminder notification to privacy staff if needed |
| ~~D48~~ | ~~Gift programmes not granted automatically~~ | **closed** (ADR-041: gift programmes, granted on payment, ended on full refund) |
