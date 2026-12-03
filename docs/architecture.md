# Architecture

## System overview

```mermaid
flowchart LR
  Browser["Browser<br/>React SPA"] -->|HTTPS| Nginx
  subgraph Host["Docker host"]
    Nginx["Nginx<br/>static files · TLS · rate limit · gzip"]
    API1["Express API #1"]
    API2["Express API #2"]
    Mongo[("MongoDB")]
    Files[("uploads volume")]
    Nginx -->|/api, /healthz, /readyz| API1
    Nginx -->|/api, /healthz, /readyz| API2
    API1 --> Mongo
    API2 --> Mongo
    API1 --- Files
    API2 --- Files
  end
  API1 -->|Checkout / Portal| Stripe
  Stripe -->|signed webhooks| Nginx
  API1 -->|SMTP| Mail["Email provider"]
```

In development there is one API process and Vite proxies `/api` to it, so the browser always talks to a single origin (no CORS, cookies "just work").

## Backend layering

```
routes/        URL + middleware chain only
controllers/   read req, call a service, write the standard response (thin)
services/      business rules; the only place that coordinates several models
models/        Mongoose schemas: validation, indexes, virtuals, statics, hooks
middleware/    cross-cutting: auth, tenant scope, roles, feature gate, metering, validation, upload, errors
validators/    express-validator rule sets
utils/         AppError, catchAsync, response helpers, crypto, pagination, event bus
jobs/          in-process hourly jobs (trial expiry, invitation expiry)
```

### Request pipeline

```mermaid
flowchart TD
  A[Request] --> L[pino-http: request id + logging]
  L --> H[Helmet · CORS · compression]
  H --> W{Stripe webhook?}
  W -- yes --> RAW[express.raw → signature check → idempotent processing]
  W -- no --> J[express.json · cookie-parser · NoSQL sanitiser · rate limit]
  J --> V[express-validator]
  V --> AU[authenticate JWT]
  AU --> SC["scope(): load org + membership<br/>(404 for non-members)"]
  SC --> ME["meter: +1 API request<br/>atomic, 429 when over quota"]
  ME --> RR[requireRole / requireFeature]
  RR --> C[controller → service → models]
  C --> R["{ success, message, data }"]
  C -. error .-> E["errorHandler → { success:false, message, errors, code }"]
```

### Multi-tenancy

Every organisation-owned document stores `organisationId`. `scope('org' | 'workspace' | 'task')` (in `server/src/middleware/orgContext.js`) resolves the organisation **from the resource itself**, then requires a `Membership` for the caller. A user who edits ids in a URL therefore cannot reach another organisation's data: they receive `404` (existence is not revealed). Role checks (`requireRole`) and plan feature checks (`requireFeature`) run after scoping.

### Plan limits and quotas

| Limit | Mechanism | HTTP |
|---|---|---|
| Members, workspaces, active tasks | `createWithinLimit`: count, insert, re-count; roll the insert back if concurrent requests pushed it over | 409 `PLAN_LIMIT_REACHED` |
| Storage | `findOneAndUpdate` with `storageBytes <= limit - size` then `$inc` (atomic reservation) | 409 |
| Monthly metered API requests | `UsageRecord.incrementWithinLimit`: one atomic upsert-with-condition per request | 429 `API_QUOTA_EXCEEDED` |
| Features (audit logs, export, attachments …) | Feature flag (enabled, plan allow-list, deterministic rollout bucket) | 403 `FEATURE_UNAVAILABLE` |

Usage, subscription and billing endpoints are deliberately **not metered**, so an organisation that ran out of quota can still see why and upgrade.

### Authentication

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  B->>A: POST /auth/login (email, password)
  A-->>B: accessToken (JSON, 15 min) + Set-Cookie tf_refresh (HttpOnly) + tf_csrf
  Note over B: access token kept in memory only
  B->>A: API calls with Authorization: Bearer
  A-->>B: 401 when expired
  B->>A: POST /auth/refresh (cookie + X-CSRF-Token header)
  A-->>B: new accessToken + rotated refresh cookie (old session revoked)
  Note over A: re-using a revoked refresh token revokes ALL sessions of the user
  B->>A: page reload → POST /auth/refresh restores the session
```

Passwordless sign-in: `/auth/login/otp/request` emails a single-use six-digit code to an active account, whether or not its email is verified. `/auth/login/otp/verify` consumes that code, verifies the email address, and starts the usual rotating session. Requests return the same response whether or not an eligible account exists. Password login does not require email verification.

### Billing

```mermaid
sequenceDiagram
  participant O as Owner (browser)
  participant A as API
  participant S as Payment provider
  O->>A: POST /organisations/:id/billing/checkout {plan}
  A->>S: create hosted subscription approval
  A-->>O: { url }
  O->>S: approves on the hosted page
  S->>A: POST /billing/webhook (Stripe) or /billing/paypal/webhook (PayPal)
  A->>A: verify provider signature, insert BillingEvent (unique id), sync org + subscription
  S-->>A: duplicate events are ignored
```

Without provider credentials, and only when `BILLING_SIMULATION=true` **and** `NODE_ENV != production`, checkout applies the plan locally and records a clearly labelled simulated invoice. PayPal Sandbox subscriptions use separately configured USD prices; they do not change the default INR plan prices.

## Frontend structure

```
src/context/    AuthContext, OrganisationContext, ThemeContext, NotificationContext (useReducer where state has transitions)
src/hooks/      useAuth, useOrganisation, usePermissions, useFetch, usePagination, useDebounce, useTheme, useNotifications
src/services/   api.js (fetch wrapper: in-memory token, silent refresh, CSRF header, ApiError) + endpoints.js
src/routes/     ProtectedRoute, GuestRoute, SuperAdminRoute, RoleGuard, FeatureGuard
src/components/ ui/ (Button, Input, Modal, DataTable, Pagination, …) · layout/ (Shell, AppLayout, topbar) · charts/
src/pages/      public/ auth/ dashboard/ admin/  (lazy-loaded)
```

Server state is fetched per page with `useFetch` (race-safe, with retry); cross-page state (user, organisation, notifications, theme) lives in contexts. Plan-limit errors from any API call are routed by `notifyError` to a global upgrade dialog.

## Other design decisions

- **Express 5**: `req.query` is read-only, so the sanitiser mutates it in place instead of using `express-mongo-sanitize`.
- **Timing-safe login**: unknown emails are compared against a dummy bcrypt hash.
- **Audit and notifications never fail the request** that triggered them.
- **Pagination parameters** are clamped (`limit ≤ 100`), sort fields are allow-listed, and unknown query parameters are rejected on list endpoints.
- **CSV export** is streamed (`stream.Readable.from` + Mongoose cursor) with spreadsheet-formula neutralisation.
