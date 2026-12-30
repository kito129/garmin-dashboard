"""Two users: what one saves, the other can neither read, change nor delete. Each ported group adds its endpoints."""

from typing import Any

import pytest
from conftest import SignedInClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.identity.models import PORTED_SETTING_KEYS, UserSetting


def _rows(db: Session) -> list[tuple[Any, ...]]:
    db.rollback()
    columns = (UserSetting.user_id, UserSetting.key, UserSetting.value, UserSetting.updated_at)
    return [tuple(row) for row in db.execute(select(*columns).order_by(UserSetting.user_id, UserSetting.key))]


VALUES: dict[str, tuple[Any, Any]] = {
    "dashboard.layout": ([{"i": "hrv", "x": 0}], [{"i": "sleep", "x": 1}]),
    "charts.prefs": (
        {"running": {"view": "stacked", "visible": ["hr"], "overlay": [], "height": "tall"}},
        {"cycling": {"view": "overlay", "visible": ["power"], "overlay": ["power"], "height": "compact"}},
    ),
}


def test_the_suite_covers_every_ported_key() -> None:
    assert set(VALUES) == set(PORTED_SETTING_KEYS)


@pytest.mark.parametrize("key", PORTED_SETTING_KEYS)
def test_user_b_never_reads_user_a_settings(signed_in_client: SignedInClient, db_session: Session, key: str) -> None:
    a, b = signed_in_client("a@x.test"), signed_in_client("b@x.test")
    a_value, b_value = VALUES[key]
    path = f"/api/settings/{key}"
    assert a.put(path, json={"value": a_value}).status_code == 200
    a_rows = _rows(db_session)

    assert b.get(path).json() == {"key": key, "value": None}
    assert b.put(path, json={"value": b_value}).status_code == 200
    assert b.get(path).json() == {"key": key, "value": b_value}
    assert a.get(path).json() == {"key": key, "value": a_value}
    assert b.delete(path).status_code == 204
    assert b.get(path).json() == {"key": key, "value": None}

    assert a.get(path).json() == {"key": key, "value": a_value}
    # The rows themselves, updated_at included.
    assert _rows(db_session) == a_rows


def test_user_b_deleting_a_key_they_never_saved_keeps_user_a_rows(
    signed_in_client: SignedInClient, db_session: Session
) -> None:
    a, b = signed_in_client("a@x.test"), signed_in_client("b@x.test")
    for key in PORTED_SETTING_KEYS:
        assert a.put(f"/api/settings/{key}", json={"value": VALUES[key][0]}).status_code == 200
    a_rows = _rows(db_session)

    for key in PORTED_SETTING_KEYS:
        assert b.delete(f"/api/settings/{key}").status_code == 204

    assert _rows(db_session) == a_rows
