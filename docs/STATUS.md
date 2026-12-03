# Status: what is done, how it was verified, and what is not

Last verified: 2026-11-25, on Windows 11 / Node 22.17. "Verified" means the command was actually run and its result observed.

## Verified results

| Check | Result |
|---|---|
| API tests (`npm --prefix server test`) | **65 / 65 pass** (Jest + Supertest, isolated in-memory MongoDB) |
| UI tests (`npm --prefix client test`) | **58 / 58 pass** (Vitest + React Testing Library) |
| End-to-end (`npm --prefix client run test:e2e`) | **Passes** in real Chromium against the real API + MongoDB: register → verify → login → organisation → invite → workspace → task (drag to *In Progress*, reload, still there) → usage page → hit Free-plan workspace limit (upgrade dialog) → upgrade → blocked action now succeeds → logout. Upgrade used the **billing simulator**, not Stripe. |
| Postman collection via Newman | **61 / 61 requests, 120 / 120 assertions pass** against the running API |
| ESLint (server + client) | 0 errors, 0 warnings |
| Client production build (`vite build`) | Succeeds (route-level code splitting; main chunk ~264 kB / 82 kB gzip) |
| `docker compose config` for both Compose files | Valid (config only, see below) |
| Shell scripts `bash -n`; workflow YAML parsed | Syntax OK |
| Load test (autocannon) | Measured; see [testing-and-performance.md](testing-and-performance.md). Target met at 5 connections, **not met** at 20 saturating connections for the heavier endpoints on the development laptop. |

Bugs found by running things for real (not by unit tests) and fixed: Vite dev server had no API proxy (every call 404'd), empty query values (`?role=`) returned 422, auth rate limit locked out repeated development runs, Nginx CSP would have blocked the inline theme script, Helmet blocked cross-origin avatar images.

## Implemented functional requirements

All of FR-01 … FR-12 are implemented and exercised by tests unless noted:

- **FR-01 Auth**: register, verify email, password and email-OTP login, logout, refresh rotation + reuse detection, forgot/reset/change password, profile + avatar upload, session list/revoke, rate limiting, CSRF double-submit for cookie endpoints, suspended-account handling.
- **FR-02 Organisations**: create (unique slug), edit, logo upload, switch, delete (cascade), transfer ownership, strict isolation (non-members get 404).
- **FR-03 Team**: expiring invitations (pending / accepted / expired / revoked / rejected), resend, cancel, role change, remove, search / filter / paginate, last-owner protection.
- **FR-04 Dashboard**: all statistics and 3 charts come from aggregation queries over real documents.
- **FR-05 Workspaces & tasks**: CRUD, search/filter, list + Kanban board, drag-and-drop persisted via the API, attachments.
- **FR-06 Subscriptions**: 3 configurable plans (stored in MongoDB), upgrade/downgrade (downgrade blocked if usage doesn't fit), trial, cancel, invoices, next billing date, Stripe Checkout / Portal / signed idempotent webhooks, payment-failure handling, dev simulator disabled in production.
- **FR-07 Usage & gating**: members, workspaces, active tasks, storage, metered API requests; limits enforced server-side (409 resource limit, 429 API quota, 403 feature unavailable); parallel-request test proves the quota cannot be bypassed.
- **FR-08 Audit logs**: recorded for the listed actions, filter by action / user / date, secrets stripped from metadata.
- **FR-09 Super admin**: dashboard (users, orgs, subscriptions, MRR estimate, health, recent errors), users (suspend/reactivate with session revocation), organisations, subscriptions, flags, audit logs, system health; server-side pagination/search/filters.
- **FR-10 Feature flags**: key, enabled, allowed plans, rollout %; deterministic per-organisation bucket; enforced in API and UI.
- **FR-11 Notifications**: invitation, assignment, role change, subscription, usage warning; bell dropdown, unread count, mark read / all (30 s polling).
- **FR-12 Uploads**: Multer with MIME allow-list, size limits, magic-byte verification, random names, private attachment downloads, replaced files deleted.

Also: Pino structured logging with redaction, request ids, `/healthz`, `/readyz`, `/metrics` (token protected in production), graceful shutdown, EventEmitter subscribers, CSV export via streams, TTL indexes, aggregation reports, database seed.

## Requires external setup (cannot be completed from the repository alone)

| Item | What you need to do |
|---|---|
| **Stripe test mode** | Not verified end to end. The code path (Checkout, Portal, webhook signature + idempotency, sync, failure handling) is covered by signed-payload tests, but no real Stripe account was available. Set `STRIPE_*` variables, create two recurring Prices, register `/api/v1/billing/webhook` (or use `stripe listen`), then run the e2e with `E2E_STRIPE=1`. |
| **PayPal Sandbox** | Checkout, approval confirmation, signature verification, subscription synchronization, and webhook idempotency are covered with mocked API tests. A real Sandbox transaction still requires rotated credentials in the ignored `server/.env` and a configured webhook ID. |
| **SMTP email** | Not verified with a real provider. Without SMTP, non-OTP emails are captured in development; email OTP login requires a working SMTP provider. Set `SMTP_*`. |
| **Sentry / UptimeRobot** | Sentry hook is wired and a no-op without `SENTRY_DSN` (not verified against a real project). UptimeRobot: point a monitor at `/healthz` and `/readyz`. |
| **Production deployment, HTTPS, CI/CD run, rollback demonstration, backup restore test** | Scripts, workflows and docs are written; **none of these has been executed.** They need a server, a domain, a GitHub repository with a protected `production` environment and secrets. The deploy workflow has never run. |

## Not verified in this environment

- **Docker builds and `docker compose up`**: the Docker daemon was not running. Dockerfiles and Compose files are untested beyond `docker compose config`. Expect to fix small issues on first build.
- **Nginx configuration**: not syntax-checked locally (no nginx binary). CI contains an `nginx -t` step for the production config.
- **GitHub Actions**: workflows parse as YAML but have never run.
- **Two-instance zero-downtime rollout and automatic rollback**: implemented in `scripts/deploy.sh`, never executed.
- **`mongodump` / `mongorestore` scripts**: written, syntax-checked, never executed, so no restore test has been performed.

## Not implemented

| Item | Notes |
|---|---|
| Cloudinary / external storage provider | Files use local disk (a Docker volume in Compose). The `CLOUDINARY_*` keys are reserved in `.env.example` but unused. |
| Redis caching and background worker | No Redis is used; scheduled jobs (trial expiry, invitation expiry) run in-process hourly. `REDIS_URL` is reserved but unused, and `/readyz` checks MongoDB only. |
| Configurable email alerts | Only transactional user emails exist. |
| Admin editing of plan limits through the UI | Limits are stored in MongoDB (`plans` collection) and configurable there; no admin screen. |
| Per-workspace membership | Members can see all workspaces of their organisation; only admins/owners manage them. |

## Deviations from the PRD (and why)

- `bcryptjs` (pure-JavaScript bcrypt implementation, same algorithm and hash format) instead of the native `bcrypt` package, to avoid native build failures on Windows.
- Invitation status additionally includes `rejected` (the PRD requires "accept or reject").
- Tasks use embedded attachments (sub-documents); plans/limits are database documents with code defaults as fallback.
- Client linting uses ESLint 9 because `eslint-plugin-react` does not yet support ESLint 10.
- Resource-limit race protection uses insert-then-verify (rolled back if over limit) rather than multi-document transactions, which need a replica set.

## Performance caveat

The reported numbers come from a Windows laptop running Node, MongoDB and the load generator together. Treat them as a documented baseline, not production capacity.
