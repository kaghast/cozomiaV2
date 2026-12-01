# Cozomia — API Design

Status: **PROPOSAL — awaiting approval**
Last updated: 2026-11-25

## 1. Conventions

- Base URL: `https://api.<domain>/api/v1` (internal: `http://api:4000/api/v1`).
- JSON only, UTF-8, ISO-8601 timestamps in UTC, money as `{ amountMinor, currency }`.
- Success: `{ "data": …, "meta": { "page": …, "nextCursor": … } }`.
- Error: RFC 9457 problem details:
  ```json
  { "type": "https://docs.cozomia.com/errors/validation", "title": "Doğrulama hatası",
    "status": 422, "code": "VALIDATION_FAILED", "errors": [{ "path": "email", "message": "…" }],
    "requestId": "…" }
  ```
  `title`/`message` localized by `Accept-Language` (tr default); `code` stable for clients.
- Pagination: `?limit=20&cursor=…` (timelines, messages, events) or `?page=1&pageSize=25` (admin tables). Max page size 100.
- Filtering/sorting: `?filter[status]=ACTIVE&filter[createdAt][gte]=2026-01-01&sort=-createdAt,name`. Allowed fields are whitelisted per endpoint.
- Idempotency: `Idempotency-Key` header required on payment attempt creation, refunds, order creation.
- Auth: `Authorization: Bearer <access>` (mobile) or cookies (web). `X-Client: web|mobile`.
- Versioning: URI version; breaking changes → `/api/v2` with 6-month overlap.
- OpenAPI 3.1 generated from Zod schemas; `packages/api-client` regenerated in CI and type-checked against web.

## 2. Resource map (v1)

