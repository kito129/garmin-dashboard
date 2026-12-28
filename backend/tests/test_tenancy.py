from app.models import Base

# Tables that hold no user's own data. A table goes here only when its rows are shared by everyone.
ALLOWLIST = {"users"}

EXPECTED = {"users", "sessions", "auth_links", "user_settings", "provider_connections"}


def test_every_table_has_a_user_id_or_is_allowlisted() -> None:
    tables = Base.metadata.tables

    assert EXPECTED <= set(tables)
    unguarded: list[str] = []
    for name, table in tables.items():
        if name in ALLOWLIST:
            continue
        column = table.columns.get("user_id")
        if (
            column is None
            or column.nullable
            or not any(key.target_fullname == "users.id" for key in column.foreign_keys)
        ):
            unguarded.append(name)

    assert unguarded == []
