# Krikbuzz Live — Production Deployment Runbook

Production runs on a single AWS EC2 **`t3.small`** instance (`ap-south-1`, `30 GB gp3`, `2 GiB` swap) with Docker Compose behind Caddy automatic HTTPS.

## Topology

| Service | Container | Public Ports | Role |
| :--- | :--- | :---: | :--- |
| `caddy` | `krikbuzz-caddy` | `80`, `443` | Automatic TLS, routes `/api/*` & `/ws` → `api:3001`, rest → `web:3000` |
| `web` | `krikbuzz-web` | None | Next.js 16 + Serwist PWA (`:3000` internal) |
| `api` | `krikbuzz-api` | None | Express REST + raw WebSocket `/ws` + Simulator (`RUN_IN_PROCESS_WORKER=false`) |
| `worker` | `krikbuzz-worker` | None | Separate commentary worker polling PostgreSQL, publishing via Valkey |
| `postgres` | `krikbuzz-postgres` | None | Authoritative PostgreSQL 16 database (`postgres_data` volume) |
| `valkey` | `krikbuzz-valkey` | None | Ephemeral Valkey 8 Pub/Sub (`valkey_data` volume, AOF) |

---

## Everyday Operations (on EC2 in `/opt/krikbuzz`)

```bash
cd /opt/krikbuzz

# Check status & health of all 6 containers
docker compose -f docker-compose.prod.yml ps

# Tail logs
docker compose -f docker-compose.prod.yml logs -f --tail=100 api worker
docker compose -f docker-compose.prod.yml logs -f --tail=100 caddy web

# Check memory / swap / disk usage
free -h
df -h /

# Verify internal security (postgres 5432 & valkey 6379 must NOT be published)
docker compose -f docker-compose.prod.yml port postgres 5432 || echo "postgres is private (OK)"
docker compose -f docker-compose.prod.yml port valkey 6379 || echo "valkey is private (OK)"
```

### Controlling Simulation Mode
Open `https://<APP_DOMAIN>/admin` and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- Pick **`AUTO`** (default — starts on first viewer, stops 20 min after last viewer leaves to save AI credits), **`ALWAYS`** (continuous demo for evaluators), or **`MANUAL`**.
- The chosen mode is stored in PostgreSQL and persists across container restarts and redeploys.

---

## Backups & Restore

### Install Daily Backup Cron (run once on EC2)
Copy [`scripts/backup-prod-db.sh`](../scripts/backup-prod-db.sh) to `/opt/krikbuzz/backup-prod-db.sh`:

```bash
chmod +x /opt/krikbuzz/backup-prod-db.sh
/opt/krikbuzz/backup-prod-db.sh   # verify one dry-run backup
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/krikbuzz/backup-prod-db.sh >> /opt/krikbuzz/backups/backup.log 2>&1") | crontab -
```

### Restore From a Backup
```bash
cd /opt/krikbuzz
source <(grep -E '^POSTGRES_(USER|DB)=' .env)
gunzip -c /opt/krikbuzz/backups/krikbuzz-YYYY-MM-DD_HHMMSS.sql.gz \
  | docker compose -f docker-compose.prod.yml exec -T postgres \
    psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

---

## Cost-Saving & Shutdown Checklist

### Pause Temporarily (keeps all data & IP intact)
1. In AWS Console → **EC2 → Instances** → select `krikbuzz-prod` → **Instance state → Stop instance**.
2. Compute (`~$16/mo`) drops to **`$0/hr`** while stopped. You still pay only for the `30 GB gp3` volume (`~$2.50/mo`) and Elastic IP (`~$3.60/mo` outside Free Tier).
3. To bring it back online later: **Start instance** — Docker containers have `restart: unless-stopped` and boot automatically in ~30 seconds!

### Full Teardown (after evaluation, stops ALL charges)
1. Take one final DB backup (`backup-prod-db.sh`) and download it with `scp` if needed.
2. Delete the DNS `A` record at your domain registrar.
3. **EC2 → Instances** → `krikbuzz-prod` → **Terminate (delete) instance**.
4. **EC2 → Elastic IPs** → **Disassociate** and **Release Elastic IP address** *(unattached Elastic IPs still bill!)*.
5. **EC2 → Volumes** → confirm no leftover unattached `30 GB` volume remains.
6. Check **Billing and Cost Management → Free Tier / Budgets** a day later to confirm `$0` running resources.
