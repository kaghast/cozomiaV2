# Cozomia — Product Requirements Document

Status: **DRAFT — awaiting project-owner approval**
Last updated: 2026-11-25

## 1. Vision

Cozomia is a creative education, data analysis, design and visualization organization. The platform is not a brochure site: it is one integrated business system that combines the public website, CMS, CRM, LMS, e-commerce (iyzico), first-party analytics, live chat and WhatsApp, operated from a single admin panel and exposed through a versioned API that future iOS/Android apps will reuse.

Defaults: UI language **Turkish** (architecture ready for English and more), currency **TRY**, timezone **Europe/Istanbul**.

## 2. Users

| Group | Roles | Primary goals |
|---|---|---|
| Visitors / prospects | anonymous | Discover programs, read content, contact, buy |
| Members / students | `STUDENT` | Learn, attend live sessions, submit work, get certificates |
| Instructors / contributors | `INSTRUCTOR`, `CONTENT_MANAGER` | Deliver programs, grade, publish content |
| Operators | `SUPER_ADMIN`, `ADMIN`, `CRM_MANAGER`, `SUPPORT_AGENT` | Sell, support, manage customers, analyze |

Individual (B2C) and corporate (B2B) customers are both first-class: corporate customers have companies, contacts, a separate pipeline and corporate training programs.

## 3. Product surfaces

1. **Public website** — Home, About, Services, Programs, Workshops, Corporate training, Digital products (Labs projects), Projects, Events, Contact, FAQ, legal pages. All content is CMS-managed through a block-based page builder.
2. **Student portal** — courses, calendar, progress, assignments, assessments, certificates, payments, messages, profile, privacy self-service.
3. **Instructor portal** — assigned programs, students, attendance, grading, results, announcements.
4. **Admin panel** — Content, Business, Learning, CRM, Communication, Analytics, System (see §13 of the master prompt for the navigation tree).
5. **Public API `/api/v1`** — the only owner of business logic; web and future mobile apps are clients.

## 4. Functional scope (by module)

Detailed requirements are in the master prompt; this table records the **interpretation** that the architecture is built on.

| Module | Key interpretation |
|---|---|
| CMS | Pages are ordered lists of typed blocks with a Zod schema per block type. Drafts, scheduled publishing, revision snapshots, redirects, sitemap. |
| Catalog | Programs, workshops, short courses, corporate and individual programs are **one `Program` entity with a `kind`** (see ADR-007). Anything sellable is a `Product` with `Price`s. |
| LMS | Program → Module → Lesson → Materials/Activities/Assignments/Assessments. Lessons can be live sessions or async content; hybrid = mixing both in one curriculum. |
| Assessment | Template-based engine; pre-test, lesson tests, assignments, post-test, satisfaction survey are distinct `purpose`s. Satisfaction never feeds learning-outcome scores. |
| Commerce | Cart → Order → Payment → PaymentAttempt(s) → PaymentEvent log. Enrollment activates **only** after server-side verified iyzico result. |
| CRM | `Contact` is the CRM person record (may or may not be a `User`). Leads move through configurable pipelines. Unified activity timeline. |
| Analytics | First-party, consent-gated event tracking; realtime via Socket.IO; funnels from rollups. No session recording, no keystroke capture. |
| Communication | Unified inbox for website chat + WhatsApp Cloud API; proactive invitations with frequency limits. |
| Notifications | In-app, email, web push, WhatsApp (where consented); queued, templated, preference-aware. |
| Privacy (KVKK) | Consent records, data export, correction, deletion/anonymization workflows, retention policies. |

## 5. Non-functional requirements

- **Security:** OWASP ASVS L2-oriented; backend RBAC on every privileged operation; audit log for sensitive actions.
- **Reliability:** payments idempotent; jobs retried with backoff; app recovers after container restart.
- **Performance:** public pages SSR/ISR, LCP < 2.5 s on 4G; API p95 < 300 ms for ordinary reads.
- **Accessibility:** WCAG 2.2 AA-oriented.
- **Deployability:** single Docker Compose stack on Coolify; no host-installed Node/Postgres/Redis.
- **Mobile-readiness:** token auth for native apps, versioned API, OpenAPI spec.

## 6. Out of scope for v1 (explicitly)

- Native iOS/Android apps (API is ready for them).
- Turkish e-invoice / e-archive (e-Fatura / e-Arşiv) generation — **integration point is reserved**, provider to be chosen (see EXTERNAL-DEPENDENCIES.md, risk R-03).
- Video transcoding pipeline (we integrate a video provider instead; see ADR-012).
- Marketplace / multi-vendor features, subscriptions/recurring billing, installment-specific pricing rules beyond what iyzico Checkout Form offers.

## 7. Success criteria

- Every content section on the public site can be changed without code.
- A student can discover → buy → be enrolled → learn → be assessed → receive a certificate entirely online.
- Operators can see who is on the site now, who abandoned checkout and why, and reach them via chat/WhatsApp/email within consent rules.
- Pre/post-test comparison reports per program are exportable to CSV/Excel.

## 8. Open questions for the project owner

See the "Decisions needed" section in [DEVELOPMENT-STATUS.md](DEVELOPMENT-STATUS.md).
