# Deployment

> **Status:** nothing in this document has been executed by the author (no server, domain or container runtime was available). Treat it as a reviewed procedure to follow and verify, and update it where reality differs. See [STATUS.md](STATUS.md).

## Environments

| Environment | Where | Billing | Database |
|---|---|---|---|
| Development | your machine (`npm run dev:*` or `docker compose up`) | simulator (`BILLING_SIMULATION=true`) | local MongoDB |
| Staging | a separate small server using the same Compose files and a **separate** `.env.production` | Stripe **test** keys | its own MongoDB volume / Atlas cluster |
| Production | production server | Stripe **live** or PayPal **live** keys, `BILLING_SIMULATION` is forced off | its own MongoDB, own secrets |

Never reuse secrets, databases, Stripe keys or PayPal credentials between environments. The seed script refuses to run when `NODE_ENV=production`.

## Environment variables

Authoritative lists: `server/.env.example` (API), `client/.env.example` (frontend), `.env.production.example` (server deployment). Required at API start-up (validated, the process exits otherwise): `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`. Only `VITE_API_URL` is exposed to the browser; it is not a secret.

Useful optional tuning: `AUTH_RATE_LIMIT_MAX`, `SENSITIVE_RATE_LIMIT_MAX`, `GLOBAL_RATE_LIMIT_MAX`, `TRIAL_DAYS`, `METRICS_TOKEN`, `LOG_LEVEL`, `UPLOAD_DIR`.

## One-time server setup (single host)

Prerequisites: a Linux host with Docker + Compose plugin, a DNS `A` record for your domain pointing to it, ports 80/443 open.

1. Create the deployment directory (e.g. `/opt/teamflow`) and copy in `docker-compose.prod.yml` and `scripts/*.sh` (the deploy workflow also uploads them).
2. Create `.env.production` from `.env.production.example` and fill every value. Restrict it: `chmod 600 .env.production`.
3. Issue the first TLS certificate (Nginx cannot start without one). With nothing listening on port 80:
   ```bash
   docker run --rm -p 80:80 -v teamflow_certs:/etc/letsencrypt certbot/certbot certonly \
     --standalone --cert-name teamflow -d teamflow.example.com --email you@example.com --agree-tos --no-eff-email
   ```
   The volume name is `<project>_certs`; the project name in `docker-compose.prod.yml` is `teamflow`. The `certbot` service in the stack renews certificates every 12 hours (webroot challenge served by Nginx).
4. Log in to the registry (`docker login ghcr.io`) and run the first deploy: `IMAGE_REGISTRY=ghcr.io/<owner> bash deploy.sh v1.0.0`.
5. Configure one or both billing providers. For Stripe, register `https://<domain>/api/v1/billing/webhook` and configure its recurring prices. For PayPal, register `https://<domain>/api/v1/billing/paypal/webhook` in the PayPal app and subscribe to `BILLING.SUBSCRIPTION.ACTIVATED`, `BILLING.SUBSCRIPTION.UPDATED`, `BILLING.SUBSCRIPTION.CANCELLED`, `BILLING.SUBSCRIPTION.SUSPENDED`, `BILLING.SUBSCRIPTION.EXPIRED`, `BILLING.SUBSCRIPTION.PAYMENT.FAILED`, and `PAYMENT.SALE.COMPLETED`; set `PAYPAL_WEBHOOK_ID`. Select the provider using `BILLING_PROVIDER`; PayPal prices and currency use the `PAYPAL_*` settings. Never use Sandbox credentials in production.
6. Schedule backups: `0 2 * * * cd /opt/teamflow && bash backup.sh >> backup.log 2>&1`.
7. Create a super admin: register normally, then promote in MongoDB:
   ```bash
   docker compose --env-file .env.production -f docker-compose.prod.yml exec mongo mongosh -u "$MONGO_USER" -p "$MONGO_PASSWORD" --authenticationDatabase admin teamflow \
     --eval 'db.users.updateOne({ email: "you@example.com" }, { $set: { globalRole: "superadmin" } })'
   ```

## CI/CD

`.github/workflows/ci.yml` runs on every pull request and push to `main`: server lint + tests, client lint + tests + build, Playwright end-to-end (with a MongoDB service), `npm audit` (high/critical, production dependencies), Docker builds, `nginx -t` on the production config, Trivy image scans (HIGH/CRITICAL, fixable), and Compose validation. **It never deploys.**

`.github/workflows/deploy.yml` runs on version tags (`v1.2.3`) or manually: re-runs tests, builds and pushes `teamflow-api` and `teamflow-web` images to GHCR tagged with the version, then deploys over SSH in a job bound to the `production` environment, runs smoke tests (`/healthz`, `/readyz`, `/api/v1/plans`, `/`), and rolls back automatically if they fail.

Configure in GitHub (Settings → Environments → `production`):

| Kind | Name | Value |
|---|---|---|
| Protection | Required reviewers | at least one approver (this is the approval gate) |
| Secret | `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` | SSH target and a dedicated deploy key |
| Variable | `DEPLOY_PATH`, `PRODUCTION_URL` | e.g. `/opt/teamflow`, `https://teamflow.example.com` |

Also restrict who can push tags and protect `main`. The registry login on the server uses the workflow's short-lived `GITHUB_TOKEN`.

## Rolling deployment

`scripts/deploy.sh <tag>`: pre-deploy backup → pull images → start MongoDB → restart `api1`, wait until healthy, then `api2`, wait until healthy → restart `web`. While one API instance restarts, Nginx sends traffic to the other (passive health checking with `max_fails`), so there is no downtime for API requests when both instances are healthy beforehand. If any health check fails, the script automatically redeploys the previous tag. The released tag is recorded in `.releases/current` (and the one before it in `.releases/previous`). See [rollback.md](rollback.md).

**Limitations of single-host hosting**

- One server is a single point of failure: host, disk or network loss means downtime. Two API containers protect against deploys and process crashes only.
- Replacing the `web` (Nginx) container drops open connections for a moment (typically under a second).
- Open-source Nginx has no active health checks; a dead upstream is detected by failed requests. Docker health checks gate the rollout.
- MongoDB is a single node (no replica set), so there are no multi-document transactions and a database restart is an outage. Use MongoDB Atlas (or a replica set) if you need more.
- Uploads live on a local Docker volume shared by both API containers; they are not replicated. Back that volume up too (`docker run --rm -v teamflow_uploads:/data -v "$PWD/backups":/b alpine tar czf /b/uploads-$(date +%F).tgz -C /data .`).
- Database migrations are not versioned; schema changes must stay backward compatible with the previous release so a rollback is safe.

## Monitoring

`GET /healthz` (liveness) and `GET /readyz` (MongoDB) are exposed for monitors: create UptimeRobot HTTP(s) monitors on both and enable its email alerts. Set `SENTRY_DSN` to enable Sentry exception capture (no-op when unset). `GET /metrics` (token protected) returns request count, error count, average latency, uptime, memory and DB status. Logs are structured JSON (Pino) with request ids and are rotated by Docker (`10m × 5`).
