# Operations runbook

All commands run in the deployment directory on the server (where `docker-compose.prod.yml` and `.env.production` live):

```bash
alias dc='docker compose --env-file .env.production -f docker-compose.prod.yml'
```

> Written but **not yet exercised** on a real server. Verify each procedure once in staging.

## Daily checks

```bash
dc ps                                   # all services Up (healthy)
curl -fsS https://<domain>/readyz       # {"status":"ready","checks":{"mongodb":"up"}}
dc logs --since 1h api1 api2 | grep -c '"level":50'   # error-level log lines
```

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| Site unreachable | `web` container down / certificate missing | `dc ps`; `dc logs web`; if "cannot load certificate", repeat TLS step in [deployment.md](deployment.md) |
| Browser shows certificate error | renewal failed | `dc logs certbot`; `dc exec certbot certbot renew --dry-run`; make sure port 80 is open |
| `502 Bad Gateway` | both API instances down/unhealthy | `dc logs --tail 100 api1 api2`; commonly a missing env var (API exits at start) or MongoDB down |
| `/readyz` returns 503 | MongoDB unreachable | `dc ps mongo`; `dc logs mongo`; check disk space (`df -h`) |
| API container restarts repeatedly | startup validation failed | `dc logs api1` shows `Missing required environment variables: …` |
| Users get `429 RATE_LIMITED` | Nginx or API limiter | check `dc logs web`; raise limits only if traffic is legitimate |
| Customers can't pay / plan not updating | webhook failing | Stripe dashboard → Webhooks → recent deliveries; `dc logs api1 | grep -i webhook`; confirm `STRIPE_WEBHOOK_SECRET`; failed events are stored as `billingevents.processingStatus = failed` and Stripe retries |
| OTP email request returns 503 or no code arrives | SMTP is missing or rejected the message | Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in the server environment; check provider logs. OTP codes are never shown in the app or development outbox. |
| Verification / invite emails missing | SMTP not configured or rejected | Set `SMTP_*` in the server environment and check provider logs. |
| Disk filling up | backups, uploads, Docker logs | `du -sh backups`; `docker system df`; adjust `RETENTION_DAYS` |
| Memory growth | check `/metrics` (`memoryMb`) with the metrics token | `dc restart api1` then `api2` (one at a time) |

## Common tasks

- **Promote a super admin / suspend a user in an emergency**: see [deployment.md](deployment.md#one-time-server-setup-single-host) (promotion) or use the Admin console → Users → Suspend (revokes all sessions).
- **Rotate secrets**: change `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` → every user is signed out on the next deploy.
- **Change plan limits**: edit the `plans` collection (`db.plans.updateOne({ slug: 'pro' }, { $set: { 'limits.workspaces': 30 } })`). The API caches plans for up to 15 seconds.
- **Toggle a feature without deploying**: Admin console → Feature flags.

## Backups and restore

Backups: `bash backup.sh` (gzip `mongodump` archive in `./backups`, files older than `RETENTION_DAYS` — default 14 — are deleted). `deploy.sh` takes one automatically before each release; schedule the daily one with cron (see [deployment.md](deployment.md)). Copy `./backups` off the server (object storage or another host); a backup on the same disk does not protect against disk loss. Back up the `uploads` volume separately. If you use MongoDB Atlas, enable its managed continuous backups instead.

### Restore verification procedure (do this regularly and after changing backup tooling)

1. Pick the newest archive: `ls -lt backups | head`.
2. Restore into a **separate** database (the default; it never touches live data):
   ```bash
   bash restore.sh backups/teamflow-<timestamp>.archive.gz     # → database teamflow_restore_check
   ```
   The script prints document counts for every collection and fails if `users` is missing.
3. Compare counts with production: `dc exec mongo mongosh … --eval 'db.users.countDocuments()'` against `teamflow` and `teamflow_restore_check`.
4. Optionally boot a throwaway API against the check database, log in, and open the dashboard.
5. Drop the check database: `dc exec mongo mongosh … teamflow_restore_check --eval 'db.dropDatabase()'`.
6. Record date, archive name, counts and who verified below.

| Date | Archive | Result | By |
|---|---|---|---|
| *(no restore test has been performed yet)* | | | |

### Disaster recovery

1. Provision a new host, install Docker, restore `.env.production` from your secrets manager, and `docker login`.
2. Re-create the TLS certificate (deployment.md step 3) or restore the `certs` volume.
3. Start only MongoDB: `dc up -d mongo`.
4. Restore the latest archive **into the live database name**: `CONFIRM_OVERWRITE=yes bash restore.sh backups/<archive> teamflow`. Restore the uploads archive into the `uploads` volume.
5. `IMAGE_REGISTRY=… bash deploy.sh <last-good-tag>`; run the smoke checks (`/readyz`, log in, open a workspace).
6. Point DNS to the new host if its IP changed.

Recovery point objective = time since the last backup (up to 24 h with a nightly schedule); recovery time objective depends on archive size and provisioning time (not measured).
