# Mirpur DOHS GIS & Property Information System

Admin-only property information and GIS map system built with Next.js, FastAPI, PostgreSQL/PostGIS, and Docker Compose.

Anonymous visitors see a plain basemap on `/` and nothing else. All plot records, search, edits, and Excel imports require an admin login under `/admin`.

## Quick Start (Windows)

Prerequisites: **Docker Desktop** installed and running.

```powershell
# Start the application (creates .env with random secrets on first run)
.\scripts\start.ps1
```

Open `http://localhost:3000`.

To stop the application while keeping all data:

```powershell
.\scripts\stop.ps1
```

To wipe containers **and** database volumes (requires typing `DELETE`):

```powershell
.\scripts\stop.ps1 -RemoveData
```

Preview script actions without running Docker:

```powershell
.\scripts\start.ps1 -DryRun
.\scripts\stop.ps1 -DryRun
```

## First Admin Account

Admin accounts are created via the CLI only (no public sign-up). After starting the app:

```powershell
docker compose exec backend python -m app.cli create-admin <username>
```

You can also pass `-CreateAdmin <username>` to `start.ps1`.

Passwords must be at least 12 characters. To reset a password or deactivate an account:

```powershell
docker compose exec backend python -m app.cli set-password <username>
docker compose exec backend python -m app.cli deactivate <username>
```

## LAN Hosting (Committee Local Network)

To expose the app on the local network for the current run:

```powershell
.\scripts\start.ps1 -Lan
```

This sets `APP_BIND=0.0.0.0` and `COOKIE_SECURE=false` for that run and prints the machine's LAN IPv4 URL(s).

Operational notes:
- **Static IP:** Assign a static IP (or DHCP reservation) to the host machine so the URL does not change.
- **Windows Firewall:** Add an inbound TCP rule manually for port `3000` (or your custom `APP_PORT`) restricted to the Private/local network profile. `start.ps1` does not modify firewall rules.
- **HTTPS / Reverse Proxy (optional later):** Terminate TLS in front of `127.0.0.1:3000` (for example with Caddy or Nginx), set `COOKIE_SECURE=true`, and set `TRUST_PROXY=true` only when the proxy overwrites `X-Forwarded-For` with the real client IP.

## Security & Proxy Configuration

- Only the `frontend` container publishes a host port (`${APP_BIND:-127.0.0.1}:${APP_PORT:-3000}`). `db` and `backend` stay internal on the Docker network.
- In `ENV=prod`, `/docs`, `/redoc`, and `/openapi.json` are disabled.
- Login is rate-limited per IP (5 attempts per 15 minutes).
- `TRUST_PROXY`: Keep `false` when running directly on localhost or LAN. Set to `true` only behind a trusted reverse proxy that sets `X-Forwarded-For`.

## Backup and Restore (`pg_dump`)

Create a backup:

```powershell
docker compose exec -T db pg_dump -U dohs_app -d mirpur_dohs --format=custom > backup.dump
```

Restore from a backup (replace the database contents):

```powershell
Get-Content -Raw -AsByteStream backup.dump | docker compose exec -T db pg_restore -U dohs_app -d mirpur_dohs --clean --if-exists
```

Store backups securely; they contain sensitive property owner information.

## Excel Update Walkthrough

1. Sign in at `/admin/login`.
2. Click **Update data from Excel** in the top navigation bar (or visit `/admin/imports`).
3. Choose the committee `.xlsx` file. The file is read in memory and never saved to disk.
4. Review the plain-language summary of added, changed, unchanged, and missing plots, plus any warnings.
5. Keep **Remove missing plots** off unless you intentionally want missing rows marked deleted.
6. Confirm and apply. You can review past updates and undo the latest applied update from the same page.

## Preparing polygons in QGIS

Before importing polygons into the system, prepare the layer in QGIS and export it as an EPSG:4326 GeoJSON file.

### Hand-off checklist
1. Draw **one polygon per plot** (multi-part plots should be a single `MultiPolygon`).
2. Turn **snapping on** so neighbouring plots share clean edges without gaps or overlaps.
3. Store the plot number as a **text** field named `plot_no` (or `plot_key` / `plot`) so leading zeros survive.
4. Run **Vector > Geometry Tools > Check Validity** and fix any reported errors.
5. Run the **Topology Checker** to confirm there are no overlapping or invalid polygons.
6. Export using **Layer > Export > Save Features As...**, set Format to **GeoJSON**, and set CRS strictly to **EPSG:4326 - WGS 84**. Files in any other CRS are rejected (never reprojected silently).

### Preview and import
Place the exported file in `./private/` (ignored by Git) and run a dry-run first to inspect the matching report without writing to the database:

```powershell
docker compose run --rm -v "${PWD}/private:/data:ro" backend python -m app.cli import-polygons /data/<file>.geojson --dry-run
```

To load the polygons once the report looks clean:

```powershell
docker compose run --rm -v "${PWD}/private:/data:ro" backend python -m app.cli import-polygons /data/<file>.geojson
```

Optional flags:
- `--make-valid` — repair invalid geometries using PostGIS `ST_MakeValid`.
- `--mode fill-missing` *(default)* — only fill plots that have no shape yet; never touch existing shapes.
- `--mode update-imported` — also replace shapes whose last source was `qgis_import`; shapes edited in the app (`source='app'`) are skipped and listed.
- `--mode replace-all --yes` — replace every matched shape (requires `--yes`).

## Troubleshooting

- **Docker daemon not running:** Open Docker Desktop and wait until it shows running, then re-run `.\scripts\start.ps1`.
- **Placeholder secrets error:** Replace `change-me-in-local-env` and `dev-insecure-change-me` in `.env`, or delete `.env` only on a fresh setup so `start.ps1` generates new ones.
- **Port already in use:** Run `.\scripts\start.ps1 -Port 3001` or change `APP_PORT` in `.env`.
- **Service health timeout:** Inspect status and logs with `docker compose ps` and `docker compose logs --tail=50 backend`.
- **Developer local ports:** Use `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d` to temporarily publish `db` (`127.0.0.1:5432`) and `backend` (`127.0.0.1:8000`).
