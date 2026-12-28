"""Users, sessions, invite and reset links, per-user settings and provider connections."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_identity"
down_revision: str | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _timestamp(name: str) -> sa.Column[object]:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _user_id() -> sa.Column[int]:
    return sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("email", sa.Text(), nullable=False, unique=True),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("is_tester", sa.Boolean(), server_default=sa.false(), nullable=False),
        _timestamp("created_at"),
        sa.CheckConstraint("email = lower(email)", name="users_email_lowercase"),
        sa.CheckConstraint("role IN ('owner', 'member')", name="users_role"),
        sa.CheckConstraint("NOT (role = 'owner' AND is_tester)", name="users_not_owner_and_tester"),
    )
    op.create_index("users_one_owner", "users", ["role"], unique=True, postgresql_where=sa.text("role = 'owner'"))
    op.create_index("users_one_tester", "users", ["is_tester"], unique=True, postgresql_where=sa.text("is_tester"))

    op.create_table(
        "sessions",
        sa.Column("token_hash", sa.Text(), primary_key=True),
        _user_id(),
        _timestamp("created_at"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])

    op.create_table(
        "auth_links",
        sa.Column("token_hash", sa.Text(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        _user_id(),
        _timestamp("created_at"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("kind IN ('invite', 'reset')", name="auth_links_kind"),
    )

    op.create_table(
        "user_settings",
        _user_id(),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("value", postgresql.JSONB(), nullable=False),
        _timestamp("updated_at"),
        sa.PrimaryKeyConstraint("user_id", "key"),
    )

    op.create_table(
        "provider_connections",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        _user_id(),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("secret", sa.Text(), nullable=False),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.UniqueConstraint("user_id", "provider"),
    )


def downgrade() -> None:
    op.drop_table("provider_connections")
    op.drop_table("user_settings")
    op.drop_table("auth_links")
    op.drop_table("sessions")
    op.drop_table("users")
