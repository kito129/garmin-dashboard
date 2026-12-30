import hashlib
import json
import logging
import threading
import time
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from traceback import format_exception
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from httpx2 import Response
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import QueuePool
from starlette.formparsers import MultiPartParser

from app.db import get_engine
from app.identity import link_routes, passwords, routes
from app.identity.models import AuthLink, User, UserSession
from app.identity.passwords import MAX_VERIFICATIONS, verification_slot, verify_password
from app.identity.throttle import MAX_FAILURES, login_throttle
from app.identity.users import create_user
from app.logging import JsonFormatter
from app.main import app
from tests.conftest import ORIGIN, PASSWORD, SignedInClient

OWNER = "owner@example.com"
FRIEND = "friend@example.com"
NEW_PASSWORD = "another-long-password"
INVALID_LINK = {"error": "This link is not valid or has expired", "code": "invalid_link"}


@pytest.fixture
def owner(signed_in_client: SignedInClient) -> TestClient:
    return signed_in_client(OWNER, role="owner")


@pytest.fixture
def friend(db_session: Session) -> User:
    user = create_user(db_session, FRIEND, PASSWORD, "member")
    db_session.commit()
    return user


@pytest.fixture
def browser(migrated_database_url: str) -> TestClient:
    """A signed-out client that sends the right Origin."""
    return TestClient(app, headers=ORIGIN)


def _token(response: Response) -> str:
    assert response.status_code == 201, response.text
    return response.json()["url"].split("#token=")[1]


def _invite(owner: TestClient) -> str:
    return _token(owner.post("/api/invites"))


def _reset_link(owner: TestClient, email: str = FRIEND) -> str:
    return _token(owner.post("/api/reset-links", json={"email": email}))


def _signup(client: TestClient, token: str, email: str = FRIEND, password: str = PASSWORD) -> Response:
    return client.post("/api/signup", json={"token": token, "email": email, "password": password})


def _reset(client: TestClient, token: str, password: str = NEW_PASSWORD) -> Response:
    return client.post("/api/password-reset", json={"token": token, "password": password})


def _login(email: str, password: str) -> bool:
    client = TestClient(app, headers=ORIGIN)
    response = client.post("/api/login", data={"email": email, "password": password}, follow_redirects=False)
    return "rrc_sid" in response.cookies


def _count(db: Session, model: type[User] | type[UserSession] | type[AuthLink]) -> int:
    db.rollback()
    return db.scalar(select(func.count()).select_from(model)) or 0


def test_an_invite_works_once(owner: TestClient, browser: TestClient) -> None:
    token = _invite(owner)

    assert _signup(browser, token).status_code == 201

    again = _signup(browser, token, email="other@example.com")
    assert again.status_code == 400
    assert again.json() == INVALID_LINK


def _lock_waiters() -> int:
    with get_engine().connect() as connection:
        waiting = text(
            "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
        )
        return connection.scalar(waiting) or 0


def _post_while_locked(db: Session, lock: str, path: str, bodies: list[dict[str, str]]) -> list[int]:
    """Posts the bodies from one thread each while the test's connection holds a row lock, and releases it once
    every request waits in the database. That way they overlap for certain."""
    db.execute(text(lock))
    statuses: list[int] = []

    def post(body: dict[str, str]) -> None:
        client = TestClient(app, headers=ORIGIN, raise_server_exceptions=False)
        statuses.append(client.post(path, json=body).status_code)

    threads = [threading.Thread(target=post, args=(body,)) for body in bodies]
    for thread in threads:
        thread.start()
    deadline = time.monotonic() + 10
    while _lock_waiters() < len(bodies) and time.monotonic() < deadline:
        time.sleep(0.01)
    waiting = _lock_waiters()
    db.commit()
    for thread in threads:
        thread.join(timeout=30)
    assert waiting == len(bodies)
    return sorted(statuses)