| Area | Endpoints (abridged) | Permission |
|---|---|---|
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/verify-email`, `/auth/password/forgot`, `/auth/password/reset`, `GET/DELETE /auth/sessions[/:id]`, `GET /auth/oauth/providers`, `GET /auth/oauth/google` (+ `/callback`; browser redirects, ADR-053) | public / self |
| Auth: 2FA | `POST /auth/login` → `{ mfaRequired, challengeToken }` when 2FA is on, `POST /auth/login/mfa` (code or recovery code); `GET /me/mfa`, `POST /me/mfa/setup`, `/me/mfa/enable`, `/me/mfa/disable`, `/me/mfa/recovery-codes`; admin `DELETE /admin/users/:id/mfa` | public / self / `users.manage` |
| KVKK requests | `GET/POST /me/data-requests`, `GET /me/data-requests/:id/export`; staff `GET/POST /privacy/data-requests`, `GET/PATCH /privacy/data-requests/:id`, `POST /privacy/data-requests/:id/erase`, `GET/POST /privacy/data-requests/:id/export`, `POST /privacy/retention/run` | self / `privacy.manage` |
| Me | `GET/PATCH /me`, `GET /me/enrollments`, `/me/calendar`, `/me/orders`, `/me/certificates`, `/me/notifications`, `/me/consents`, `POST /me/data-requests` | self |
| Public content | `GET /public/pages/:slug`, `/public/posts`, `/public/programs`, `/public/programs/:slug`, `/public/products`, `/public/navigation/:key`, `/public/redirects`, `/public/sitemap`, `POST /public/forms/:key/submit` | public |
| LMS (staff) | `/lms/programs`, `/lms/programs/:id/curriculum` (+ `/order`), `/lms/programs/:id/modules`, `/lms/modules/:id`, `/lms/programs/:id/lessons`, `/lms/lessons/:id`, `/lms/lessons/:id/materials` (+ `/file` multipart), `/lms/materials/:id`, `/lms/programs/:id/instructors`, `/lms/programs/:id/sessions` (+ `/:sessionId`, `/cancel`, `/attendance`), `/lms/programs/:id/announcements`, `/lms/programs/:id/learners` | `lms.manage` or `lms.teach` (assigned programs); instructors/enrollments need `lms.manage`/`enrollments.manage` |
| Assessment (staff) | `/lms/assessment-templates` (+ `/:id`, `/:id/versions`), `/lms/programs/:id/assessments`, `/lms/programs/:id/attempts` (+ `/:attemptId`, `/grade`), `/lms/programs/:id/reports/pre-post`, `/lms/programs/:id/reports/satisfaction/:assessmentId` (`?format=csv|xlsx`), `/lms/programs/:id/assignments`, `/lms/programs/:id/submissions` (+ `/grade`, `/file`), `/lms/programs/:id/certificates` (+ `/settings`), `/lms/certificates/:id/revoke`, `/lms/certificates/:id/pdf` | `lms.manage` / assigned `lms.teach`; templates also `assessments.manage`; certificate settings/issue/revoke `lms.manage` |
| Assessment (learner) | `/learn/programs/:id/assessments`, `POST /learn/assessments/:id/attempts`, `/learn/attempts/:id` (+ `/answers`, `/submit`), `/learn/lessons/:id/assignments`, `POST /learn/assignments/:id/submissions` (multipart), `/learn/submissions/:id/file`, `/learn/certificates` (+ `/:id/pdf`), `/learn/programs/:id/certificate`; public `/public/certificates/:serial` | signed in + live enrollment |
| Chat (public) | `GET /chat/status`, `GET/POST /chat/conversation`, `POST /chat/conversation/messages`, `POST /chat/conversation/read` (cookie `cz_chat` or login; mobile: `X-Chat-Token`) | public, rate-limited |
| Inbox | `/inbox/conversations` (+ `/:id`, `/:id/messages`, `/:id/read`, `/:id/contact`), `/inbox/counts`, `/inbox/agents`, `/inbox/canned` (+ `/:id`), `/inbox/settings` | `chat.handle`; canned/settings write `chat.manage`; contact link `crm.update` |
| Notifications | `GET /me/notifications`, `POST /me/notifications/read`, `GET/PUT /me/notification-preferences` (channels IN_APP, EMAIL, PUSH) | signed in |
| Web push | `GET /push/config` (public: enabled + VAPID public key), `GET/POST/DELETE /me/push-subscriptions` | signed in |
| Realtime | Socket.IO `/chat` (customer), `/inbox` (`chat.handle`), `/user` (signed in), `/agent` (`analytics.read`) | cookie or `auth.token` |
| LMS (learner) | `/learn/dashboard`, `/learn/programs/:id`, `/learn/lessons/:id` (public for preview lessons), `PUT /learn/lessons/:id/progress`, `/learn/materials/:id/file`, `/learn/calendar`, `/learn/calendar.ics`, `/learn/sessions/:id/ics` | signed in + live enrollment |
| CMS collections | admin `/cms/collections/:kind` (list, create), `PUT /cms/collections/:kind/order`, `/cms/collection-items/:id`; public `/public/collections/:kind?group&limit`, `/public/collections/:kind/:slug`; media folders `/cms/media/folders`; `POST /public/redirects/hits` (internal token) | `content.*`, `media.manage` |
| CMS admin | `/cms/pages`, `/cms/pages/:id/blocks` (bulk reorder), `/cms/pages/:id/publish`, `/cms/revisions`, `/cms/posts`, `/cms/media` (presign, finalize), `/cms/navigation`, `/cms/redirects`, `/cms/categories`, `/cms/tags` | `content.*` |
| Catalog | `/catalog/programs`, `/catalog/programs/:id/cohorts`, `/catalog/products`, `/catalog/prices`, `/catalog/coupons`, `/catalog/projects` | `catalog.*` |
| LMS | `/lms/programs/:id/curriculum` (tree get/put with positions), `/lms/lessons`, `/lms/live-sessions`, `/lms/live-sessions/:id/attendance`, `/lms/enrollments`, `/lms/assignments/:id/submissions`, `/lms/certificates`, `/lms/announcements` | `lms.*`, instructor policy |
| Learner | `GET /learn/enrollments/:id`, `/learn/lessons/:id`, `POST /learn/lessons/:id/complete`, `POST /learn/assignments/:id/submissions`, `GET /learn/materials/:id/download` (presigned) | enrolled |
| Assessment | `/assessments/templates`, `/assessments`, `POST /assessments/:id/attempts`, `PUT /attempts/:id/answers`, `POST /attempts/:id/submit`, `/assessments/reports/pre-post?programId=`, `/assessments/reports/export?format=xlsx` | `assessments.*` / enrolled |
| Commerce | `GET/POST /cart`, `/cart/items`, `POST /orders`, `POST /orders/:id/payment-attempts`, `POST /payments/iyzico/callback` (public, token-based), `POST /payments/iyzico/webhook`, `GET /orders/:id/status`, admin `/commerce/orders`, `/commerce/payments`, `/commerce/abandoned-checkouts`, `POST /commerce/payments/:id/refunds` | self / `payments.*` |
| CRM | `/crm/contacts`, `/crm/contacts/:id/timeline`, `/crm/companies`, `/crm/leads`, `/crm/pipelines`, `/crm/tasks`, `/crm/notes`, `/crm/tags`, `/crm/export` | `crm.*` |
| Catalog (public) | `GET /public/programs`, `GET /public/programs/:slug` | public |
| Cart & checkout | `GET/POST/PATCH/DELETE /cart…` (anonymous cookie `cz_cart` or user), `PUT/DELETE /cart/coupon`, `POST /checkout`, `POST /orders/:id/payments` (**Idempotency-Key** header), `GET /me/orders[/:id]`; provider callback `POST /payments/callback/:attemptId` (303 → web result page) | signed in (cart: public) |
| Catalog (admin) | `/admin/programs` (+ `/cohorts`, `/prices`), `/admin/cohorts/:id`, `/admin/prices/:id`, `/admin/coupons` | `catalog.read` / `catalog.manage` |
| Orders (admin) | `/admin/orders[/:id]`, `/admin/orders/:id/identity` (audited), `/refunds`, `/invoice`, `/attention`, `/recovery`; `/admin/payment-attempts/:id/verify`; `/admin/abandoned-checkouts`; `/admin/reports/revenue` | `orders.read`, `payments.read`, `payments.refund`, `crm.update` |
| Analytics | `POST /collect` (public, consent-gated; events `page_view`, `page_leave`, `cta_click`, `heartbeat`, `form_submit`, `sign_up`), `GET /analytics/traffic`, `GET /analytics/funnel?from&to&source&device`; realtime via `/agent` socket; later `/analytics/education`, `/analytics/revenue` | `analytics.read` |
| Communication | `/inbox/conversations` (+ `?channel=`), `/inbox/conversations/:id/messages`, `PUT /inbox/conversations/:id` (status, assignee, tags), `POST /inbox/conversations/:id/template`, `/inbox/whatsapp` (status), `/inbox/whatsapp/templates` (+ `POST …/sync`), `POST /inbox/whatsapp/conversations` (business-initiated, template), `/inbox/invitation-rules` (CRUD + 30-day stats), `POST /inbox/invitations` (personal invitation), `GET /inbox/invitations/recent` | `chat.*`, `whatsapp.*` (any one for shared endpoints) |
| Chat (public) | `GET /chat/status` (incl. invitation rules while an agent is online), `GET/POST /chat/conversation`, `POST /chat/conversation/messages`, `POST /chat/invitations` (claim), `POST /chat/invitations/:id/respond` | public (rate-limited) |
| Webhooks | `GET/POST /webhooks/whatsapp` (verify token / `X-Hub-Signature-256`) | Meta |
| İYS | `GET /system/iys`, `POST /system/iys/sync`, `POST /system/iys/retry` | `privacy.manage` |
| System | `/system/users`, `/system/roles`, `/system/permissions`, `/system/settings`, `/system/integrations`, `/system/audit-logs`, `/system/jobs`, `/system/search?q=` , `/privacy/requests` | `settings.manage`, `users.manage`, `audit.read`, `privacy.manage` |
| Health | `GET /health/live`, `/health/ready` | public (internal) |

## 3. Socket.IO events (abridged)

| Namespace | Client → server | Server → client |
|---|---|---|
| `/visitor` | `presence:hello {visitorId, path}`, `presence:navigate`, `chat:start`, `chat:message`, `invite:accept/dismiss` | `chat:message`, `chat:agent-typing`, `invite:offer`, `agents:online` |
| `/agent` | (Phase 5: `inbox:join`, `chat:message`, `chat:typing`, `conversation:assign`, `visitor:invite`) | **implemented:** `presence:snapshot {at, count, visitors[]}`, `error:auth {code}`; Phase 5: `conversation:new/updated`, `message:new`, `whatsapp:status` |
| `/user` | `notifications:ack` | `notification:new`, `session:reminder` |

All namespaces authenticate in the handshake (access-token cookie, `auth.token` bearer, or visitor token signed by the API) and re-check permissions per event. `/agent` today: `analytics.read` required, re-checked every 60 s; on `error:auth` the web client refreshes its session once and reconnects (ADR-028).

## 4. Permission catalog (initial)

`content.read|create|update|publish|delete`, `media.manage`, `seo.manage`, `catalog.read|manage`, `lms.manage`, `lms.teach` (instructor scope), `assessments.manage|grade`, `enrollments.manage`, `crm.read|create|update|delete|export`, `leads.manage`, `orders.read`, `payments.read|refund`, `analytics.read`, `chat.handle|manage`, `whatsapp.handle|manage`, `notifications.manage`, `users.read|manage`, `roles.manage`, `settings.manage`, `integrations.manage`, `audit.read`, `jobs.manage`, `privacy.manage`.

Role defaults are seeded in `packages/shared/permissions.ts`; `SUPER_ADMIN` bypasses checks but is still audited.
