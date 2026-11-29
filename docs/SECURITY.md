# Cozomia — Security & KVKK Design

Status: **Approved 2026-11-25; Phase 0 + 6A controls implemented (see §7)**
Last updated: 2026-11-29

> This document describes technical and operational controls. It is **not legal advice**. KVKK compliance requires review by a qualified Turkish data-protection lawyer; the platform provides the configurable workflows that such a review will rely on.

## 1. Threat model (top risks)

| # | Threat | Primary controls |
|---|---|---|
| T1 | Paid access without payment | Server-side iyzico retrieve + signature/amount/basket verification; enrollment only from verified state transition; no client-reported status accepted |
| T2 | Duplicate/forged payment callbacks | Idempotent state machine with row lock; unique provider token; callback only carries a token, truth always fetched from iyzico |
| T3 | Account takeover | Argon2id, rate-limited login, refresh rotation + reuse detection, session revoke, optional 2FA (TOTP) for staff roles (Phase 6) |
| T4 | Privilege escalation / IDOR | Deny-by-default global guard, permission decorator per route, resource policies (ownership checks), RBAC tests for every admin route |
| T5 | Personal-data leakage (CRM/LMS) | Private bucket + presigned URLs after permission check, no public caching of private responses, field-level encryption for TCKN / meeting links / tokens, PII redaction in logs |
| T6 | Webhook spoofing (WhatsApp, iyzico) | `X-Hub-Signature-256` HMAC verification with app secret; iyzico response signature verification; replay dedupe by external id |
| T7 | XSS via CMS/rich text/chat | Rich text stored as structured JSON (TipTap), rendered via allow-listed nodes; chat rendered as text; strict CSP with nonces |
| T8 | Malicious uploads | Presigned upload with size limit, server-side magic-byte MIME check, image re-encode via sharp, SVG disallowed for untrusted uploaders, AV scan hook (ClamAV optional) |
| T9 | Tracking without consent | Tracker script not loaded until analytics consent; server rejects analytics events lacking a consent flag |

## 2. Application controls

- **Passwords:** Argon2id (memory 19 MiB, t=2, p=1 per OWASP baseline; tuned in Phase 0). Breached-password check (k-anonymity HIBP API) optional.
- **Tokens:** JWT access 15 min (HS256, `JWT_SECRET`; ADR-018); refresh opaque 256-bit, stored SHA-256 hashed, single-use rotation with 10 s race grace, family revocation on reuse; sliding 14 days, absolute 60 days.
- **Cookies:** `__Host-`/`__Secure-` prefixes where possible, `HttpOnly`, `Secure`, `SameSite=Lax`; CSRF double-submit token for cookie-authenticated mutations.
- **Rate limiting:** Redis-backed `@nestjs/throttler` buckets — auth (5/min/IP+email), collect endpoint, chat messages, form submissions, password reset.
- **Validation:** Zod on every input, `whitelist` semantics (unknown keys stripped/rejected).
- **SQL injection:** Prisma parameterized queries; raw SQL only through `Prisma.sql` tagged templates; lint rule forbidding `$queryRawUnsafe`.
- **Headers:** Helmet on API; Next.js middleware sets CSP (nonce-based), HSTS (preload after go-live), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **CORS:** allow-list of exact origins from env (`WEB_ORIGIN`, future mobile has no CORS need).
- **Secrets:** only env vars (Coolify secrets). Integration credentials entered in the admin UI are encrypted with AES-256-GCM using `ENCRYPTION_KEY` (versioned for rotation) and never returned to the frontend (write-only fields).
- **Audit log:** role/permission changes, refunds, manual enrollment, exports, impersonation (if ever added), settings/integration changes, DSAR actions, deletion/anonymization, payment status overrides.
- **Logging:** pino redaction paths for `password`, `token`, `authorization`, `cookie`, `cardNumber`, `tckn`, `email` (hashed in logs), `phone`.

## 3. Data classification

| Class | Examples | Handling |
|---|---|---|
| Public | CMS content, program catalog | cacheable |
| Internal | analytics rollups, CRM pipeline config | auth required |
| Personal | name, email, phone, progress, chat | RBAC, export/delete workflows, retention |
| Sensitive-financial | billing identity (TCKN/tax no), refund data | field-level encryption, restricted permission `payments.read` |
| Never stored | card PAN/CVV, passwords in plain text, form fields marked sensitive, keystrokes, session recordings | — |

KVKK "special categories" (health, religion, biometrics, etc.) are **not collected**. Free-text fields carry a UI warning not to enter such data.

## 4. KVKK workflows

