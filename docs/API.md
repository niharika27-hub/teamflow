# REST API reference

Base URL `/api/v1` (system endpoints `/healthz`, `/readyz`, `/metrics` are outside the prefix). Import the [Postman collection](postman/TeamFlow.postman_collection.json) to try everything.

## Conventions

Success:
```json
{ "success": true, "message": "Operation completed successfully", "data": {} }
```
Error:
```json
{ "success": false, "message": "Validation failed", "errors": [{ "field": "email", "message": "Valid email is required" }], "code": "VALIDATION_ERROR" }
```
Paginated lists return `data: { items: [], pagination: { page, limit, total, totalPages } }`.
List query parameters: `page`, `limit` (1–100), `search`, `sort`, `order=asc|desc`, plus endpoint-specific filters. Unknown parameters return `400 INVALID_QUERY`; empty values are ignored.

Authentication: `Authorization: Bearer <accessToken>`. Cookie endpoints (`/auth/refresh`, `/auth/logout`) additionally need header `X-CSRF-Token` equal to the `tf_csrf` cookie.

| Status | Meaning | Typical `code` |
|---|---|---|
| 400 | bad input / unknown query / invalid id | `BAD_REQUEST`, `INVALID_ID`, `INVALID_QUERY`, `BAD_JSON` |
| 401 | missing/expired token, bad credentials | `UNAUTHORIZED`, `TOKEN_INVALID`, `INVALID_CREDENTIALS`, `SESSION_EXPIRED` |
| 403 | role, feature, CSRF or suspension | `INSUFFICIENT_ROLE`, `FEATURE_UNAVAILABLE`, `SUPERADMIN_REQUIRED`, `CSRF_INVALID`, `ACCOUNT_SUSPENDED`, `EMAIL_NOT_VERIFIED` |
| 404 | not found **or not a member** | `NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 409 | conflict / resource limit | `PLAN_LIMIT_REACHED`, `EMAIL_TAKEN`, `LAST_OWNER`, `ALREADY_INVITED`, `DOWNGRADE_BLOCKED` |
| 422 | validation failed | `VALIDATION_ERROR` |
| 429 | rate limit / monthly API quota | `RATE_LIMITED`, `API_QUOTA_EXCEEDED` |
| 503 | billing not configured | `BILLING_UNAVAILABLE` |

Plan-limit responses include `errors: [{ resource, limit, upgrade: true }]`.

Roles: **M** member, **A** admin, **O** owner, **SA** super admin. "member+" = any member.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `fullName, email, password, confirmPassword`; 201; sends verification email |
| POST | `/auth/login` | `{ email, password }`; 200 + `accessToken` and cookies; 403 until email verified |
| POST | `/auth/login/otp/request` | `{ email }`; generic response; sends a 10-minute sign-in code |
| POST | `/auth/login/otp/verify` | `{ email, code }`; consumes the code once and starts a session |
| POST | `/auth/logout` | cookie + CSRF |
| POST | `/auth/refresh` | cookie + CSRF; rotates the refresh token |
| POST | `/auth/verify-email` · `/auth/resend-verification` | single-use token, 24 h |
| POST | `/auth/forgot-password` · `/auth/reset-password` | always 200 on forgot; token 1 h, single use; reset revokes sessions |
| GET | `/auth/me` | current user |
| PATCH | `/auth/profile` | `fullName` |
| POST | `/auth/avatar` | multipart field `file` (png/jpg/webp ≤ 2 MB) |
| PATCH | `/auth/change-password` | `currentPassword, newPassword`; signs out other sessions |
| GET · DELETE | `/auth/sessions` · `/auth/sessions/:id` | list / revoke |

## Organisations and team

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/organisations` | any user | creates org + owner membership |
| GET | `/organisations` | any user | only the caller's organisations |
| GET | `/organisations/:id` | member+ | includes enabled `features` |
| PATCH | `/organisations/:id` | A, O | `name, description` |
| POST | `/organisations/:id/logo` | A, O | multipart |
| DELETE | `/organisations/:id` | O | cascades |
| POST | `/organisations/:id/transfer-ownership` | O | `{ userId }` |
| GET | `/organisations/:id/dashboard` | member+ | aggregated stats + charts |
| GET | `/organisations/:id/members` | member+ | `search, role, page, limit` |
| POST | `/organisations/:id/invitations` | A, O | `{ email, role }`; admins can't invite admins |
| GET | `/organisations/:id/invitations` | A, O | `status` filter |
| DELETE | `/organisations/:id/invitations/:inviteId` | A, O | revoke |
| POST | `/organisations/:id/invitations/:inviteId/resend` | A, O | new token + expiry |
| POST | `/invitations/preview` | public | `{ token }` |
| GET | `/invitations/received` | signed-in user | pending invitations for the caller's email |
| POST | `/invitations/:inviteId/accept` · `/invitations/:inviteId/reject` | invitee | invitation must be addressed to the caller |
| POST | `/invitations/accept` · `/invitations/reject` | invitee | `{ token }`; invitation email must match |
| PATCH | `/organisations/:id/members/:userId/role` | O | `admin` or `member` |
| DELETE | `/organisations/:id/members/:userId` | O any non-owner · A members only · anyone themself | owner can't be removed (`LAST_OWNER`) |

