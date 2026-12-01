# Database design (MongoDB + Mongoose)

All schemas live in `server/src/models/`. Timestamps (`createdAt`, `updatedAt`) are enabled unless noted.

```mermaid
erDiagram
  USER ||--o{ MEMBERSHIP : has
  ORGANISATION ||--o{ MEMBERSHIP : has
  ORGANISATION ||--o{ INVITATION : has
  ORGANISATION ||--o{ WORKSPACE : owns
  WORKSPACE ||--o{ TASK : contains
  ORGANISATION ||--|| SUBSCRIPTION : has
  ORGANISATION ||--o{ USAGERECORD : meters
  ORGANISATION ||--o{ AUDITLOG : records
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ SESSION : "signed in via"
  USER ||--o{ AUTHTOKEN : "verify / reset"
  TASK ||--o{ ATTACHMENT : "embeds"
  PLAN ||--o{ ORGANISATION : "limits for"
```

## Collections

| Model | Key fields | Notes |
|---|---|---|
| `User` | fullName, email, passwordHash (`select:false`), avatar, globalRole (`user`/`superadmin`), isEmailVerified, isActive, lastLogin | `toJSON` strips secrets; virtual `firstName`; static `findByEmail` |
| `Organisation` | name, slug, description, logo, ownerId→User, plan, stripeCustomerId, subscriptionStatus, trialEndsAt, storageBytes | `pre('validate')` hook generates a unique slug (`acme`, `acme-2`, …) |
| `Membership` | organisationId, userId, role (`owner`/`admin`/`member`), invitedAt, acceptedAt | one per user per organisation |
| `Invitation` | organisationId, email, role, tokenHash (`select:false`), invitedBy, status, expiresAt | virtual `effectiveStatus` reports `expired` once past `expiresAt` |
| `Workspace` | organisationId, name, description, createdBy, status (`active`/`archived`) | |
| `Task` | organisationId, workspaceId, title, description, assignedTo, createdBy, status, priority, dueDate, **attachments[] (embedded)** | virtual `isOverdue`; static `countActive` |
| `Subscription` | organisationId (unique), provider, Stripe/PayPal subscription IDs, pending PayPal approval, plan, status, currentPeriodStart/End, cancelAtPeriodEnd, simulated, **invoices[] (embedded)** | |
| `Plan` | name, slug, price, currency, limits{members, workspaces, activeTasks, apiRequests, storageMb}, features{analytics, auditLogs, dataExport}, Stripe price ID, cached PayPal product/plan IDs and price, isActive | static `ensureDefaults()` seeds Free/Pro/Business; edit this collection to change limits |
| `UsageRecord` | organisationId, metric, quantity, periodStart, periodEnd | statics `incrementWithinLimit`, `getQuantity` |
| `AuditLog` | organisationId, actorId, action, resourceType, resourceId, metadata, createdAt | metadata keys matching `pass|token|secret|card|authorization|cookie` are dropped |
| `FeatureFlag` | key, description, enabled, enabledForPlans[], rolloutPercentage | |
| `Notification` | organisationId, userId, title, message, type, isRead | |
| `Session` | userId, refreshTokenHash, userAgent, expiresAt, revokedAt | refresh tokens are stored only as SHA-256 hashes |
| `AuthToken` | userId, tokenHash, purpose (`verify_email`/`reset_password`/`login_otp`), expiresAt, usedAt, attempts | Single-use tokens; OTP codes expire in 10 minutes and allow up to five guesses |
| `BillingEvent` | namespaced provider event ID, eventType, processingStatus, processedAt | idempotent Stripe/PayPal webhook ledger |

Referencing vs embedding: documents that are queried and grow independently (tasks, workspaces, members) are **referenced**; small, owned, always-read-with-parent data (task attachments, invoices) is **embedded**.

## Indexes

| Collection | Index | Purpose |
|---|---|---|
| users | `{ email: 1 }` **unique** | duplicate registration prevention, login lookup |
| organisations | `{ slug: 1 }` **unique** | |
| memberships | `{ organisationId: 1, userId: 1 }` **unique** · `{ userId: 1 }` | one membership per user/org; "my organisations" |
| invitations | `{ organisationId, email, status }` · `{ tokenHash }` | duplicate-pending check; accept by token |
| workspaces | `{ organisationId }` · `{ organisationId, status }` | |
| tasks | `{ organisationId, workspaceId, status }` · `{ organisationId, assignedTo }` | board columns, "my tasks" |
| subscriptions | `{ organisationId }` unique · `{ stripeSubscriptionId }` sparse · `{ paypalSubscriptionId }` sparse · `{ pendingPaypalSubscriptionId }` sparse | |
| plans | `{ slug }` unique | |
| usagerecords | `{ organisationId, metric, periodStart }` **unique** | exactly one counter per org/metric/month; enables atomic upsert |
| auditlogs | `{ organisationId, createdAt: -1 }` · `{ action, createdAt: -1 }` | |
| featureflags | `{ key }` unique | |
| notifications | `{ userId, isRead, createdAt: -1 }` | bell dropdown |
| sessions | `{ userId }` · `{ refreshTokenHash }` · **TTL** `{ expiresAt }` (`expireAfterSeconds: 0`) | expired sessions removed by MongoDB |
| authtokens | `{ tokenHash }` unique · **TTL** `{ expiresAt }` | expired tokens removed by MongoDB |
| billingevents | `{ stripeEventId }` **unique** (PayPal IDs are `paypal:`-prefixed) | duplicate webhook rejection |

## Aggregation pipelines

| Where | What |
|---|---|
| `orgService.dashboard` | tasks grouped by status; tasks created / completed per day (last 7 days, `$dateToString`); API usage per month |
| `teamService.listMembers` | `$lookup` users, `$match` search, `$facet` for items + total in one query |
| `usageService.monthlyUsageReport` | usage grouped by month and metric |
| `workspaceService.listWorkspaces` | task and completed counts for the page's workspaces in one `$group` (no N+1) |
| `adminController` | organisations by plan; paying organisations by plan (MRR estimate); member counts per organisation |

## Atomicity

- **API metering**: single `findOneAndUpdate(filter: quantity <= limit - 1, update: $inc, upsert)`; the unique index turns "limit reached" and "first request of the month raced" into a duplicate-key error that is retried once.
- **Storage**: `findOneAndUpdate({ storageBytes: { $lte: limit - size } }, { $inc })`.
- **Counted resources**: insert, re-count, delete the new document if the count exceeds the limit. Transactions would need a replica set; this approach keeps standalone MongoDB working.
- **Tokens, invitations, refresh sessions**: claimed with conditional `findOneAndUpdate` so each can be used once.

## Mongoose concepts used (with locations)

Schemas/validation `models/*`; `find/findOne/findById` throughout services; `populate()` in `orgService.listForUser`, `workspaceService.listWorkspaces`, `AuditLog` queries; aggregation (above); compound/unique/TTL indexes (above); middleware `Organisation.pre('validate')`; virtuals `User.firstName`, `Invitation.effectiveStatus`, `Task.isOverdue`; statics `User.findByEmail`, `AuthToken.issue/issueCode/consume/consumeLoginCode`, `UsageRecord.incrementWithinLimit`, `Plan.ensureDefaults`; custom errors `utils/AppError.js`; error normalisation of `ValidationError`, `CastError` and duplicate keys in `middleware/errorHandler.js`; `lean()` on read-only queries.

## Backups

See [runbook.md](runbook.md#backups-and-restore).
