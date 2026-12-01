# Cozomia — Operations runbooks

Short, step-by-step procedures for the situations an operator will meet in production. They assume
the Coolify setup in [DEPLOYMENT.md](DEPLOYMENT.md) (services `web`, `api`, `worker`, `migrate`,
`postgres`, `redis`, `backup`). “Execute command” means Coolify → service → *Execute command*.
Record every incident (date, impact, cause, fix, follow-up) in the team's incident log.

**First look, whatever the symptom**

1. `https://api.cozomia.com/api/v1/health/ready` — `{"status":"ok"}` means API, database and Redis answer.
2. Coolify → resource → service status and the last deploy log.
3. Service logs (JSON). A user-visible error carries a `requestId`; search the logs for it.

---

## R1. Deploy and rollback

**Deploy:** push to `main` (or click *Deploy*). `migrate` runs first; `api`/`worker`/`web` start only
after it succeeds. Watch for “All migrations have been successfully applied”.

**Smoke test after every deploy (2 minutes):**
- Health: the URL above returns ok.
- Home page, `/egitimler`, one programme page, `/iletisim` load.
- Sign in to `/yonetim`. A test form submission appears in *Form gönderimleri*.

**Rollback:** Coolify → *Deployments* → previous successful deployment → *Redeploy*.
- Migrations are expand-only (DEPLOYMENT §4), so the previous image runs on the newer schema. Never roll the database back as part of an application rollback.
- If a migration itself is wrong, fix it forward with a new migration. Restoring a backup (R6) is the last resort, and it loses everything written since that backup.

## R2. Site or API down

| Symptom | Check | Action |
|---|---|---|
| Every page fails, health fails | `postgres` / `redis` status, disk space (Coolify → Server) | Restart the failed service. If the disk is full, see R9. |
| Health ok, pages 5xx | `web` logs | Restart `web`. Pages are prerendered from the API, so a broken build shows here. Redeploy the last good version (R1). |
| Pages ok, sign-in/cart fail | `api` logs, CORS errors in the browser console | Check `WEB_ORIGIN` and `API_PUBLIC_URL`. Changing a public URL needs a **rebuild** (`NEXT_PUBLIC_*` are build args). |
| Live chat does not connect | WebSocket errors in the browser | The Coolify proxy must pass WebSockets to `api`. With more than one `api` replica, Redis is required. |
| Jobs stuck (e-mails, notifications) | `worker` logs, Redis status | Restart `worker`. The outbox re-sends anything not delivered. |

## R3. Content does not update on the site

Published changes revalidate the pages immediately. If a page still shows old content:
1. Check that the change was actually **published** (not only saved as a draft).
2. Execute in `api` (the image has no curl/wget):
   `node -e "fetch(process.env.WEB_INTERNAL_URL+'/api/revalidate',{method:'POST',headers:{'x-internal-token':process.env.INTERNAL_API_TOKEN}}).then(r=>r.text()).then(console.log)"`
3. Still stale: restart `web`. Its cache is rebuilt from the API on the next request.

## R4. E-mails are not arriving

1. Check the `api`/`worker` logs for `mail` errors: authentication, connection, rejected sender.
2. Check `SMTP_URL` and `MAIL_FROM`, and that SPF/DKIM/DMARC for `cozomia.com` include the SMTP provider.
3. Check the provider dashboard for bounces and blocks.
4. Users waiting for verification or reset links can request them again once mail works. Links expire, which is intended.

## R5. Payment problems (iyzico)

- **Customers cannot pay:** check the iyzico status page and the `api` logs for `payment`.
  - If the provider is down, set `PAYMENT_PROVIDER=disabled` and restart `api`. The site stays up; checkout answers “Online ödeme henüz açılmadı. Kayıt için lütfen bizimle iletişime geçin.” (the text says “not yet open”, so post a short notice on the site too).
  - Re-enable it when the provider recovers.
- **Paid but no enrolment:** *Yönetim → Siparişler*, then open the order.
  - If the payment is captured at iyzico but the order is still pending, the callback was lost. Use *Sağlayıcıdan doğrula* on the payment attempt; it asks iyzico again and completes the order (idempotent).
  - Never create the enrolment by hand while the order is pending.
- **Refunds:** use the order's refund action only, never iyzico's panel alone. Otherwise enrolments, gifts and invoices drift from the payment.

## R6. Restore from backup

