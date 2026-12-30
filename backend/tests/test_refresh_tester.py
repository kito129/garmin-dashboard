from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import event, select
from sqlalchemy.orm import Session

from app.db import get_engine
from app.identity.models import AuthLink, ProviderConnection, User, UserSession, UserSetting
from app.identity.refresh_tester import TESTER_COPIED, TESTER_NOT_COPIED, main
from app.models import Base

LATER = datetime.now(UTC) + timedelta(days=1)


def _user(db: Session, email: str, role: str = "member", is_tester: bool = False) -> User:
    user = User(email=email, password_hash=f"hash-of-{email}", role=role, is_tester=is_tester)
    db.add(user)
    db.flush()
    return user


def _rows(db: Session, user: User) -> dict[str, list[Any]]:
    """What the database holds for this user, read again from it."""
    db.rollback()
    settings = db.execute(select(UserSetting.key, UserSetting.value).where(UserSetting.user_id == user.id))
    return {
        "settings": sorted(tuple(row) for row in settings),
        "sessions": list(db.scalars(select(UserSession.token_hash).where(UserSession.user_id == user.id))),
        "connections": list(
            db.scalars(select(ProviderConnection.provider).where(ProviderConnection.user_id == user.id))
        ),
    }


def test_refresh_copies_owner_rows_but_no_connection_or_session(db_session: Session) -> None:
    owner = _user(db_session, "owner@x.test", "owner")
    tester = _user(db_session, "tester@x.test", is_tester=True)
    db_session.add_all(
        [
            UserSetting(user_id=owner.id, key="charts.prefs", value={"a": 1}),
            UserSession(token_hash="owner-session", user_id=owner.id, expires_at=LATER),
            ProviderConnection(user_id=owner.id, provider="garmin", secret="made-up"),
        ]
    )
    db_session.commit()
    before = _rows(db_session, owner)

    assert main([]) == 0

    assert _rows(db_session, tester) == {"settings": [("charts.prefs", {"a": 1})], "sessions": [], "connections": []}
    assert _rows(db_session, owner) == before


def test_refresh_replaces_the_tester_settings_and_keeps_their_account(db_session: Session) -> None:
    owner = _user(db_session, "owner@x.test", "owner")
    tester = _user(db_session, "tester@x.test", is_tester=True)
    friend = _user(db_session, "friend@x.test")
    db_session.add_all(
        [
            UserSetting(user_id=owner.id, key="charts.prefs", value={"a": 1}),
            UserSetting(user_id=owner.id, key="dashboard.layout", value=None),
            AuthLink(token_hash="owner-link", kind="invite", user_id=owner.id, expires_at=LATER),
            UserSetting(user_id=tester.id, key="charts.prefs", value={"old": True}),
            UserSetting(user_id=tester.id, key="only.the.tester.has", value=1),
            UserSession(token_hash="tester-session", user_id=tester.id, expires_at=LATER),
            ProviderConnection(user_id=tester.id, provider="garmin", secret="made-up"),
            UserSetting(user_id=friend.id, key="charts.prefs", value={"friend": True}),
            ProviderConnection(user_id=friend.id, provider="garmin", secret="made-up"),
        ]
    )
    db_session.commit()
    account = (tester.email, tester.password_hash, tester.role, tester.is_tester)
    friend_before = _rows(db_session, friend)

    assert main([]) == 0
    assert main([]) == 0

    assert _rows(db_session, tester) == {
        "settings": [("charts.prefs", {"a": 1}), ("dashboard.layout", None)],
        # Their own session stays, so a signed-in smoke is not signed out.
        "sessions": ["tester-session"],
        "connections": [],
    }
    assert _rows(db_session, friend) == friend_before
    assert list(db_session.scalars(select(AuthLink.user_id))) == [owner.id]
    db_session.refresh(tester)
    assert (tester.email, tester.password_hash, tester.role, tester.is_tester) == account


@pytest.mark.parametrize(
    ("present", "message"),
    [
        ([], "There is no owner; nothing changed\n"),
        (["tester"], "There is no owner; nothing changed\n"),
        (["owner"], "There is no tester; nothing changed\n"),
    ],
)
def test_refresh_without_an_owner_or_a_tester_changes_nothing(
    db_session: Session, capsys: pytest.CaptureFixture[str], present: list[str], message: str
) -> None:
    users: list[User] = []
    for mark in present:
        user = _user(db_session, f"{mark}@x.test", "owner" if mark == "owner" else "member", mark == "tester")
        db_session.add(UserSetting(user_id=user.id, key="charts.prefs", value={"of": mark}))
        db_session.add(ProviderConnection(user_id=user.id, provider="garmin", secret="made-up"))
        users.append(user)
    db_session.commit()
    before = [_rows(db_session, user) for user in users]

    assert main([]) == 1

    assert capsys.readouterr().err == message
    assert [_rows(db_session, user) for user in users] == before


def test_a_refresh_that_fails_leaves_the_tester_as_it_was(
    db_session: Session, capsys: pytest.CaptureFixture[str]
) -> None:
    owner = _user(db_session, "owner@x.test", "owner")
    tester = _user(db_session, "tester@x.test", is_tester=True)
    db_session.add_all(
        [
            UserSetting(user_id=owner.id, key="charts.prefs", value={"a": 1}),
            UserSetting(user_id=tester.id, key="charts.prefs", value={"old": True}),
            ProviderConnection(user_id=tester.id, provider="garmin", secret="made-up"),
        ]
    )
    db_session.commit()
    before = _rows(db_session, tester)

    def fail_on_connections(_conn: object, _cursor: object, statement: str, *_: object) -> None:
        if statement.startswith("DELETE FROM provider_connections"):
            raise RuntimeError("a value that must not be printed")

    event.listen(get_engine(), "before_cursor_execute", fail_on_connections)

    assert main([]) == 1

    assert capsys.readouterr().err == "refresh_tester failed: RuntimeError\n"
    assert _rows(db_session, tester) == before


def test_every_table_with_a_user_id_is_copied_to_the_tester_or_left_out() -> None:
    """A table added later has to be put in one of the two lists."""
    owned = {name for name, table in Base.metadata.tables.items() if "user_id" in table.columns}

    assert set(TESTER_COPIED) | set(TESTER_NOT_COPIED) == owned
    assert not set(TESTER_COPIED) & set(TESTER_NOT_COPIED)
