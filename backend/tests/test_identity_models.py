"""The rules the database itself enforces, which the comparison of models and migration does not look at."""

from datetime import UTC, datetime
from traceback import format_exception

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.identity.models import AuthLink, ProviderConnection, User, UserSession, UserSetting


def _user(email: str, role: str = "member", is_tester: bool = False) -> User:
    return User(email=email, password_hash="hash", role=role, is_tester=is_tester)


@pytest.mark.parametrize(
    ("rows", "constraint"),
    [
        ([("a@x.test", "owner", False), ("b@x.test", "owner", False)], "users_one_owner"),
        ([("a@x.test", "member", True), ("b@x.test", "member", True)], "users_one_tester"),
        ([("a@x.test", "owner", True)], "users_not_owner_and_tester"),
        ([("A@x.test", "member", False)], "users_email_lowercase"),
        ([("a@x.test", "admin", False)], "users_role"),
        ([("a@x.test", "member", False), ("a@x.test", "member", False)], "users_email_key"),
    ],
)
def test_users_refuses(db_session: Session, rows: list[tuple[str, str, bool]], constraint: str) -> None:
    db_session.add_all([_user(*row) for row in rows])

    with pytest.raises(IntegrityError, match=constraint):
        db_session.commit()


def test_users_takes_one_owner_one_tester_and_many_members(db_session: Session) -> None:
    users = [_user("owner@x.test", "owner"), _user("tester@x.test", is_tester=True)]
    users += [_user("a@x.test"), _user("b@x.test")]
    db_session.add_all(users)

    db_session.commit()


def test_an_error_names_the_constraint_but_not_the_row(db_session: Session) -> None:
    """Postgres adds the row to some errors, and the error text ends up in logs, spans and GlitchTip."""
    db_session.add(_user("Friend@x.test"))
    with pytest.raises(IntegrityError, match="users_email_lowercase") as check:
        db_session.commit()
    db_session.rollback()

    db_session.add_all([_user("friend@x.test"), _user("friend@x.test")])
    with pytest.raises(IntegrityError, match="users_email_key") as duplicate:
        db_session.commit()

    for error in (check.value, duplicate.value):
        printed = "".join(format_exception(error))
        assert "riend@x.test" not in printed
        assert "DETAIL" not in printed


def test_updated_at_moves_when_a_row_changes(db_session: Session) -> None:
    user = _user("a@x.test")
    db_session.add(user)
    db_session.flush()
    setting = UserSetting(user_id=user.id, key="charts.prefs", value={"a": 1})
    connection = ProviderConnection(user_id=user.id, provider="garmin", secret="one")
    db_session.add_all([setting, connection])
    db_session.commit()
    before = (setting.updated_at, connection.updated_at)

    setting.value = {"a": 2}
    connection.secret = "two"
    db_session.commit()

    assert setting.updated_at > before[0]
    assert connection.updated_at > before[1]


def test_auth_links_refuses_an_unknown_kind(db_session: Session) -> None:
    user = _user("a@x.test")
    db_session.add(user)
    db_session.flush()
    db_session.add(AuthLink(token_hash="t", kind="magic", user_id=user.id, expires_at=datetime.now(UTC)))

    with pytest.raises(IntegrityError, match="auth_links_kind"):
        db_session.commit()


def test_provider_connections_takes_one_row_per_user_and_provider(db_session: Session) -> None:
    user = _user("a@x.test")
    db_session.add(user)
    db_session.flush()
    db_session.add_all([ProviderConnection(user_id=user.id, provider="garmin", secret=s) for s in ("one", "two")])

    with pytest.raises(IntegrityError, match="provider_connections_user_id_provider_key"):
        db_session.commit()


def test_defaults_are_filled_and_deleting_a_user_removes_their_rows(db_session: Session) -> None:
    user = User(email="a@x.test", password_hash="hash", role="member")
    db_session.add(user)
    db_session.flush()
    now = datetime.now(UTC)
    link = AuthLink(token_hash="l", kind="reset", user_id=user.id, expires_at=now)
    setting = UserSetting(user_id=user.id, key="charts.prefs", value={"a": 1})
    connection = ProviderConnection(user_id=user.id, provider="garmin", secret="s")
    session = UserSession(token_hash="s", user_id=user.id, expires_at=now)
    db_session.add_all([link, setting, connection, session])
    db_session.commit()

    assert user.is_tester is False
    assert user.created_at.tzinfo is not None
    assert link.used_at is None
    assert setting.updated_at.tzinfo is not None
    assert connection.created_at.tzinfo is not None

    db_session.execute(delete(User).where(User.id == user.id))
    db_session.commit()

    for model in (UserSession, AuthLink, UserSetting, ProviderConnection):
        assert db_session.scalar(select(func.count()).select_from(model)) == 0, model.__tablename__
