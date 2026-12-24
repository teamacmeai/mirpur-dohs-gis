# Repository Map

## Docs & Contracts
- `docs/DECISIONS.md`: Product and architecture decisions (D1-D9).
- `docs/REPO_MAP.md`: One-line index of modules, routes, and tables.
- `contracts/CONTRACTS.md`: Locked data, API, and UI contracts (C1-C6 v1).

## Infra & Root Config
- `docker-compose.yml`: Defines `db` (PostGIS), `backend` (FastAPI), and `db_test` (test profile, tmpfs) with no host-published ports.
- `backend/Dockerfile`: Slim Python 3.12 non-root container for the FastAPI backend.
- `.env.example`: Template environment variables for local and production runs.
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
- `backend/alembic/env.py`: Alembic runner reading `DATABASE_URL` as `postgresql+psycopg://` (no revisions yet).

## Backend Tests
- `backend/tests/conftest.py`: Shared pytest fixtures for non-DB API tests.
- `backend/tests/test_health.py`: Tests for `/api/v1/health` and `/api/v1/health/ready`.
- `backend/tests/test_config.py`: Tests for settings defaults and fail-fast `prod` validation.
- `backend/tests/test_errors.py`: Tests for C6 error envelope shape and `Cache-Control: no-store`.
