import os
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg.errors import CheckViolation, UniqueViolation

DEFAULT_TEST_DB_URL = "postgresql://dohs_test:dohs_test_password@db_test:5432/mirpur_dohs_test"
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def _test_db_url() -> str:
    return os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DB_URL)


@pytest.fixture(scope="module")
def migrated_db_url() -> Iterator[str]:
    url = _test_db_url()
    with psycopg.connect(url, autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute("DROP SCHEMA IF EXISTS public CASCADE;")
            cur.execute("CREATE SCHEMA public;")

    previous_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = url
    try:
        cfg = Config(str(ALEMBIC_INI))
        command.upgrade(cfg, "head")
    finally:
        if previous_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous_db_url

    yield url


@pytest.fixture()
def db_conn(migrated_db_url: str) -> Iterator[psycopg.Connection]:
    with psycopg.connect(migrated_db_url, autocommit=False) as conn:
        yield conn
        conn.rollback()


@pytest.mark.db
def test_upgrade_head_creates_extensions_tables_and_indexes(db_conn: psycopg.Connection) -> None:
    with db_conn.cursor() as cur:
        cur.execute("SELECT version_num FROM alembic_version;")
        versions = [row[0] for row in cur.fetchall()]
        assert versions == ["0002_core_tables"]

        cur.execute("SELECT extname FROM pg_extension WHERE extname IN ('postgis', 'pg_trgm');")
        extensions = {row[0] for row in cur.fetchall()}
        assert extensions == {"postgis", "pg_trgm"}

        cur.execute(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
            """
        )
        tables = {row[0] for row in cur.fetchall()}
        expected_tables = {
            "admin_user",
            "import_batch",
            "import_row",
            "import_warning",
            "property",
            "property_history",
            "plot_geometry",
        }
        assert expected_tables.issubset(tables)

        cur.execute("SELECT indexname FROM pg_indexes WHERE schemaname = 'public';")
        indexes = {row[0] for row in cur.fetchall()}
        expected_indexes = {
            "uq_admin_user_username_lower",
            "uq_property_active_plot_key",
            "ix_property_search_text_trgm",
            "ix_property_history_property_changed_at",
            "ix_plot_geometry_geom",
        }
        assert expected_indexes.issubset(indexes)

        cur.execute("SELECT COUNT(*) FROM plot_geometry;")
        assert cur.fetchone() == (0,)


@pytest.mark.db
def test_check_constraints_reject_invalid_values(db_conn: psycopg.Connection) -> None:
    with db_conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO admin_user (username, password_hash, role)
            VALUES ('test_admin', 'hash-placeholder', 'admin')
            RETURNING id;
            """
        )
        admin_id = cur.fetchone()[0]

        with pytest.raises(CheckViolation):
            cur.execute("SAVEPOINT sp_role;")
            cur.execute(
                """
                INSERT INTO admin_user (username, password_hash, role)
                VALUES ('bad_role_admin', 'hash-placeholder', 'superadmin');
                """
            )
        cur.execute("ROLLBACK TO SAVEPOINT sp_role;")

        with pytest.raises(CheckViolation):
            cur.execute("SAVEPOINT sp_status;")
            cur.execute(
                """
                INSERT INTO import_batch (filename, file_sha256, row_count, status, created_by)
                VALUES ('synthetic.xlsx', 'abc123', 1, 'invalid_status', %s);
                """,
                (admin_id,),
            )
        cur.execute("ROLLBACK TO SAVEPOINT sp_status;")

        with pytest.raises(CheckViolation):
            cur.execute("SAVEPOINT sp_prop_source;")
            cur.execute(
                """
                INSERT INTO property (identity_key, source)
                VALUES ('0101', 'invalid_source');
                """
            )
        cur.execute("ROLLBACK TO SAVEPOINT sp_prop_source;")

        cur.execute(
            """
            INSERT INTO property (identity_key, source, plot_key)
            VALUES ('0101', 'manual', '0101')
            RETURNING id;
            """
        )
        prop_id = cur.fetchone()[0]

        with pytest.raises(CheckViolation):
            cur.execute("SAVEPOINT sp_hist_source;")
            cur.execute(
                """
                INSERT INTO property_history (property_id, source, field)
                VALUES (%s, 'manual', 'plot_key');
                """,
                (prop_id,),
            )
        cur.execute("ROLLBACK TO SAVEPOINT sp_hist_source;")


@pytest.mark.db
def test_partial_unique_index_on_property_plot_key(db_conn: psycopg.Connection) -> None:
    with db_conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO property (identity_key, source, plot_key)
            VALUES ('0103', 'import', '0103');
            """
        )

        # A second active row with the same plot_key must be rejected.
        with pytest.raises(UniqueViolation):
            cur.execute("SAVEPOINT sp_dup_active;")
            cur.execute(
                """
                INSERT INTO property (identity_key, source, plot_key)
                VALUES ('0103#2', 'import', '0103');
                """
            )
        cur.execute("ROLLBACK TO SAVEPOINT sp_dup_active;")

        # A soft-deleted row with the same plot_key is allowed.
        cur.execute(
            """
            INSERT INTO property (identity_key, source, plot_key, deleted_at)
            VALUES ('0103#deleted', 'import', '0103', NOW());
            """
        )

        # Multiple active rows with NULL plot_key are allowed.
        cur.execute(
            """
            INSERT INTO property (identity_key, source, plot_key)
            VALUES ('NOPLOT|alpha|1', 'import', NULL),
                   ('NOPLOT|beta|1', 'import', NULL);
            """
        )
