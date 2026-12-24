from typing import Any

from fastapi import APIRouter, Depends
from psycopg import Connection

from app.db import get_conn
from app.errors import AppError

router = APIRouter(prefix="/api/v1/health", tags=["health"])


@router.get("")
def health_live() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready")
def health_ready(conn: Connection[dict[str, Any]] = Depends(get_conn)) -> dict[str, str]:  # noqa: B008
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 AS ok")
            row = cur.fetchone()
        if not row or row.get("ok") != 1:
            raise AppError(503, "SERVICE_UNAVAILABLE", "Database readiness check failed.")
    except AppError:
        raise
    except Exception as exc:
        raise AppError(503, "SERVICE_UNAVAILABLE", "Database is not reachable.") from exc
    return {"status": "ready"}
