# Testing and performance

## Automated tests

| Suite | Command | Count | Notes |
|---|---|---|---|
| API (Jest + Supertest) | `npm --prefix server test` | 70 | isolated in-memory MongoDB per test file; no external services |
| UI (Vitest + React Testing Library) | `npm --prefix client test` | 64 | |
| End to end (Playwright, Chromium) | `npm --prefix client run test:e2e` | 1 journey | needs MongoDB; starts the API and Vite if they are not running |
| API contract (Newman) | `npx newman run docs/postman/TeamFlow.postman_collection.json` | 63 requests | against a running API (`BILLING_SIMULATION=true`, non-production) |

### What the API suite covers

Registration, login, email-OTP login (generic requests, verified-account requirement, expiry and single use), invalid credentials, duplicate registration, NoSQL-operator injection, protected routes, refresh rotation + reuse detection, logout, session revocation, suspended accounts, password reset and change, organisation CRUD and cascade delete, **cross-organisation access prevention** for every resource type, invitations (accept, reject, revoke, resend, expiry, email mismatch), member search/filter/pagination, role-based authorisation for member/admin/owner, last-owner protection and ownership transfer, workspace and task CRUD, assignment rules and permissions, plan limits (workspaces, tasks, members), **parallel requests cannot exceed a quota**, 429 on exhausted API quota, feature gating with flags and rollout, dashboard aggregations, uploads (valid, disguised executable, wrong type, private download, storage accounting, replaced avatar deleted), billing simulator (upgrade, downgrade guard, trial, expiry, production lock), **Stripe webhook** (bad signature, status sync, idempotency, payment failure), super-admin access control, user suspension, feature-flag management and auditing, notifications isolation, health endpoints and error shapes.

### What the UI suite covers

Login and registration forms (validation messages, server errors, email-OTP flow, resend verification), protected/guest/super-admin routes, role and feature guards, role-based navigation and team controls, dashboard loading/error/retry and real figures, charts' accessible descriptions, DataTable loading/empty/error states, pagination, confirm dialog (including failure), upgrade prompts for owners vs non-owners, plans page behaviour, reducers and `useDebounce`.

### End-to-end journey

`client/e2e/journey.spec.js`: register → verify via the development outbox → login → create organisation → invite → create workspace → create task → drag to *In Progress* → reload (persisted) → edit status → usage page → hit the Free workspace limit (upgrade dialog) → upgrade → previously blocked action succeeds → logout → session really gone. With `E2E_STRIPE=1` and Stripe test keys on the API it stops at the Stripe Checkout redirect instead of using the simulator (not run).

## Load test

Script: `server/scripts/loadtest.js` (autocannon). It creates its own user and Business-plan organisation with 60 tasks through the API, then runs each scenario for 8 s.

Reproduce:
```bash
GLOBAL_RATE_LIMIT_MAX=1000000 BILLING_SIMULATION=true npm --prefix server start
DURATION=8 CONNECTIONS=5 npm --prefix server run loadtest      # and CONNECTIONS=20
```

**Environment (measured 2026-11-25):** Windows 11 laptop, Node 22.17, MongoDB (via `mongodb-memory-server`, WiredTiger) on the same machine, load generator on the same machine, API with request logging enabled, development mode. Raw MongoDB throughput on this machine was ~800 operations/s even with parallel clients (~1.3 ms per operation), and a no-database endpoint topped out near 760 req/s, so the hardware sets the ceiling. Each organisation-scoped request performs about 6–8 database operations (user, membership + organisation, metering write, handler queries).

### 5 concurrent connections (typical interactive load)

| Endpoint | req/s | p50 ms | p90 ms | p97.5 ms | p99 ms | errors |
|---|---:|---:|---:|---:|---:|---:|
| GET /healthz | 795 | 4 | 10 | 28 | 36 | 0 |
| GET workspaces (list) | 55 | 87 | 103 | 167 | 221 | 0 |
| GET tasks (list, 50 rows) | 56 | 88 | 101 | 112 | 121 | 0 |
| GET dashboard (aggregations) | 42 | 114 | 146 | 189 | 206 | 0 |
| GET members (aggregation) | 81 | 59 | 73 | 86 | 97 | 0 |
| PATCH task status (write) | 55 | 87 | 111 | 126 | 133 | 0 |

### 20 concurrent connections (saturation: every connection fires continuously)

| Endpoint | req/s | p50 ms | p90 ms | p97.5 ms | p99 ms | errors |
|---|---:|---:|---:|---:|---:|---:|
| GET /healthz | 765 | 21 | 31 | 100 | 161 | 0 |
| GET workspaces (list) | 52 | 369 | 483 | 562 | 609 | 0 |
| GET tasks (list, 50 rows) | 55 | 354 | 406 | 455 | 462 | 0 |
| GET dashboard (aggregations) | 41 | 445 | 601 | 694 | 740 | 0 |
| GET members (aggregation) | 63 | 312 | 391 | 503 | 507 | 0 |
| PATCH task status (write) | 57 | 346 | 401 | 485 | 524 | 0 |

(autocannon reports p97.5 and p99, not p95; p97.5 is an upper bound for p95.)

### Against the targets

| Target | Result |
|---|---|
| Error rate < 1 % | **Met**: 0 errors / 0 non-2xx in every run |
| p95 < 500 ms for common DB operations | **Met at 5 connections** (worst p97.5 189 ms). **Not met at 20 saturating connections** on this machine for the list/dashboard endpoints (p97.5 up to 694 ms; p90 up to 601 ms): throughput is capped by the single co-located database. |
| Responsive on desktop and mobile | Verified visually at 1360 px and 390 px (screenshots reviewed during development), not with an automated audit. |

### What was optimised, and what wasn't

Done: single-round-trip atomic API metering (was two writes), in-memory plan cache (15 s), parallel organisation + membership lookup, `lean()` reads, field selection, one-pass aggregations instead of per-row queries, response compression, lazy-loaded routes. The change gave only a small gain (e.g. workspaces list 46 → 52 req/s), because the limit is raw database operations on this machine.

Deliberately not done: caching users/memberships between requests would roughly halve database work but delays suspensions and role changes, which this project guarantees take effect immediately. Redis, a separate database host and horizontal scaling (two API instances in the production Compose file) are the realistic next steps; none was measured.

## Manual / visual checks performed

Light and dark themes, landing page, dashboard, workspace board and mobile layout (drawer navigation) were screenshotted and reviewed. A keyboard-only and screen-reader pass, and an automated accessibility audit (axe/Lighthouse), have **not** been done.
