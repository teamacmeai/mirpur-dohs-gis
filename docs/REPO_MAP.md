# Repository Map

## Docs & Contracts
- `docs/DECISIONS.md`: Product and architecture decisions (D1-D9).
- `docs/REPO_MAP.md`: One-line index of modules, routes, and tables.
- `docs/_nav.json`: Navigation order, sections, titles, and slugs for `/docs`.
- `contracts/CONTRACTS.md`: Locked data, API, and UI contracts (C1-C6 v1).

## Infra & Root Config
- `docker-compose.yml`: Defines `db`, one-shot `migrate`, `backend`, `frontend` (only published port), and `db_test` (test profile, tmpfs) with healthchecks, `unless-stopped`, and log rotation.
- `docker-compose.dev.yml`: Optional developer override publishing `db` (`127.0.0.1:5432`) and `backend` (`127.0.0.1:8000`).
- `backend/Dockerfile`: Multi-stage slim Python 3.12 non-root container with healthcheck for the FastAPI backend.
- `scripts/start.ps1`: Windows PowerShell launcher (`-Lan`, `-NoBuild`, `-Port`, `-CreateAdmin`, `-DryRun`) with `.env` secret generation and health wait.
- `scripts/stop.ps1`: Windows PowerShell stopper (`-RemoveData` with typed `DELETE` confirmation, `-DryRun`).
- `README.md`: Quick start, first-admin CLI, LAN hosting notes, `TRUST_PROXY`, `pg_dump` backup/restore, Excel walkthrough, and troubleshooting.
- `.env.example`: Complete documented template environment variables for local and production runs.
- `.gitattributes`: Enforces LF line endings for container-bound files.
- `.dockerignore`: Excludes secrets, spreadsheets, caches, and build artifacts from Docker builds.

## Backend Modules
- `backend/app/config.py`: Typed `Settings` via `pydantic-settings` with fail-fast validation in `prod`.
- `backend/app/db.py`: `psycopg_pool.ConnectionPool` lifecycle helpers, `get_conn` dependency, and `transaction` context manager.
- `backend/app/logging_config.py`: Structured logging setup that never logs bodies or headers.
- `backend/app/middleware.py`: `RequestIDMiddleware` and `NoStoreCacheMiddleware` (C6).
- `backend/app/errors.py`: `AppError` and FastAPI exception handlers returning the C6 error envelope.
- `backend/app/main.py`: FastAPI `create_app` factory, lifespan DB pool wiring, and route registration.
- `backend/app/api/health.py`: `GET /api/v1/health` (liveness) and `GET /api/v1/health/ready` (`SELECT 1`).
- `backend/app/api/deps.py`: `require_admin` dependency (cookie, JWT, `is_active`, `Origin`/`Host` check) and protected `admin_router` (`/api/v1/admin`).
- `backend/app/api/auth.py`: `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` with `dohs_session` cookie.
- `backend/app/repositories/admin_users.py`: DB repository for `admin_user` (get, create, set password, set active, touch last login).
- `backend/app/repositories/imports.py`: DB repository for `import_batch`, `import_row`, and `import_warning`.
- `backend/app/repositories/properties_read.py`: Read-only DB access to `property` rows for import diffing.
- `backend/app/repositories/properties_write.py`: DB repository for `property` writes/soft-delete/reactivate and `property_history`.
- `backend/app/services/property_write.py`: Shared `recompute_property()` (derive, effective `plot_key`, `search_text`).
- `backend/app/services/import_apply.py`: Atomic apply, discard, and undo of import batches under advisory lock.
- `backend/app/services/xlsx_reader.py`: In-memory `.xlsx` reader implementing contract C1 rules with size and row caps.
- `backend/app/services/diff.py`: Exact raw-field diff engine (`ADDED`/`CHANGED`/`UNCHANGED`/`MISSING`/`SKIPPED_DELETED`), `overridden_fields`, stable `diff_hash`.
- `backend/app/services/import_stage.py`: Stages parsed workbooks into `import_*` tables without modifying `property`.
- `backend/app/api/imports.py`: Admin-only import routes (`POST/GET /api/v1/admin/imports`, `GET /{id}`, `/diff`, `/warnings`, `POST /{id}/apply|discard|undo`).
- `backend/app/schemas/plots.py`: Pydantic schemas for admin plot summary, row, detail, history, pagination, and write requests.
- `backend/app/repositories/plots.py`: DB repository for plot summary list, trigram search, history, geometry check, manual insert, and override updates.
- `backend/app/repositories/plot_geometry.py`: PostGIS repository for `plot_geometry` validation (`ST_IsValid`/`ST_MakeValid`), upsert, and C4 map features.
- `backend/app/services/polygon_import.py`: C4 GeoJSON polygon validation, EPSG:4326 CRS check, key matching, report, and idempotent import service.
- `backend/app/services/plots.py`: Admin plot read/write service (validation, overrides, history, soft delete/restore, `recompute_property`).
- `backend/app/api/plots.py`: Admin-only plot and empty C4 map routes on `admin_router`.
- `backend/app/services/auth.py`: Argon2id hashing/verification (with dummy hash), min password length 12, HS256 JWT helpers.
- `backend/app/services/ratelimit.py`: Per-process in-memory sliding-window rate limiter and `TRUST_PROXY`-aware client IP helper.
- `backend/app/cli.py`: Admin account CLI (`create-admin`, `set-password`, `deactivate`), `import-polygons`, `export-api-docs`, and `export-db-docs`.
- `backend/app/services/docs_export.py`: Generators for `docs/API.generated.md` (route table) and `docs/DATABASE.generated.md` (live schema).
- `backend/alembic/env.py`: Alembic runner reading `DATABASE_URL` as `postgresql+psycopg://`.
- `backend/alembic/versions/0001_extensions.py`: Forward-only migration enabling `postgis` and `pg_trgm`.
- `backend/alembic/versions/0002_core_tables.py`: Forward-only migration creating core tables, constraints, and indexes.
- `backend/app/domain/fold.py`: Pure text folding helper (`fold`) for search and fallback identities.
- `backend/app/domain/plot_key.py`: Pure plot key normaliser (`normalize_plot_key`) per contract C2.
- `backend/app/domain/flags.py`: Pure joint plot flag parser (`parse_joint_flag`).
- `backend/app/domain/joining.py`: Pure joint plot description parser (`parse_joining`) that never expands ranges.
- `backend/app/domain/rowmodel.py`: `RawRow`, `DerivedRow`, `derive`, and `assign_identities` per contract C2.
- `backend/app/domain/effective.py`: `effective_view` (overrides over raw/derived) and `build_search_text`.

