# Agent Rules (Mirpur DOHS GIS & Property Information System)

Applies to coding agents (Claude Code or similar) at medium reasoning effort. Keep answers short and work in small steps.

## Session & Context
1. At the start of every session, read `PROGRESS.md`, then `docs/REPO_MAP.md` (if present), before opening any other file.
2. Never scan, read, or index `.venv/`, `node_modules/`, `.next/`, `dist/`, `build/`, `__pycache__/`, `.pytest_cache/`, `.ruff_cache/`, `.git/`, Docker volumes, or `*.log` files.
3. Do one task per prompt. For anything larger than a small change, propose a short plan and wait for approval.
4. If requirements are unclear or conflict with existing code, ask one concise question instead of guessing.

## Code & Diff Hygiene
5. Keep diffs minimal: change only what the task needs. No reformatting, renaming, or drive-by refactors.
6. Python: type hints everywhere, small functions, `ruff` clean. TypeScript: `strict`, no `any` without a comment explaining why.
7. Never edit an applied Alembic migration. Always add a new forward migration (raw SQL via `op.execute`).
8. Do not add or upgrade dependencies without asking. Pin any approved package exactly in `backend/requirements.txt` or `frontend/package.json`.

## Security, Privacy & Contracts
9. Never commit `.env` or secrets. Read config through `app/config.py` (backend) or `process.env` / `NEXT_PUBLIC_*` (frontend).
10. Privacy & logging: never log, store, or transmit passwords, JWTs, cookies, uploaded file contents, owner names, phone numbers, emails, or full request/response bodies. Use synthetic data in tests and fixtures. Never persist the uploaded `.xlsx`.
11. Treat `contracts/CONTRACTS.md` (C1-C6) and `backend/tests/fixtures/` as locked contracts. Update contract text, schemas, types, fixtures, and contract tests together, and only when the phase entry says so.
12. Add or update tests with every change. Tests must not call live external APIs, the dev database, or a real browser. DB tests use the disposable `db_test` service only.

## Testing & Handoff
13. Do not run installs, migrations, Docker, or tests yourself. Print the exact commands for the user to run (backend: `docker compose run --rm backend pytest -q`, add `-m db` for DB tests; frontend: `npm run lint && npm run test`). The user will paste logs if something fails.
14. At the end of each task, update `PROGRESS.md` with what changed and what is next, and add one line per new module, route, or table to `docs/REPO_MAP.md`. Do not tick checkboxes in `IMPLEMENTATION_PLAN.md`.

## Domain-Specific Rules (Mirpur DOHS)
15. **Data fidelity:** The committee's data is read-only input. `raw_*` columns hold exactly what the Excel contained (C1) and are only written by the import apply step. Never "clean" a raw value. Normalised values (`plot_key`, `joint_members`, `status_flags`, search blobs) are derived by `app/domain/` code. Admin corrections go in `property.overrides` and history, never in `raw_*`.
16. **Access control (admin-only):** Viewers see a plain map and nothing else. Every data route lives under `/api/v1/admin/` on the single router protected by `require_admin`; only `/api/v1/health*` and `/api/v1/auth/*` are open (C3). Never add a route outside that router and keep the route-table test passing. Data responses send `Cache-Control: no-store`. Never bundle plot, owner, or polygon data into frontend code, fixtures, or static files.
17. **Auth:** Admin accounts are created by CLI only. Session is an `HttpOnly`, `SameSite=Strict` cookie; no tokens in `localStorage`, URLs, or logs. Check `is_active` in the database on every admin request. Unsafe methods verify `Origin`/`Host`.
18. **Frontend rendering:** No `dangerouslySetInnerHTML`; render all committee text as plain text. Leaflet and `react-leaflet` only in client components loaded with `ssr: false`. All API calls go through `lib/api.ts`. Missing values display as an em dash via `displayValue`. The anonymous `/` page is a plain map and must make no data requests. Admin copy is plain language for older, non-technical users (never show batch, diff, hash, override, identity, plot_key); base font 18px, buttons at least 48px tall.
19. **Polygon deferral:** Until PH-13 / PH-14, do not write hover, glow, or click-on-map logic and do not ingest polygons. Only the C4 / C5 contracts, `plot_geometry` table, and the empty `PlotLayer` extension point exist. The polygon layer talks to the app only through `useSelection` (C5).
20. **Windows & PowerShell:** Scripts must run on Windows PowerShell 5.1 and PowerShell 7 without admin rights, use ASCII only, set `$ErrorActionPreference = 'Stop'`, and support `-DryRun`. Keep LF line endings for container-bound files (`.gitattributes`).