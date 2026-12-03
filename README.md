# TeamFlow

TeamFlow is a multi-tenant team and project management application. It includes organisations, invitations, role-based access, workspaces, Kanban tasks, usage limits, subscription billing, audit logs, and platform administration.

The project is written in JavaScript with ES modules (no TypeScript). It was developed for **Back End Engineering-II (24CSE0315)**.

> **Project status:** See [docs/STATUS.md](docs/STATUS.md) for what is implemented, tested, and still needs external setup.

## Contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Run locally](#run-locally)
- [Configuration and API credentials](#configuration-and-api-credentials)
- [Billing providers](#billing-providers)
- [Docker](#docker)
- [Commands and tests](#commands-and-tests)
- [Roles and permissions](#roles-and-permissions)
- [Project structure](#project-structure)
- [Security](#security)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)

## Features

- **Organisations and teams:** create an organisation, find invitations sent to your account, and join or decline them.
- **Role-based access:** organisation owners, admins, and members have separate permissions.
- **Work management:** workspaces, Kanban tasks, task assignments, file attachments, and organisation-wide search.
- **Authentication:** password login does not require email verification; email OTP login, password reset, and optional email verification are also supported. A successful email OTP verifies the address. Two-step verification (2FA) is not part of the current auth flow.
- **Plans and billing:** Free, Pro, and Business plans; usage and plan limits; trials; invoices; plan changes; and cancellation.
- **Payment providers:** Stripe Checkout and Customer Portal, PayPal Subscriptions, signed webhooks, and a development-only billing simulator.
- **Administration:** super-admin console, organisation and subscription management, feature flags, audit logs, and health information.
- **Operations:** Docker Compose, Nginx, GitHub Actions workflows, database backup/restore scripts, and a Postman collection.

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4, Lucide icons |
| Frontend state and requests | React Context, hooks, Fetch-based API client |
| Backend | Node.js 22, Express 5, JavaScript ES modules |
| Data and validation | MongoDB, Mongoose 9, express-validator |
| Authentication and security | JWT, bcryptjs, Helmet, CORS, rate limiting, CSRF double-submit protection |
| Email and uploads | Nodemailer, Multer, local disk storage with file type and signature checks |
| Payments | Stripe Node SDK; PayPal REST Subscriptions API using Node's `fetch` |
| Logging and monitoring | Pino, health/readiness endpoints, optional Sentry integration |
| Tests | Jest, Supertest, Vitest, React Testing Library, Playwright, Postman/Newman, autocannon |
| Delivery and hosting | Docker, Docker Compose, Nginx, GitHub Actions |

## Run locally

### Requirements

- Node.js 22 or newer and npm
- MongoDB (local MongoDB, MongoDB Atlas, or the development database helper)

### Install and configure

From the repository root:

```powershell
npm run install:all
Copy-Item server\.env.example server\.env
```

Edit `server/.env` and set `MONGODB_URI`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`. Generate long random JWT secrets with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Start MongoDB using either your own instance or the development helper:

```powershell
npm --prefix server run dev:db
```

### Start the app

Run each command in its own terminal:

```powershell
npm run dev:server
```

```powershell
npm run dev:client
```

The API is available at `http://localhost:5000`; the web client is at `http://localhost:5173`.

### Optional demo data

To seed sample organisations, workspaces, tasks, and role-based accounts, set a local seed password and run the seed script:

```powershell
$env:SEED_PASSWORD = "Use-A-Local-Development-Password"
npm run seed
```

The seed script refuses to run in production. It creates `superadmin@teamflow.dev`, `owner@teamflow.dev`, `admin@teamflow.dev`, and `member@teamflow.dev`; the three organisation accounts belong to the Demo Org.

## Configuration and API credentials

All server-side configuration belongs in the ignored `server/.env` file or in the deployment environment. **Never paste real credentials into source code, the README, the frontend, or Git.** The client only needs `VITE_API_URL`; provider secrets must remain server-side.

### Required server settings

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET` | Signs short-lived access tokens |
| `JWT_REFRESH_SECRET` | Signs refresh tokens; use a different random value from the access secret |

### General and optional settings

| Variable(s) | Purpose |
|---|---|
| `NODE_ENV`, `PORT`, `CLIENT_URL` | Runtime environment, API port, and allowed/returning frontend origin |
| `JWT_ACCESS_EXPIRY`, `REFRESH_DAYS` | Access-token lifetime and refresh-session lifetime |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Email verification, invitations, password reset, and sign-in OTP delivery |
| `BILLING_PROVIDER`, `BILLING_SIMULATION`, `TRIAL_DAYS` | Select billing provider, enable the development simulator, and configure trial duration |
| `AUTH_RATE_LIMIT_MAX`, `SENSITIVE_RATE_LIMIT_MAX`, `GLOBAL_RATE_LIMIT_MAX` | Tune authentication, sensitive-action, and general API rate limits |
| `LOG_LEVEL`, `UPLOAD_DIR` | Set Pino log verbosity and the local upload directory |
| `METRICS_TOKEN` | Protects production metrics access |
| `SENTRY_DSN` | Optional Sentry reporting |
| `VITE_API_URL` | Frontend API base URL; set in `client/.env` if the default differs |
| `SEED_PASSWORD` | Optional password for local seed accounts |
| `BCRYPT_ROUNDS` | Password-hash work factor; defaults to 12. Tests lower it to speed up execution. |
| `BASE_URL`, `DURATION`, `CONNECTIONS` | Optional load-test target and autocannon run settings |

When SMTP is not configured in development, non-OTP emails are captured in the development outbox at `/api/v1/dev/outbox`. Email OTP login requires a working SMTP configuration; OTP codes are never exposed in the app or the development outbox.

### Provider credentials and settings

These are **variable names only**; put actual values in `server/.env` or your secret manager.

| Provider | Variables | What they are used for |
|---|---|---|
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, `STRIPE_BUSINESS_PRICE_ID` | Server API access, signed webhook verification, and recurring Pro/Business prices |
| PayPal | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | OAuth/API access and verification of PayPal webhook events |
| PayPal settings | `PAYPAL_ENV`, `PAYPAL_CURRENCY`, `PAYPAL_PRO_PRICE`, `PAYPAL_BUSINESS_PRICE` | Select `sandbox` or `live`, currency, and monthly subscription prices |

The current PayPal Sandbox defaults are **USD $5.99/month for Pro** and **USD $11.99/month for Business**. The regular plans stored in TeamFlow remain priced in INR; PayPal has its own currency and prices.

`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and `REDIS_URL` are present as future integration settings, but Cloudinary and Redis are not currently used by the application.

## Billing providers

Set `BILLING_PROVIDER` to:

| Value | Behavior |
|---|---|
| `auto` | Use Stripe when configured; otherwise PayPal when configured; otherwise use the development simulator if enabled |
| `stripe` | Use Stripe |
| `paypal` | Use PayPal |
| `simulator` | Apply plan changes locally without taking payment; requires `BILLING_SIMULATION=true` and is development only |

For PayPal Sandbox, configure the PayPal variables in `server/.env`, set `PAYPAL_ENV=sandbox` and `BILLING_PROVIDER=paypal`, then restart the API. TeamFlow creates and activates the PayPal product plans on the first checkout. Register a PayPal webhook for `/api/v1/billing/paypal/webhook` and set `PAYPAL_WEBHOOK_ID` to receive subscription and payment updates. A local PayPal webhook requires a publicly reachable HTTPS tunnel; PayPal cannot deliver webhooks directly to `localhost`.

Stripe uses `/api/v1/billing/webhook`. Production billing requires production credentials and a publicly reachable HTTPS webhook endpoint. Never enable the development simulator in production.

## Docker

For a local Docker Compose environment:

```powershell
docker compose up --build
```

Open `http://localhost:8080`. Compose starts MongoDB, the API, and Nginx serving the built client and proxying API requests. Development Compose uses local-only defaults and the billing simulator; do not use those defaults for production. See [docs/deployment.md](docs/deployment.md) for production setup.

## Commands and tests

Run these commands from the repository root:

| Task | Command |
|---|---|
| Install client and server dependencies | `npm run install:all` |
| Run all tests | `npm test` |
| Server/API tests | `npm --prefix server test` |
| Client/UI tests | `npm --prefix client test` |
| Browser end-to-end journey | `npm --prefix client run test:e2e` |
| Lint the project | `npm run lint` |
| Build the client for production | `npm --prefix client run build` |
| Run the API load test | `npm --prefix server run loadtest` |
| Run the API with the development database helper | `npm --prefix server run dev:db` |

The current suites contain 72 server tests and 66 client tests. API tests use an isolated in-memory MongoDB and do not touch your development database.

Import `docs/postman/TeamFlow.postman_collection.json` into Postman. Regenerate it with `node scripts/generate-postman.mjs`, or run it with Newman:

```powershell
npx newman run docs/postman/TeamFlow.postman_collection.json
```

## Roles and permissions

| Capability | Member | Admin | Owner | Super admin |
|---|:---:|:---:|:---:|:---:|
| View organisation, team, workspaces, and tasks | Yes | Yes | Yes | |
| Edit/delete tasks | Own or assigned | Yes | Yes | |
| Manage members, workspaces, settings, and usage | | Yes | Yes | |
| Manage billing, roles, ownership, or delete organisation | | | Yes | |
| Platform-wide users, organisations, subscriptions, flags, and audit | | | | Yes |

Permissions are enforced by API middleware, not just by hiding frontend controls.

## Project structure

```text
client/   React application, UI, pages, state, API client, unit and end-to-end tests
server/   Express API, models, services, controllers, routes, middleware, tests and scripts
docs/     API, architecture, database, deployment, testing, runbook, rollback and status docs
nginx/    Development and production Nginx configuration
scripts/  Deployment, backup, restore and Postman generation
.github/  CI and deployment workflows
```

## Security

- Passwords are bcrypt-hashed. Email OTPs are single-use, expire after 10 minutes, and have an attempt limit.
- Access tokens are short-lived and held in browser memory; refresh tokens are rotated, stored as hashes, and sent in HttpOnly cookies with CSRF protection.
- Requests are validated, rate limited, and sanitized. Organisation resources are scoped to the caller's membership.
- Stripe and PayPal webhooks are verified and processed idempotently.
- Uploads are type-, size-, and file-signature-checked, then stored under random names.
- `.env` files are git-ignored. Keep production credentials in a secret manager or protected deployment environment.

## Documentation

- [Project status and verification](docs/STATUS.md)
- [Architecture and diagrams](docs/architecture.md)
- [REST API reference](docs/API.md) · [Postman collection](docs/postman/)
- [Database design](docs/database.md)
- [Deployment guide](docs/deployment.md)
- [Runbook](docs/runbook.md) · [Rollback guide](docs/rollback.md)
- [Testing and performance](docs/testing-and-performance.md)
- [Course syllabus mapping](docs/syllabus-mapping.md)

## Known limitations

- Without SMTP, non-OTP email is captured in the development outbox rather than delivered. Email OTP login requires SMTP and will report an email delivery error if it is unavailable.
- A real Stripe or PayPal transaction requires provider credentials and webhook configuration; PayPal Sandbox unit/integration behavior is mocked in automated tests.
- File uploads use local disk storage; Cloudinary and Redis are not active integrations.
- Jobs run in-process. Production deployment, live payment flows, and external monitoring require the setup described in [docs/STATUS.md](docs/STATUS.md).