## Database Tables
- `admin_user`: Admin accounts (CLI-managed, `role='admin'`, case-insensitive unique username).
- `import_batch`: Metadata and status lifecycle for uploaded Excel import batches.
- `import_row`: Staged verbatim `raw_*` columns and derived identity/hash per Excel row.
- `import_warning`: Per-batch and per-row import validation warnings.
- `property`: Plot-centric property records with verbatim `raw_*`, derived fields, `overrides`, active `plot_key` partial unique index, and `search_text` GIN trigram index.
- `property_history`: Per-field audit log for import and admin edits indexed by `(property_id, changed_at DESC)`.
- `plot_geometry`: Reserved PostGIS `MultiPolygon` (EPSG:4326) table with GIST index (empty until PH-13).

## Backend Tests
- `backend/tests/conftest.py`: Shared pytest fixtures for non-DB API tests.
- `backend/tests/test_health.py`: Tests for `/api/v1/health` and `/api/v1/health/ready`.
- `backend/tests/test_config.py`: Tests for settings defaults and fail-fast `prod` validation.
- `backend/tests/test_errors.py`: Tests for C6 error envelope shape and `Cache-Control: no-store`.
- `backend/tests/test_migrations.py`: `@pytest.mark.db` tests for Alembic upgrade on empty `db_test`, schema objects, CHECK constraints, and partial unique index.
- `backend/tests/test_auth.py`: Tests for password hashing, JWT, rate limiter, login/logout/me, cookie flags, lockout, `admin_router`, `Origin` check, CLI, and log hygiene.
- `backend/tests/test_imports.py`: Synthetic unit and API tests for C1 xlsx parsing, diff categories, overrides, auth guard, and log hygiene.
- `backend/tests/test_import_apply.py`: `@pytest.mark.db` tests for apply, idempotency, overrides, manual rows, `deactivate_missing`, rollback, discard, and undo.
- `backend/tests/test_access.py`: Deny-by-default C3 route-table walk, 401 guard, deactivated-user, and `no-store` tests.
- `backend/tests/test_plots.py`: `@pytest.mark.db` tests for summary/gzip, search, edit/revert/delete/restore, history, and `plot_key` conflicts.
- `backend/tests/test_polygon_import.py`: `@pytest.mark.db` tests for polygon ingestion, matching report, invalid geometry, modes, dry-run, and C4 `/map/plots`.

