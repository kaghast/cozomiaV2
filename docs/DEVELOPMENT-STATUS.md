# Development Status

Last updated: 2026-11-25

## Current stage

**Phase 0 — Foundation: implemented and verified locally.** Architecture approved by the project owner on 2026-11-25.
Not yet done: the first deploy to a real Coolify server (no server/Docker available during development).

## Verified

| Check | Result |
|---|---|
| `build` (shared, validation, database, api, web) | ✅ |
| `typecheck` all packages | ✅ |
| `lint` all packages (ESLint 10, typescript-eslint) | ✅ 0 problems |
| Tests | ✅ 29 passing — api 20 integration + 3 unit, validation 3, shared 3 |
| `next build` production | ✅ 17 routes |
| Manual browser run (API + web, local Postgres) | ✅ register → verification mail → verify → login → account (profile save, sessions) → admin users/roles/audit, role change audited |
| Silent session refresh in web proxy (only refresh cookie present) | ✅ page renders, rotated cookies set |
| Docker images / Coolify deploy | ⚠️ **not run** — no Docker on the dev machine; CI workflow builds the images |
| Worker with real Redis/BullMQ | ⚠️ **not run** — no Redis on the dev machine; inline job mode was exercised instead |

Critical test scenarios covered so far: **1** (registration), **2** (login/logout), **18** (unauthorized admin access).

## Decisions needed from the project owner

1. **Brand assets** → `brand/` (logo SVGs, colors, fonts). The UI uses provisional neutral tokens and a text wordmark; PWA icons are neutral placeholders.
2. **Coolify server + domains** (`cozomia.com`, `api.cozomia.com`?) for the first staging deploy.
3. **SMTP provider** for transactional mail (needed for staging; production refuses to boot without SMTP).
4. **Backup target**: an S3-compatible bucket at a different provider than primary storage, and an `age` key pair kept off the server.
5. Still open from the proposal: video provider (ADR-012), object storage provider, invoicing (e-Arşiv) approach.
6. **Legal text**: the KVKK privacy notice at `/kvkk/aydinlatma-metni` is a marked draft with placeholders; registration records acknowledgement of version `2026-01`.

## How to run locally

See [DEPLOYMENT.md §8](DEPLOYMENT.md#8-local-development-quickstart). On this machine: `pnpm db:local` (embedded PostgreSQL on :54329), `.env` already filled with local-only secrets; `.claude/launch.json` defines `api` and `web` preview servers.
Dev admin: `deniz.test@cozomia.test` (local DB only, promoted to SUPER_ADMIN for testing).

## Incomplete features / technical debt

| # | Item | Plan |
|---|---|---|
| D1 | OpenAPI lacks response schemas → typed client generation deferred (ADR-009) | add response DTO schemas as modules grow; then generate client |
| D2 | Module-boundary lint rule not enforced yet (only 2 API modules) | `eslint-plugin-boundaries` before Phase 2 |
| D3 | Role/permission cache is per-process (30 s); no cross-replica invalidation | Redis pub/sub invalidation when api scales >1 replica |
| D4 | Public pages are dynamic because the header calls `/me` server-side | Phase 1: static/ISR public pages + client-side account menu |
| D5 | No nonce-based CSP on the web app yet (security headers only) | Phase 1 |
| D6 | E-mail templates are code (Turkish), not DB-managed | Phase 5 notification templates |
| D7 | Turborepo on this Windows machine fails because the global `pnpm.cmd` shim is broken when spawned from `cmd`; `pnpm -r run …` works | machine-local; CI uses Linux. Reinstalling pnpm via the official installer should fix it |
| D8 | API Docker image keeps workspace layout (`/repo`) rather than a pruned bundle | optimize image size in Phase 6 |
| D9 | Health `redis: "disabled"` in inline mode counts as healthy (dev only; production requires Redis) | — |
| D10 | Google OAuth: table exists, flow not implemented | when credentials are available |
| D11 | Staff 2FA | Phase 6 |
