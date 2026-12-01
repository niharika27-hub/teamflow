# Rollback

> The rollback tooling is implemented in `scripts/deploy.sh` and `.github/workflows/deploy.yml` but **has not been demonstrated on real infrastructure**. Practise it in staging before relying on it.

## Automatic rollback

1. **During the rollout** (`deploy.sh <tag>`): if a new API instance does not become healthy within ~2 minutes, or `web` doesn't, the script redeploys the tag stored in `.releases/previous` and exits non-zero (the pipeline fails).
2. **After the rollout** (`deploy.yml`): the smoke-test step (`/healthz`, `/readyz`, `/api/v1/plans`, `/`) runs against the public URL; if it fails, the workflow runs `deploy.sh --rollback`.

## Manual rollback

```bash
cd /opt/teamflow
IMAGE_REGISTRY=ghcr.io/<owner> bash deploy.sh --rollback        # to the previously deployed release
# or to a specific published version:
IMAGE_REGISTRY=ghcr.io/<owner> bash deploy.sh v1.2.2
```

Check afterwards: `curl -fsS https://<domain>/readyz`, `cat .releases/current`, and log in.

## What a rollback does not undo

- **Data.** Containers are rolled back; MongoDB data is not. Releases must therefore keep schema changes backward compatible (add fields, don't rename or remove in the same release as the code that stops using them).
- If a release corrupted data, restore from backup instead (see [runbook.md](runbook.md#backups-and-restore)). `deploy.sh` takes a backup immediately before each release, so the newest archive is the state just before the bad deploy.
- Sessions stay valid across rollbacks unless JWT secrets were changed.
- Stripe webhooks received while the bad version was live may have been processed by it; check the `billingevents` collection and replay failed events from the Stripe dashboard.

## Limits

Rollback depends on the previous images still being in the registry (keep at least the last few tags) and on `.releases/` surviving. A brand-new first deploy has nothing to roll back to.