def test_an_invite_works_once_when_used_twice_at_once(owner: TestClient, db_session: Session) -> None:
    token = _invite(owner)
    bodies = [{"token": token, "email": f"{n}@example.com", "password": PASSWORD} for n in (1, 2)]

    statuses = _post_while_locked(db_session, "SELECT * FROM auth_links FOR UPDATE", "/api/signup", bodies)

    assert statuses == [201, 400]
    assert _count(db_session, User) == 2


def test_two_invites_for_one_email_used_at_once(owner: TestClient, db_session: Session) -> None:
    """Both pass the question whether the email is taken, and the loser learns it from the insert."""
    bodies = [{"token": _invite(owner), "email": FRIEND, "password": PASSWORD} for _ in range(2)]

    statuses = _post_while_locked(db_session, "LOCK TABLE users IN SHARE MODE", "/api/signup", bodies)

    assert statuses == [201, 409]
    assert _count(db_session, User) == 2
    assert sorted(used is None for used in db_session.scalars(select(AuthLink.used_at))) == [False, True]


@pytest.mark.parametrize("compose", ["compose.yaml", "deploy/compose.vps.yaml"])
def test_the_database_logs_no_row_values(compose: str) -> None:
    """The loser of the race above makes Postgres log an error, whose DETAIL line would quote the email."""
    config = (Path(__file__).resolve().parents[2] / compose).read_text()

    assert '"-c", "log_error_verbosity=terse"' in config


def test_a_reset_link_works_once_when_used_twice_at_once(owner: TestClient, friend: User, db_session: Session) -> None:
    body = {"token": _reset_link(owner), "password": NEW_PASSWORD}

    statuses = _post_while_locked(db_session, "SELECT * FROM auth_links FOR UPDATE", "/api/password-reset", [body] * 2)

    assert statuses == [204, 400]


def test_two_reset_links_of_one_user_used_at_once(owner: TestClient, friend: User, db_session: Session) -> None:
    """Each one spends the other, so without an order between them they would deadlock."""
    bodies = [{"token": _reset_link(owner), "password": NEW_PASSWORD} for _ in range(2)]
    lock = f"SELECT * FROM users WHERE email = '{FRIEND}' FOR UPDATE"

    statuses = _post_while_locked(db_session, lock, "/api/password-reset", bodies)

    assert statuses == [204, 400]


@pytest.mark.parametrize(
    ("path", "body", "page", "kind", "ttl"),
    [
        ("/api/invites", None, "signup", "invite", timedelta(days=7)),
        ("/api/reset-links", {"email": " Friend@Example.com "}, "reset", "reset", timedelta(hours=24)),
    ],
)
def test_the_owner_gets_a_link(
    owner: TestClient,
    friend: User,
    db_session: Session,
    path: str,
    body: dict[str, str] | None,
    page: str,
    kind: str,
    ttl: timedelta,
) -> None:
    response = owner.post(path, json=body)

    assert response.status_code == 201
    url, expires_at = response.json()["url"], response.json()["expiresAt"]
    assert set(response.json()) == {"url", "expiresAt"}
    prefix = f"http://testserver/{page}#token="
    assert url.startswith(prefix)
    token = url.removeprefix(prefix)
    assert abs(expires_at / 1000 - (datetime.now(UTC) + ttl).timestamp()) < 60
    row = db_session.execute(text("SELECT * FROM auth_links")).mappings().one()
    assert row["token_hash"] == hashlib.sha256(token.encode()).hexdigest()
    assert token not in [str(value) for value in row.values()]
    owner_id = db_session.scalar(select(User.id).where(User.role == "owner"))
    assert row["user_id"] == (owner_id if kind == "invite" else friend.id)
    assert (row["kind"], row["used_at"]) == (kind, None)
    assert int(row["expires_at"].timestamp() * 1000) == expires_at


def test_a_link_is_on_the_public_origin(owner: TestClient) -> None:
    headers = {"Origin": "https://public.test", "X-Forwarded-Host": "public.test"}

    response = owner.post("/api/invites", headers=headers)

    assert response.json()["url"].startswith("https://public.test/signup#token=")


