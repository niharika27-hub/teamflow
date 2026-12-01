# TeamFlow

A multi-tenant SaaS starter built on the MERN stack: organisations, teams with role-based access, workspaces and Kanban tasks, subscription plans with Stripe, usage metering with plan limits, audit logs, feature flags, a super-admin console, and production infrastructure (Docker, Nginx, CI/CD).

Built for *Back End Engineering-II (24CSE0315)*. **JavaScript only** (no TypeScript), ES modules throughout.

> **Honest status:** see [docs/STATUS.md](docs/STATUS.md) for exactly what is implemented, what was verified (and how), and what needs external setup (real Stripe keys, SMTP, a server, a domain). Nothing in that file is marked "done" unless it was actually run.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router, Tailwind CSS v4, Lucide icons, Context API + `useReducer` |
| Backend | Node.js 22, Express 5, Mongoose 9, JWT, bcrypt (`bcryptjs`), express-validator, Multer, Pino, Helmet |
| Database | MongoDB |
| Payments | Stripe (Checkout, Customer Portal, signed webhooks) + a dev-only billing simulator |
| Tests | Jest + Supertest (API), Vitest + React Testing Library (UI), Playwright (end to end), Newman/Postman, autocannon (load) |
| Ops | Docker, Docker Compose, Nginx, GitHub Actions, Let's Encrypt (certbot) |

## Quick start (no Docker)

Requirements: Node.js 22+, and MongoDB (local install, Atlas, or the bundled dev helper below).

```bash
# 1. Install
npm run install:all                       # installs server/ and client/

# 2. Configure the API
cp server/.env.example server/.env        # then fill in the secrets (see below)

# 3. Start MongoDB - pick ONE:
#    a) your own mongod on 27017 (default MONGODB_URI in .env.example), or
#    b) a throwaway local one:  npm --prefix server run dev:db   (prints its connection string)

# 4. (optional) seed demo data and one account per role
SEED_PASSWORD='ChooseAPassw0rd' npm run seed

# 5. Run (two terminals)
npm run dev:server                        # API on http://localhost:5000
npm run dev:client                        # web on http://localhost:5173  (proxies /api to the API)
```

Generate the two JWT secrets in `server/.env` with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Set `BILLING_SIMULATION=true` to try plan upgrades without a payment provider (**development only**: the server forces it off in production). PayPal Sandbox can be enabled with `PAYPAL_*` values and `BILLING_PROVIDER=paypal`; do not commit credentials.

**No SMTP configured?** Emails (verification, invitations, reset links) are captured instead of sent. In development, the signup confirmation page shows the captured verification link; other messages can be read at `GET http://localhost:5000/api/v1/dev/outbox?to=you@example.com` or from the API log. That endpoint does not exist when `NODE_ENV=production`.

### Seeded development accounts

`npm run seed` creates (password = `SEED_PASSWORD`, or a random one printed once; it refuses to run in production):

| Role | Email |
|---|---|
| Super admin | `superadmin@teamflow.dev` |
| Organisation owner | `owner@teamflow.dev` |
| Organisation admin | `admin@teamflow.dev` |
| Organisation member | `member@teamflow.dev` |

All three non-admin users belong to the *Demo Org* (Pro plan) with sample workspaces and tasks.

## Quick start (Docker)

```bash
docker compose up --build        # http://localhost:8080
```

Starts MongoDB, the API and Nginx (serving the React build and proxying `/api`). Local-only default secrets are baked into `docker-compose.yml`; the billing simulator is on. Seed inside the container with
`docker compose exec api node scripts/seed.js`.
> The Compose files were validated with `docker compose config`, but the images were **not built or run** in the environment where this project was developed (Docker daemon unavailable). See [docs/STATUS.md](docs/STATUS.md).

## Commands

| Task | Command |
|---|---|
| API tests (70) | `npm --prefix server test` |
| UI tests (64) | `npm --prefix client test` |
| End-to-end journey | `npm --prefix client run test:e2e` (starts API + Vite if not running) |
| Lint | `npm run lint` |
| Production build | `npm --prefix client run build` |
| Load test | `GLOBAL_RATE_LIMIT_MAX=1000000 BILLING_SIMULATION=true npm --prefix server start` then `npm --prefix server run loadtest` |
| Postman collection | import `docs/postman/TeamFlow.postman_collection.json`; regenerate with `node scripts/generate-postman.mjs`; CLI: `npx newman run docs/postman/TeamFlow.postman_collection.json` |

Tests use an isolated in-memory MongoDB (`mongodb-memory-server`); they never touch your development database.

## Roles

| | Member | Admin | Owner | Super admin |
|---|:-:|:-:|:-:|:-:|
| View org, team, workspaces, create & work on tasks | ✓ | ✓ | ✓ | |
| Edit/delete any task | own or assigned | ✓ | ✓ | |
| Invite members, manage ordinary members, workspaces, settings, usage | | ✓ | ✓ | |
| Change roles, billing, transfer ownership, delete organisation | | | ✓ | |
| Platform console (all users/orgs/subscriptions, flags, audit, health) | | | | ✓ |

Permissions are enforced by API middleware (`server/src/middleware/orgContext.js`); the UI only hides controls.

## Project layout

```
client/   React app (components/ui, components/layout, pages, context, hooks, services, routes) + tests + e2e
server/   Express API (config, models, services, controllers, routes, middleware, validators, jobs) + tests + scripts
nginx/    Nginx configs (dev/staging and production HTTPS)
scripts/  deploy.sh, backup.sh, restore.sh, generate-postman.mjs
docs/     architecture, API, database, deployment, runbook, rollback, syllabus mapping, testing/performance, status
.github/  CI and deploy workflows
```

## Documentation

- [Status: what is done / verified / not done](docs/STATUS.md)
- [Architecture & diagrams](docs/architecture.md)
- [REST API reference](docs/API.md) · [Postman collection](docs/postman/)
- [Database design](docs/database.md)
- [Deployment](docs/deployment.md) · [Runbook](docs/runbook.md) · [Rollback](docs/rollback.md)
- [Testing & measured performance](docs/testing-and-performance.md)
- [Syllabus mapping (with file references)](docs/syllabus-mapping.md)

## Security notes

Passwords are bcrypt-hashed; email sign-in codes are single-use and expire after 10 minutes; access tokens (15 min) live only in browser memory; refresh tokens are rotated, stored hashed server-side, and sent as HttpOnly cookies protected by a CSRF double-submit token; reuse of an old refresh token revokes all sessions. Requests are validated, NoSQL-operator keys stripped, rate limited, and every organisation resource is checked against the caller's membership (non-members receive 404). Stripe webhooks verify signatures against the raw body and are idempotent. Uploads are type-, size- and magic-byte-checked and stored under random names. Secrets are only read from environment variables; `.env` files are git-ignored.

## Known gaps

Cloudinary storage, Redis caching/background jobs and email alerting are not implemented (local disk storage on a Docker volume is used; jobs run in-process). Details in [docs/STATUS.md](docs/STATUS.md).