## Workspaces and tasks

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/organisations/:id/workspaces` | member+ | `search, status` |
| POST | `/organisations/:id/workspaces` | A, O | limit → 409 |
| GET · PATCH · DELETE | `/workspaces/:id` | member+ · A, O · A, O | |
| GET | `/workspaces/:id/tasks` | member+ | `search, status, priority, assignedTo, sort, order` |
| GET | `/organisations/:id/tasks` | member+ | same filters + `workspaceId` |
| POST | `/workspaces/:id/tasks` | member+ | `title, description, status, priority, dueDate, assignedTo`; active-task limit → 409 |
| GET · PATCH · DELETE | `/tasks/:id` | member+ (members: own/assigned only for writes) | |
| PATCH | `/tasks/:id/status` | same | Kanban move |
| POST | `/tasks/:id/attachments` | same + `file_attachments` feature | multipart ≤ 5 MB (images, pdf, txt, csv) |
| GET · DELETE | `/tasks/:id/attachments/:attId` | member+ | private download / remove |

Statuses `todo, in_progress, in_review, completed`; priorities `low, medium, high, urgent`.

## Billing, usage, logs

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/plans` | public | |
| GET | `/organisations/:id/subscription` | member+ | plan, status, next billing date, `billingMode` (`stripe`/`paypal`/`simulator`/`unavailable`), PayPal environment when PayPal is active |
| GET | `/organisations/:id/invoices` | O | |
| POST | `/organisations/:id/billing/checkout` | O | `{ plan, trial? }` → hosted Stripe/PayPal approval URL, `{ simulated }`, or `{ updated }` |
| POST | `/organisations/:id/billing/paypal/complete` | O | `{ subscriptionId }`; verifies the approved PayPal subscription with PayPal before syncing |
| POST | `/organisations/:id/billing/portal` | O | Stripe customer portal or PayPal autopay management URL |
| POST | `/organisations/:id/billing/cancel` | O | |
| POST | `/billing/webhook` | Stripe | raw body, `Stripe-Signature` verified, idempotent |
| POST | `/billing/paypal/webhook` | PayPal | webhook signature verified with PayPal, idempotent |
| GET | `/organisations/:id/usage` | A, O | usage + monthly history (not metered) |
| GET | `/organisations/:id/usage/export` · `/export/tasks` | A, O + `data_export` | CSV stream |
| GET | `/organisations/:id/audit-logs` | A, O + `audit_logs` | `action, actorId, from, to` |

## Notifications

`GET /notifications` · `PATCH /notifications/:id/read` · `PATCH /notifications/read-all`

## Admin (super admin only; `/admin/*`)

`GET /admin/dashboard` · `GET /admin/users` (`search, status, role`) · `PATCH /admin/users/:id/status` `{ isActive }` · `GET /admin/organisations` (`search, plan`) · `GET /admin/subscriptions` (`plan, status`) · `GET|POST /admin/feature-flags` · `PATCH /admin/feature-flags/:id` · `GET /admin/audit-logs` · `GET /admin/system-health`

## System

| Path | Notes |
|---|---|
| `GET /healthz` | liveness |
| `GET /readyz` | 200 only when MongoDB is connected, else 503 |
| `GET /metrics` | request count, error count, average latency, uptime, memory, DB status. In production requires `Authorization: Bearer $METRICS_TOKEN`; Nginx does not expose it publicly |
| `GET /api/v1/dev/outbox` | development/test only: captured emails |