def test_a_reset_link_for_an_unknown_email(owner: TestClient, db_session: Session) -> None:
    response = owner.post("/api/reset-links", json={"email": "nobody@example.com"})

    assert response.status_code == 404
    assert response.json() == {"error": "No user with that email"}
    assert _count(db_session, AuthLink) == 0


@pytest.mark.parametrize(("path", "body"), [("/api/invites", None), ("/api/reset-links", {"email": OWNER})])
def test_only_the_owner_makes_links(
    owner: TestClient,
    signed_in_client: SignedInClient,
    browser: TestClient,
    db_session: Session,
    path: str,
    body: dict[str, str] | None,
) -> None:
    member = signed_in_client("a@x.test").post(path, json=body)
    nobody = browser.post(path, json=body)

    assert (member.status_code, member.json()) == (404, {"error": "Not found"})
    assert (nobody.status_code, nobody.json()) == (401, {"error": "Sign in required"})
    assert _count(db_session, AuthLink) == 0


def test_signup_makes_a_member_and_signs_in(owner: TestClient, browser: TestClient, db_session: Session) -> None:
    response = _signup(browser, _invite(owner), email=" Friend@Example.com ")

    assert response.status_code == 201
    assert "rrc_sid" in browser.cookies
    assert response.json() == browser.get("/api/me").json()
    assert (response.json()["email"], response.json()["role"]) == (FRIEND, "member")
    assert db_session.scalar(select(User.is_tester).where(User.email == FRIEND)) is False
    assert _login(FRIEND, PASSWORD)


def test_a_taken_email_leaves_the_invite_unused(
    owner: TestClient, friend: User, browser: TestClient, db_session: Session
) -> None:
    token = _invite(owner)

    taken = _signup(browser, token, email="FRIEND@example.com")

    assert taken.status_code == 409
    assert taken.json() == {"error": "An account with this email already exists", "code": "email_taken"}
    assert "set-cookie" not in taken.headers
    assert db_session.scalar(select(AuthLink.used_at)) is None
    assert _signup(browser, token, email="other@example.com").status_code == 201


def test_a_password_reset_ends_sessions_and_other_reset_links(
    owner: TestClient, friend: User, signed_in_client: SignedInClient, browser: TestClient, db_session: Session
) -> None:
    other = signed_in_client("a@x.test")
    assert _login(FRIEND, PASSWORD) and _login(FRIEND, PASSWORD)
    invite = _invite(owner)
    other_reset = _reset_link(owner, "a@x.test")
    spare, used = _reset_link(owner), _reset_link(owner)
    for _ in range(MAX_FAILURES):
        login_throttle.attempt(FRIEND)

    response = _reset(browser, used)

    assert response.status_code == 204
    assert response.content == b""
    assert "set-cookie" not in response.headers
    db_session.rollback()
    assert db_session.scalar(select(func.count()).where(UserSession.user_id == friend.id)) == 0
    assert other.get("/api/me").status_code == 200
    assert owner.get("/api/me").status_code == 200
    assert not _login(FRIEND, PASSWORD)
    # Not 429: the failed logins are forgotten.
    assert _login(FRIEND, NEW_PASSWORD)
    assert _reset(browser, spare).json() == INVALID_LINK
    assert _reset(browser, other_reset).status_code == 204
    assert _signup(browser, invite, email="new@x.test").status_code == 201


@pytest.mark.parametrize(("proto", "secure"), [(None, False), ("https", True)])
def test_the_cookie_of_a_signup(owner: TestClient, browser: TestClient, proto: str | None, secure: bool) -> None:
    body = {"token": _invite(owner), "email": FRIEND, "password": PASSWORD}

    response = browser.post("/api/signup", json=body, headers={"X-Forwarded-Proto": proto} if proto else None)

    name, *attributes = response.headers["set-cookie"].lower().split("; ")
    assert name.startswith("rrc_sid=")
    assert set(attributes) == {"httponly", "samesite=lax", "path=/", "max-age=2592000"} | (
        {"secure"} if secure else set()
    )