Use this when data is lost or corrupted. **Practise on staging first.**
1. Announce maintenance. Stop `api`, `worker` and `web` so nothing writes during the restore.
2. Pick the backup: `rclone lsl backup:<bucket>/daily` (in the `backup` container).
3. Copy the age **private key** from the password manager into the container as a file (never commit or paste it into env variables). Then execute in `backup`:
   `AGE_IDENTITY_FILE=/tmp/key.txt restore.sh backup:<bucket>/daily/cozomia-<stamp>.dump.age`
4. Delete the key file. Start `api`, `worker`, `web`. Run the smoke test (R1).
5. Restore media if needed: `rclone sync backup:<bucket>/media /data/media`.
6. Tell users what was lost, i.e. everything after the backup time. Payments made in that window must be reconciled against the iyzico panel (R5).

**Drill:** CI runs `restore-drill.sh` on every push. It takes an encrypted dump of a seeded database, restores it into a fresh database and compares every table's row count. Once a quarter, also restore the **real** latest backup to staging with the steps above and record the date in DEVELOPMENT-STATUS.md.

## R7. Suspected security incident or personal-data breach

1. **Contain.** Depending on the case:
   - Revoke sessions: rotate `JWT_SECRET` and restart `api`. Everyone is signed out.
   - Disable compromised staff accounts (*Yönetim → Kullanıcılar*).
   - Rotate leaked secrets (R8).
2. **Preserve evidence.** Export the relevant logs and the audit log (*Yönetim → Denetim kayıtları*) before they rotate.
3. **Assess.** Determine which data, how many people and since when.
4. **Notify.** Under KVKK, the data controller notifies the Personal Data Protection Board **within 72 hours** of learning of a breach, and informs the affected people as soon as possible. Involve the data-protection contact and counsel immediately; do not wait for the full picture.
5. **Fix and review.** Find the root cause, fix it, and add a regression test. Update SECURITY.md if a control was missing.

## R8. Rotating secrets

| Secret | Effect of rotation | Notes |
|---|---|---|
| `JWT_SECRET` | everyone is signed out | Safe at any time. |
| `INTERNAL_API_TOKEN` | none if web and api restart together | Redeploy the whole stack. |
| `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | services restart | Change the password in the database first, then the variable, then redeploy. |
| SMTP, iyzico, Meta keys | none | Create the new key at the provider, swap the variable, restart, then revoke the old key. |
| `HASH_PEPPER` | **do not rotate** | Pseudonymised hashes depend on it. |
| `DATA_ENCRYPTION_KEY` | **do not rotate without a re-encryption migration** | TCKNs, payment tokens and staff 2FA secrets become unreadable. |
| Backup age key | old backups still need the old key | Keep the old private key until its backups expire. |

## R9. Disk full

1. Coolify → Server → disk usage. Common causes: Docker images and build cache, logs, the `media-data` volume, Postgres WAL.
2. Clean Docker (Coolify → Server → *Cleanup*), or run `docker system prune` for unused images only.
3. If the database grew, check the largest tables. Analytics events are the usual suspect: lower `ANALYTICS_RETENTION_DAYS`; the sweep runs every 6 hours.
4. Resize the volume or server before it reaches 100%. Postgres stops accepting writes when the disk is full.

## R10. Staff member locked out (2FA)

- Lost phone: they sign in with one of their **recovery codes**, then set up 2FA again in *Hesabım → Güvenlik*.
- No recovery codes: an administrator opens the user in *Yönetim → Kullanıcılar* and chooses *İki adımlı doğrulamayı sıfırla* after verifying identity by another channel (a phone call, in person). The user enrols again on their next visit.
- Keep at least two super admins with 2FA (DEPLOYMENT §7e).

## R11. KVKK request deadline approaching

*Yönetim → KVKK başvuruları* sorts by deadline (30 days). For each request:
1. Verify identity.
2. Choose export, correction or erasure.
3. Record the answer.

Erasure is anonymisation and cannot be undone. Data needed for legal obligations is kept: invoices and payment records.

## R12. Quality gates before a release

CI blocks a merge when any of these fail:
- Build, typecheck, lint, unit and integration tests.
- Dependency audit: high or critical vulnerabilities.
- E2E suite with WCAG 2.2 AA axe scans of public pages, desktop and mobile.
- Lighthouse budget: LCP ≤ 2.5 s, TBT ≤ 400 ms, CLS ≤ 0.1, accessibility ≥ 0.95, performance ≥ 0.85, no console errors or browser issues.
- The backup restore drill.

Run them locally against the production build (`api` and `web` running):

```
pnpm --filter @cozomia/e2e e2e                     # add E2E_BROWSER_CHANNEL=msedge to use an installed browser
pnpm --filter @cozomia/e2e exec lhci autorun --config=lighthouserc.cjs   # CHROME_PATH=<chrome.exe> on Windows
```
