# Development Status

Last updated: 2026-11-25

## Current stage

**Phase 2 — CRM & analytics: implemented and verified locally** (2026-11-25). Phase 0 and Phase 1A were completed earlier the same day.
Next: Phase 3 (e-commerce & payments) or Phase 1B (remaining CMS collections) — owner's call.
Still not done: first deploy to a real Coolify server.

## Verified

| Check | Result |
|---|---|
| `build`, `typecheck`, `lint` (all packages) | ✅ |
| Tests | ✅ 72 passing — API 56 (incl. 15 CMS, 14 CRM/analytics, 3 realtime), validation 13, shared 3 |
| Browser, local API + web | ✅ consent → tracker → **Canlı ziyaretçiler** updates live without reload (page, utm source, device); **Web analitiği** traffic report + conversion funnel with source/device filters; no console errors. CRM screens are covered by API integration tests; not re-walked in the browser in this pass |
| Realtime auth | ✅ anonymous and non-`analytics.read` sockets refused; logged-out session disconnected on revalidation (tests) |
| Docker images / Coolify deploy | ⚠️ not run (no Docker on this machine); CI builds images |
| S3 storage driver | ⚠️ implemented, not run against a real bucket (local driver used) |
| Worker + real Redis | ⚠️ not run (inline job mode + in-memory presence used); Redis presence code path untested locally |

Critical scenarios covered: 1, 2, 16, 17, 18.

## Decisions needed from the project owner

1. **Brand assets** → `brand/` (UI still uses provisional tokens and a text wordmark).
2. **Content**: real copy for Hakkımızda, Hizmetler, Kurumsal eğitim, SSS (seeded as drafts with `[İçerik eklenecek]`).
3. **Legal texts**: KVKK notice (published, marked draft), privacy policy, cookie policy, terms (drafts) — need counsel.
4. **Object storage**: keep local volume storage on the Coolify host, or choose an S3-compatible provider/CDN.
5. **Notification e-mail** for form submissions (set per form in Yönetim → Site ayarları), plus SMTP provider.
6. **MaxMind GeoLite2 licence key** (free account) if country/city in analytics is wanted (D-11). Until then no location data is collected.
7. **Analytics retention** (default 13 months raw data) — confirm with counsel together with the cookie policy.
8. Still open: Coolify server/domains, backup bucket + age key, video provider (ADR-012), invoicing (e-Arşiv).

## How to run locally

See [DEPLOYMENT.md §8](DEPLOYMENT.md#8-local-development-quickstart). On this machine: `pnpm db:local`, `.env` filled with local-only secrets, `.claude/launch.json` defines `api` and `web`. Test logins: `.local/DEV-ACCOUNTS.md` (git-ignored; regenerate with `node --env-file=.env infrastructure/scripts/dev-accounts.mjs`). Uploaded files: `.local/storage`.

## Incomplete features / technical debt

| # | Item | Plan |
|---|---|---|
| D1 | OpenAPI lacks response schemas → typed client deferred (ADR-009) | add response schemas; then generate |
| D2 | Module-boundary lint rule not enforced (now 5 API modules; CRM/analytics import each other only via exported services) | `eslint-plugin-boundaries` before Phase 3 |
| D3 | Role/permission cache per process (30 s) | Redis pub/sub invalidation when api > 1 replica |
| ~~D4~~ | ~~Public pages dynamic because of `/me` in header~~ | **closed in 1A** (client-side account menu) |
| D5 | No nonce/hash CSP | ADR-027, Phase 1B/6 |
| D6 | E-mail templates in code | Phase 5 |
| D7 | Turborepo fails on this Windows machine (broken global `pnpm.cmd` shim); `pnpm -r run …` works | machine-local |
| D8 | API image keeps workspace layout | Phase 6 |
| D10 | Google OAuth flow not implemented | when credentials exist |
| D11 | Staff 2FA | Phase 6 |
| ~~D12~~ | ~~Form marketing consent not tied to a person~~ | **closed in Phase 2** (consent record per contact on form sync) |
| D13 | Block reordering via buttons only (no drag-and-drop) | Phase 1B |
| D14 | `content_revisions` grows without pruning | retention rule (e.g. keep last 50 + all published) in Phase 6 |
| D15 | Media backup excludes `private/` and is not encrypted (public files only today) | encrypted target before Phase 4 stores private files |
| D16 | Schedule promotion runs in every api/worker process (idempotent, but duplicated work) | move to a single BullMQ repeatable job when Redis is mandatory everywhere |
| D17 | Media `alt`/`caption` are single-language columns (ADR-008 expects translations) | add `media_translations` with the English locale |
| D18 | Analytics tables not partitioned; no daily rollups (reports read raw tables) | ADR-028 triggers: partitions at ~20 M events, rollups before data reaches 13 months or report p95 > 1 s |
| D19 | No GeoIP | when the MaxMind licence exists (owner) |
| D20 | Leads board moves cards by select/buttons, no drag-and-drop | with D13 (shared DnD component) |
| D21 | Socket.IO without Redis adapter (`/agent` polls shared presence) | add `@socket.io/redis-adapter` with chat in Phase 5 |
| D22 | ICU `tr-TR` collation applies only to freshly initialized databases (compose `POSTGRES_INITDB_ARGS`) | production volume is created fresh; an older dev volume must be recreated (`pnpm db:local` creates ICU databases only when missing) |
| D23 | Funnel has no program filter | Phase 3/4 (catalog exists then) |
