# Development Status

Last updated: 2026-11-25

## Current stage

**Phase 1A — Public website & CMS: implemented and verified locally.** Phase 0 (foundation) done earlier the same day.
Next: Phase 1B (remaining CMS collections, see DEVELOPMENT-ROADMAP.md) or Phase 2 (CRM & analytics) — owner's call.
Still not done: first deploy to a real Coolify server.

## Verified

| Check | Result |
|---|---|
| `build`, `typecheck`, `lint` (all packages) | ✅ |
| Tests | ✅ 55 passing — API 39 (incl. 15 CMS integration), validation 13, shared 3 |
| `next build` with the API unreachable (Docker build condition) | ✅ CMS pages/posts are ISR, home & sitemap render per request |
| Browser, local API + web | ✅ CMS home renders; header/footer from CMS menus; cookie banner (reject recorded, links only to published policies); contact form submission; admin: edit draft page with block editor + TipTap → save → publish → live page appears and joins the menu; API→web revalidation job completed; blog list/post with responsive WebP images, category, author, reading time |
| Phase 0 flows | ✅ unchanged (auth, RBAC, audit) |
| Docker images / Coolify deploy | ⚠️ not run (no Docker on this machine); CI builds images |
| S3 storage driver | ⚠️ implemented, not run against a real bucket (local driver used) |
| Worker + real Redis | ⚠️ not run (inline job mode used) |

Critical scenarios covered: 1, 2, 18 (Phase 0). Phase 1 adds content publishing, media and form workflows (not numbered in the master list).

## Decisions needed from the project owner

1. **Brand assets** → `brand/` (UI still uses provisional tokens and a text wordmark).
2. **Content**: real copy for Hakkımızda, Hizmetler, Kurumsal eğitim, SSS (seeded as drafts with `[İçerik eklenecek]`).
3. **Legal texts**: KVKK notice (published, marked draft), privacy policy, cookie policy, terms (drafts) — need counsel.
4. **Object storage**: keep local volume storage on the Coolify host, or choose an S3-compatible provider/CDN.
5. **Notification e-mail** for form submissions (set per form in Yönetim → Site ayarları), plus SMTP provider.
6. Still open: Coolify server/domains, backup bucket + age key, video provider (ADR-012), invoicing (e-Arşiv).

## How to run locally

See [DEPLOYMENT.md §8](DEPLOYMENT.md#8-local-development-quickstart). On this machine: `pnpm db:local`, `.env` filled with local-only secrets, `.claude/launch.json` defines `api` and `web`. Test logins: `.local/DEV-ACCOUNTS.md` (git-ignored; regenerate with `node --env-file=.env infrastructure/scripts/dev-accounts.mjs`). Uploaded files: `.local/storage`.

## Incomplete features / technical debt

| # | Item | Plan |
|---|---|---|
| D1 | OpenAPI lacks response schemas → typed client deferred (ADR-009) | add response schemas; then generate |
| D2 | Module-boundary lint rule not enforced (now 3 API modules) | `eslint-plugin-boundaries` before Phase 2 |
| D3 | Role/permission cache per process (30 s) | Redis pub/sub invalidation when api > 1 replica |
| ~~D4~~ | ~~Public pages dynamic because of `/me` in header~~ | **closed in 1A** (client-side account menu) |
| D5 | No nonce/hash CSP | ADR-027, Phase 1B/6 |
| D6 | E-mail templates in code | Phase 5 |
| D7 | Turborepo fails on this Windows machine (broken global `pnpm.cmd` shim); `pnpm -r run …` works | machine-local |
| D8 | API image keeps workspace layout | Phase 6 |
| D10 | Google OAuth flow not implemented | when credentials exist |
| D11 | Staff 2FA | Phase 6 |
| D12 | Marketing consent ticked on public forms is stored on the submission, not yet as a `consent_records` row tied to a person | Phase 2 (CRM contacts own consents) |
| D13 | Block reordering via buttons only (no drag-and-drop) | Phase 1B |
| D14 | `content_revisions` grows without pruning | retention rule (e.g. keep last 50 + all published) in Phase 6 |
| D15 | Media backup excludes `private/` and is not encrypted (public files only today) | encrypted target before Phase 4 stores private files |
| D16 | Schedule promotion runs in every api/worker process (idempotent, but duplicated work) | move to a single BullMQ repeatable job when Redis is mandatory everywhere |
| D17 | Media `alt`/`caption` are single-language columns (ADR-008 expects translations) | add `media_translations` with the English locale |