@pytest.mark.parametrize("path", ["/api/signup", "/api/password-reset"])
def test_no_connection_is_held_while_the_password_is_hashed(
    owner: TestClient,
    friend: User,
    browser: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    path: str,
) -> None:
    token = _invite(owner) if path == "/api/signup" else _reset_link(owner)
    body = {"token": token, "password": NEW_PASSWORD} | ({"email": "new@x.test"} if path == "/api/signup" else {})
    db_session.rollback()
    held: list[int] = []
    hash_secret = passwords._hasher.hash  # pyright: ignore[reportPrivateUsage]

    def counting(secret: str) -> str:
        held.append(cast(QueuePool, get_engine().pool).checkedout())
        return hash_secret(secret)

    monkeypatch.setattr(passwords._hasher, "hash", counting)  # pyright: ignore[reportPrivateUsage]

    assert browser.post(path, json=body).status_code in (201, 204)
    assert held == [0]


def _pause_after(monkeypatch: pytest.MonkeyPatch, module: object, name: str) -> tuple[threading.Event, threading.Event]:
    """Makes the function wait once it has run: the first event says that it has, the second lets it return."""
    reached, resume = threading.Event(), threading.Event()
    run = getattr(module, name)

    def paused(*args: Any) -> Any:
        result = run(*args)
        reached.set()
        assert resume.wait(timeout=10)
        return result

    monkeypatch.setattr(module, name, paused)
    return reached, resume


def _in_thread(send: Callable[[], Response]) -> tuple[threading.Thread, list[Response]]:
    responses: list[Response] = []
    thread = threading.Thread(target=lambda: responses.append(send()))
    thread.start()
    return thread, responses


def _wait_for_a_lock_or_the_end(thread: threading.Thread) -> None:
    deadline = time.monotonic() + 10
    while thread.is_alive() and not _lock_waiters() and time.monotonic() < deadline:
        time.sleep(0.01)


def _login_request() -> Response:
    client = TestClient(app, headers=ORIGIN)
    return client.post("/api/login", data={"email": FRIEND, "password": PASSWORD}, follow_redirects=False)


@pytest.mark.parametrize("committed", [True, False])
def test_a_login_that_a_reset_overtakes_gets_no_session(
    owner: TestClient,
    friend: User,
    browser: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    committed: bool,
) -> None:
    """The old password is verified, then a reset runs. It has committed, or still holds the user's row, when
    the login goes on."""
    token = _reset_link(owner)
    verified, login_on = _pause_after(monkeypatch, routes, "verify_password")
    login, logins = _in_thread(_login_request)
    assert verified.wait(timeout=10)

    if committed:
        assert _reset(browser, token).status_code == 204
        login_on.set()
    else:
        written, reset_on = _pause_after(monkeypatch, link_routes, "spend_reset_links")
        reset, resets = _in_thread(lambda: _reset(browser, token))
        assert written.wait(timeout=10)
        login_on.set()
        _wait_for_a_lock_or_the_end(login)
        reset_on.set()
        reset.join(timeout=30)
        assert resets[0].status_code == 204
    login.join(timeout=30)

    assert logins[0].headers["location"] == "/login?error=1&next=%2F"
    assert "set-cookie" not in logins[0].headers
    db_session.rollback()
    assert db_session.scalar(select(func.count()).where(UserSession.user_id == friend.id)) == 0