## Frontend Modules & Tests
- `frontend/next.config.mjs`: Standalone Next.js config, `/api/:path*` rewrite via `BACKEND_INTERNAL_URL`, and security headers.
- `frontend/Dockerfile`: Multi-stage Node 20 Alpine non-root container for the Next.js app.
- `frontend/src/middleware.ts`: Nonce-based CSP (no `unsafe-eval`) and `/admin/*` cookie redirect guard.
- `frontend/src/lib/{types,format,api,session}.ts`: C3/C4/C6 types, `displayValue`, typed `apiFetch` with 401 hook, and `/auth/*` helpers.
- `frontend/src/components/ui/`: `Button`, `Chip`, `StatCard`, `FieldRow`, `Sheet`, `Dialog`, `Skeleton`, `EmptyState`, `ErrorState`, `Spinner`.
- `frontend/src/components/admin/{LogoutButton,AdminSessionWatcher}.tsx`: Sign-out button and client-side 401 redirect watcher.
- `frontend/src/app/page.tsx`: Plain public Leaflet basemap page with "Admin login" link and zero API calls (C3).
- `frontend/src/app/admin/login/page.tsx`: Admin sign-in page with generic error copy.
- `frontend/src/app/admin/(protected)/{layout,page}.tsx`: Server-side `/auth/me` session guard, admin header, and `/admin` split-map shell.
- `frontend/src/lib/{selection.tsx,useSummaries.ts,usePlotFeatures.ts}`: C5 `SelectionProvider`/`useSelection` with URL sync, single-fetch `/admin/plots/summary`, and single-fetch `/admin/map/plots` hooks.
- `frontend/src/components/map/{MapView,PlotLayer,plotStyles,MapClientLoader}.tsx`: Client-only env-driven Leaflet map, interactive SVG C5 `PlotLayer` with glow/tooltip/joint highlighting, style helpers, and `ssr:false` loader.
- `frontend/src/components/search/PlotSearch.tsx`: Accessible client-side ARIA combobox over plot summaries (max 20 results).
- `frontend/src/components/plot/{PlotSidebar,PlotHeader,PlotStats,JoiningPlots,PlotDetailsList,PlotTooltipCard}.tsx`: Property panel with `actions` slot and presentational tooltip card.
- `frontend/src/components/admin/AdminMapShell.tsx`: Split-screen admin map workspace connecting summaries, selection, search, property panel, and plot management drawers/dialogs.
- `frontend/src/lib/plotsApi.ts`: Typed API functions, field definitions, and validation for PH-07 plot read/write/history endpoints.
- `frontend/src/components/plot/{PlotActions,EditPlotDrawer,HistoryDrawer,DeleteRestoreDialog,AddPlotDialog}.tsx`: Quick Actions slot, raw-vs-current editor with revert, paginated history timeline, delete/restore confirm dialog, and manual add-plot form.
- `frontend/src/components/admin/PlotsTable.tsx`: Searchable, filterable, paginated admin plots table with "Add plot" and row-to-map navigation.
- `frontend/src/app/admin/(protected)/plots/page.tsx`: Protected `/admin/plots` route rendering `PlotsTable`.
- `frontend/src/lib/{importsApi,warningCatalog,importCopy}.ts`: Typed PH-05/PH-06 import API client, plain-English warning catalog (C1/C2/PH-03), and jargon-free copy helpers.
- `frontend/src/components/imports/{ImportWizard,ReviewQueue}.tsx`: Guided 3-step Excel update wizard with "Past updates" and undo, plus grouped review queue linking to the map.
- `frontend/src/app/admin/(protected)/{imports/page.tsx,review/page.tsx}`: Protected `/admin/imports` and `/admin/review` routes.
- `frontend/src/lib/docs.ts`: Server-side loader for `_nav.json`, Markdown files (`docs/`, `contracts/`, `README.md`), outlines, search index, and `DOCS_ENABLED` check.
- `frontend/src/components/docs/{DocsShell,MarkdownView}.tsx`: Admin docs layout (nav, search, outline, prev/next, mobile menu, print styles) and safe `react-markdown` renderer with copy buttons.
- `frontend/src/app/docs/{layout.tsx,page.tsx,[...slug]/page.tsx}`: Guarded, `noindex`, `DOCS_ENABLED`-gated `/docs` routes.
- `frontend/src/__tests__/`: Vitest tests for `displayValue`, `apiFetch`, UI primitives, login flow, middleware guard, public map, search, sidebar, URL selection sync, plot management, and Excel import/review/jargon lint.
