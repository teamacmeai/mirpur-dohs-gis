from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi import Request
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def create_pool(database_url: str) -> ConnectionPool[Connection[dict[str, Any]]]:
    return ConnectionPool(
        conninfo=database_url,
        min_size=1,
        max_size=10,
        open=False,
        kwargs={"row_factory": dict_row},
    )


def get_conn(request: Request) -> Iterator[Connection[dict[str, Any]]]:
    pool: ConnectionPool[Connection[dict[str, Any]]] = request.app.state.db_pool
    with pool.connection() as conn:
        yield conn


@contextmanager
def transaction(conn: Connection[dict[str, Any]]) -> Iterator[Connection[dict[str, Any]]]:
    with conn.transaction():
        yield conn