def test_a_reset_waits_for_a_login_that_is_adding_its_session(
    owner: TestClient, friend: User, browser: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The login has checked the password again, so the reset must delete the session it is about to commit."""
    token = _reset_link(owner)
    adding, login_on = _pause_after(monkeypatch, routes, "create_session")
    login, logins = _in_thread(_login_request)
    assert adding.wait(timeout=10)

    reset, resets = _in_thread(lambda: _reset(browser, token))
    _wait_for_a_lock_or_the_end(reset)
    login_on.set()
    login.join(timeout=30)
    reset.join(timeout=30)

    assert resets[0].status_code == 204
    assert "rrc_sid" in logins[0].cookies
    db_session.rollback()
    assert db_session.scalar(select(func.count()).where(UserSession.user_id == friend.id)) == 0


def _expire(db: Session) -> None:
    db.execute(update(AuthLink).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    db.commit()


@pytest.mark.parametrize("case", ["unknown", "used", "expired", "other kind"])
@pytest.mark.parametrize("kind", ["invite", "reset"])
def test_a_link_that_is_not_valid(
    owner: TestClient,
    friend: User,
    browser: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
    case: str,
) -> None:
    def make(which: str) -> str:
        return _invite(owner) if which == "invite" else _reset_link(owner)

    def send(token: str) -> Response:
        return _signup(browser, token, email="new@x.test") if kind == "invite" else _reset(browser, token)

    if case == "unknown":
        token = "unknown-token"
    elif case == "other kind":
        token = make("reset" if kind == "invite" else "invite")
    else:
        token = make(kind)
        if case == "used":
            assert send(token).status_code in (201, 204)
        else:
            _expire(db_session)
    users = _count(db_session, User)
    hashed: list[str] = []
    monkeypatch.setattr(passwords._hasher, "hash", hashed.append)  # pyright: ignore[reportPrivateUsage]

    response = send(token)

    assert response.status_code == 400
    assert response.json() == INVALID_LINK
    assert _count(db_session, User) == users
    # A link that cannot work costs no argon2.
    assert hashed == []


@pytest.mark.parametrize("password", ["short", "x" * 129])
def test_a_password_of_the_wrong_length_leaves_the_link_unused(
    owner: TestClient, friend: User, browser: TestClient, db_session: Session, password: str
) -> None:
    for response in (
        _signup(browser, _invite(owner), email="new@x.test", password=password),
        _reset(browser, _reset_link(owner), password=password),
    ):
        assert response.status_code == 400
        assert response.json() == {"error": "The password must have 12 to 128 characters"}
    db_session.rollback()
    assert list(db_session.scalars(select(AuthLink.used_at))) == [None, None]
    assert _login(FRIEND, PASSWORD)


@pytest.mark.parametrize(
    "email",
    [
        "",
        "friend",
        "a b@x.test",
        "a@b@x.test",
        "a\x00@x.test",
        "a\ud800@x.test",
        "a" * 250 + "@x.test",
        # Postgres lowercases this letter and Python does not, so the row would fail the lowercase check.
        "q\u1c89@x.test",
        "josé@x.test",
    ],
)
def test_signup_refuses_a_malformed_email(
    owner: TestClient, browser: TestClient, db_session: Session, email: str
) -> None:
    body = {"token": _invite(owner), "email": email, "password": PASSWORD}

    # httpx cannot encode a lone surrogate itself, so the body is built here, escaped.
    response = browser.post("/api/signup", content=json.dumps(body), headers={"Content-Type": "application/json"})

    assert response.status_code == 400
    # The pattern itself says nothing to the person reading it.
    assert "^" not in response.json()["error"]
    assert _count(db_session, User) == 1


def test_a_reset_link_takes_only_an_ascii_email(owner: TestClient) -> None:
    response = owner.post("/api/reset-links", json={"email": "q\u1c89@x.test"})

    assert response.status_code == 400
    assert response.json() == {"error": "email: Invalid format"}


@pytest.mark.parametrize("field", ["token", "password"])
def test_a_lone_surrogate_is_refused(owner: TestClient, friend: User, browser: TestClient, field: str) -> None:
    body = {"token": _reset_link(owner), "password": NEW_PASSWORD} | {field: "a\ud800" * 12}

    response = browser.post(
        "/api/password-reset", content=json.dumps(body), headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 400


def test_signup_and_reset_share_the_argon2_cap(
    owner: TestClient, friend: User, browser: TestClient, db_session: Session
) -> None:
    invite, reset = _invite(owner), _reset_link(owner)
    slots = [verification_slot() for _ in range(MAX_VERIFICATIONS)]
    for slot in slots:
        slot.__enter__()
    try:
        for response in (_signup(browser, invite, email="new@x.test"), _reset(browser, reset)):
            assert response.status_code == 429
            assert response.headers["retry-after"] == "1"
            assert response.json() == {"error": "Too many attempts at once. Try again in a moment."}
    finally:
        for slot in slots:
            slot.__exit__(None, None, None)
    db_session.rollback()
    assert list(db_session.scalars(select(AuthLink.used_at))) == [None, None]


@pytest.mark.parametrize("path", ["/api/signup", "/api/password-reset"])
@pytest.mark.parametrize("content_type", ["multipart/form-data; boundary=x", "text/plain"])
def test_the_anonymous_routes_never_parse_multipart(
    browser: TestClient, monkeypatch: pytest.MonkeyPatch, path: str, content_type: str
) -> None:
    """A multipart parser writes large files to disk."""
    parsed: list[bool] = []

    async def spying(self: MultiPartParser) -> object:
        parsed.append(True)
        raise AssertionError("parsed")

    monkeypatch.setattr(MultiPartParser, "parse", spying)
    body = b'--x\r\nContent-Disposition: form-data; name="f"; filename="f"\r\n\r\ndata\r\n--x--\r\n'

    response = browser.post(path, content=body, headers={"Content-Type": content_type})

    assert response.status_code == 400
    assert parsed == []


@pytest.mark.parametrize("path", ["/api/signup", "/api/password-reset"])
def test_the_anonymous_routes_need_the_origin(migrated_database_url: str, path: str) -> None:
    assert TestClient(app).post(path, json={}).status_code == 403


@pytest.fixture
def logged(caplog: pytest.LogCaptureFixture) -> Iterator[pytest.LogCaptureFixture]:
    with caplog.at_level(logging.DEBUG):
        yield caplog


def test_links_log_no_token_email_or_password(
    owner: TestClient,
    friend: User,
    browser: TestClient,
    logged: pytest.LogCaptureFixture,
    capsys: pytest.CaptureFixture[str],
) -> None:
    invite, reset = _invite(owner), _reset_link(owner)
    _signup(browser, invite)
    _signup(browser, invite, email="new@x.test", password="too-short")
    _signup(browser, invite, email="new@x.test")
    _signup(browser, invite, email="new@x.test")
    _reset(browser, reset)
    _reset(browser, reset)
    owner.post("/api/reset-links", json={"email": "nobody@example.com"})

    printed = "\n".join(JsonFormatter().format(record) for record in logged.records) + "".join(capsys.readouterr())
    assert "/api/password-reset" in printed
    secrets = (invite, reset, FRIEND, "new@x.test", "nobody@example.com", PASSWORD, NEW_PASSWORD, "too-short")
    for secret in secrets:
        assert secret not in printed


@pytest.mark.parametrize("path", ["/api/signup", "/api/password-reset"])
def test_a_database_error_holds_no_token_email_or_password(
    owner: TestClient, friend: User, browser: TestClient, db_session: Session, path: str
) -> None:
    """Postgres quotes the refused row, email and hash included, in the error that the ORM's write raises."""
    token = _invite(owner) if path == "/api/signup" else _reset_link(owner)
    db_session.execute(text("ALTER TABLE users ADD CONSTRAINT refuse_all CHECK (false) NOT VALID"))
    db_session.commit()
    body = {"token": token, "password": NEW_PASSWORD} | ({"email": "new@x.test"} if path == "/api/signup" else {})

    with pytest.raises(Exception, match="refuse_all") as failure:
        browser.post(path, json=body)

    error = failure.value
    record = logging.LogRecord(
        "uvicorn.error", logging.ERROR, __file__, 1, "failed", None, (type(error), error, error.__traceback__)
    )
    printed = JsonFormatter().format(record) + "".join(format_exception(error))
    for secret in (token, FRIEND, "new@x.test", NEW_PASSWORD, "$argon2"):
        assert secret not in printed
    db_session.rollback()
    assert db_session.scalar(select(AuthLink.used_at)) is None
    assert verify_password(PASSWORD, db_session.scalar(select(User.password_hash).where(User.id == friend.id)))