1. **Aydınlatma metni** (privacy notice) and **çerez politikası** — CMS legal pages with versioning; the version shown is recorded in consent records.
2. **Cookie/analytics consent** — banner with equal-weight "Kabul et" / "Reddet" / "Tercihler"; categories: necessary, analytics, marketing. Non-essential scripts load only after consent. Withdrawal available any time (footer link + portal).
3. **Açık rıza** for communication — separate, unticked checkboxes for email/SMS/WhatsApp marketing; stored in `consent_records` with evidence. Transactional messages (order confirmation, lesson reminders) are not marketing.
4. **İYS** (İleti Yönetim Sistemi) — commercial electronic messages require registration of consents in İYS; integration point reserved (Phase 5), see EXTERNAL-DEPENDENCIES R-05.
5. **Data subject requests** (KVKK Art. 11) — portal self-service for export (JSON + CSV zip), correction requests, deletion requests; admin queue with 30-day SLA tracking.
6. **Deletion vs anonymization** — accounts with financial records cannot be fully deleted (Turkish tax law retention, typically 10 years for commercial books); those are **anonymized** (PII replaced, ledger kept). Pure leads/visitors are deleted.
7. **Retention** — configurable per category (defaults proposed: raw analytics 13 months, rollups indefinite, chat 3 years, CRM activities 3 years after last interaction, audit logs 5 years, financial 10 years) — **to be confirmed by legal counsel**.
8. **Cross-border transfer** — any provider outside Türkiye (email SaaS, S3 region, Meta, video CDN, Sentry) is a transfer under the amended KVKK Art. 9 (2024); requires standard contractual clauses and notification to the Authority. Provider choices are tracked in EXTERNAL-DEPENDENCIES.md.
9. **VERBİS** registration — operational obligation for the data controller; documented, not automated.

## 5. E-commerce legal content (configurable, legal review required)

- Mesafeli Satış Sözleşmesi and Ön Bilgilendirme Formu shown and accepted at checkout; accepted versions snapshotted on the order.
- Right-of-withdrawal (cayma hakkı) rules for services and digital content are configurable per product type; refund workflow supports them.

## 6. Infrastructure controls

- Only `web` and `api` attached to the Coolify proxy network; Postgres/Redis on the internal network, no published ports.
- Containers run as non-root, read-only root filesystem where feasible, `no-new-privileges`.
- Postgres: SCRAM auth, dedicated app role without superuser; separate migration role.
- Redis: password (`requirepass`), not exposed.
- Backups: encrypted (age/gpg) nightly `pg_dump` to off-site S3, 30 daily + 12 monthly; restore tested quarterly (DEPLOYMENT.md).
- Dependency hygiene: `pnpm audit` + Renovate/Dependabot; container image scanning (Trivy) in CI.

## 7. Implementation status (Phase 0)

| Control | Status | Where |
|---|---|---|
| Argon2id hashing, timing-equalized login | Done | `apps/api/src/modules/identity/password.service.ts` |
| Refresh rotation + reuse detection | Done, tested | `session.service.ts`, `test/auth.test.ts` |
| Deny-by-default guard, permission decorator | Done, tested | `auth.guard.ts`, `test/rbac.test.ts` |
| CSRF double-submit for cookie auth | Done, tested | `auth.guard.ts` |
| Rate limiting (Redis-backed when available) | Done, tested | `common/throttle/*` |
| No account enumeration (register/forgot/resend) | Done, tested | `auth.service.ts` |
| Problem+json errors without stack traces | Done | `common/http/problem.filter.ts` |
| Log redaction, no headers/query strings in access logs | Done | `common/logging/logger.ts`, `bootstrap.ts` |
| Append-only audit log & consent records (DB triggers) | Done, tested | migration `init_identity_system` |
| Helmet headers (API), security headers (web) | Done | `bootstrap.ts`, `next.config.ts` |
| Nonce-based CSP for the web app | **Deferred** | ADR-027 (conflicts with ISR) |
| Upload validation: content sniffing, re-encode, EXIF/GPS stripping, size cap while receiving, SVG refused | Done, tested | `modules/cms/media.service.ts` |
| Rich text allow-list (validated on save, allow-list renderer, safe hrefs only) | Done, tested | `validation/rich-text.ts`, `web/components/content/rich-text.tsx` |
| Open-redirect and loop protection for CMS redirects | Done, tested | `validation/cms.ts`, `redirects.service.ts` |
| Public form spam controls (honeypot, per-IP limit) | Done, tested | `site.service.ts`, `public.controller.ts` |
| Cookie consent before non-essential cookies; consent evidence stored | Done, tested | `consent-banner.tsx`, `consent_records` |
| Third-party video loads only on click (youtube-nocookie / Vimeo dnt) | Done | `video-embed.tsx` |
| Form submissions visible only with CRM permissions; IP stored only as peppered hash | Done, tested | `cms.controllers.ts` |
| Staff 2FA (TOTP + recovery codes, enforced for staff) | Done, tested (ADR-036) | `identity/mfa.service.ts`, `common/security/totp.ts`, `test/security-privacy.test.ts` |
| KVKK requests: export, erasure (anonymization), correction; retention sweep | Done, tested (ADR-036) | `modules/privacy/*` |
| Field-level encryption helper | Done (TCKN, TOTP secrets) | `common/security/crypto.ts` |
