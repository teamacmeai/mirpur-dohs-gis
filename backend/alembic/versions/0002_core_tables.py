"""Create core tables, constraints, and indexes.

Revision ID: 0002_core_tables
Revises: 0001_extensions
Create Date: 2026-12-24 00:01:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_core_tables"
down_revision: str | None = "0001_extensions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE admin_user (
            id BIGSERIAL PRIMARY KEY,
            username TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin')),
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            last_login_at TIMESTAMPTZ NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE UNIQUE INDEX uq_admin_user_username_lower
            ON admin_user (LOWER(username));

        CREATE TABLE import_batch (
            id BIGSERIAL PRIMARY KEY,
            filename TEXT NOT NULL,
            file_sha256 TEXT NOT NULL,
            row_count INTEGER NOT NULL CHECK (row_count >= 0),
            status TEXT NOT NULL CHECK (
                status IN ('previewed', 'applied', 'discarded', 'failed', 'undone')
            ),
            created_by BIGINT NOT NULL REFERENCES admin_user(id),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            applied_at TIMESTAMPTZ NULL,
            diff_hash TEXT NULL,
            summary JSONB NOT NULL DEFAULT '{}'::jsonb
        );

        CREATE TABLE import_row (
            id BIGSERIAL PRIMARY KEY,
            batch_id BIGINT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
            row_number INTEGER NOT NULL CHECK (row_number > 0),
            raw_plot TEXT NULL,
            raw_road TEXT NULL,
            raw_avenue TEXT NULL,
            raw_owners_flat TEXT NULL,
            raw_name TEXT NULL,
            raw_phone TEXT NULL,
            raw_email TEXT NULL,
            raw_floors TEXT NULL,
            raw_apartments TEXT NULL,
            raw_joint_flag TEXT NULL,
            raw_joining_plots TEXT NULL,
            identity_key TEXT NOT NULL,
            plot_key TEXT NULL,
            row_hash TEXT NOT NULL,
            UNIQUE (batch_id, row_number)
        );

        CREATE TABLE import_warning (
            id BIGSERIAL PRIMARY KEY,
            batch_id BIGINT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
            row_number INTEGER NULL,
            code TEXT NOT NULL,
            field TEXT NULL,
            message TEXT NOT NULL
        );

        CREATE TABLE property (
            id BIGSERIAL PRIMARY KEY,
            identity_key TEXT NOT NULL UNIQUE,
            source TEXT NOT NULL CHECK (source IN ('import', 'manual')),
            plot_key_derived TEXT NULL,
            plot_key TEXT NULL,
            raw_plot TEXT NULL,
            raw_road TEXT NULL,
            raw_avenue TEXT NULL,
            raw_owners_flat TEXT NULL,
            raw_name TEXT NULL,
            raw_phone TEXT NULL,
            raw_email TEXT NULL,
            raw_floors TEXT NULL,
            raw_apartments TEXT NULL,
            raw_joint_flag TEXT NULL,
            raw_joining_plots TEXT NULL,
            is_joint BOOLEAN NOT NULL DEFAULT FALSE,
            joint_members TEXT[] NOT NULL DEFAULT '{}'::text[],
            status_flags TEXT[] NOT NULL DEFAULT '{}'::text[],
            overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
            search_text TEXT NOT NULL DEFAULT '',
            last_batch_id BIGINT NULL REFERENCES import_batch(id) ON DELETE SET NULL,
            deleted_at TIMESTAMPTZ NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE UNIQUE INDEX uq_property_active_plot_key
            ON property (plot_key)
            WHERE deleted_at IS NULL AND plot_key IS NOT NULL;

        CREATE INDEX ix_property_search_text_trgm
            ON property USING GIN (search_text gin_trgm_ops);

        CREATE TABLE property_history (
            id BIGSERIAL PRIMARY KEY,
            property_id BIGINT NOT NULL REFERENCES property(id) ON DELETE CASCADE,
            changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            changed_by BIGINT NULL REFERENCES admin_user(id) ON DELETE SET NULL,
            source TEXT NOT NULL CHECK (source IN ('import', 'admin')),
            batch_id BIGINT NULL REFERENCES import_batch(id) ON DELETE SET NULL,
            field TEXT NOT NULL,
            old_value TEXT NULL,
            new_value TEXT NULL,
            reason TEXT NULL
        );

        CREATE INDEX ix_property_history_property_changed_at
            ON property_history (property_id, changed_at DESC);

        CREATE TABLE plot_geometry (
            property_id BIGINT PRIMARY KEY REFERENCES property(id) ON DELETE CASCADE,
            geom geometry(MultiPolygon, 4326) NOT NULL,
            source TEXT NOT NULL DEFAULT '',
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX ix_plot_geometry_geom
            ON plot_geometry USING GIST (geom);
        """
    )


def downgrade() -> None:
    raise NotImplementedError("Forward-only migrations: downgrade is not supported.")
