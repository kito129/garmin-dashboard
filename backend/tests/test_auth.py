import hashlib
import logging
import threading
from collections.abc import Callable, Coroutine, Iterator
from datetime import UTC, datetime, timedelta
from traceback import format_exception
from typing import Annotated, Any

import anyio
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from httpx2 import ASGITransport, AsyncClient, Response
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session
from starlette.formparsers import MultiPartParser

from app.errors import install_error_handlers
from app.identity import passwords
from app.identity.deps import require_owner
from app.identity.models import User, UserSession
from app.identity.passwords import MAX_VERIFICATIONS
from app.identity.throttle import MAX_FAILURES, WINDOW_S, LoginThrottle, login_throttle
from app.identity.users import create_user
from app.logging import JsonFormatter
from app.main import app
from tests.conftest import ORIGIN, PASSWORD, SignedInClient

EMAIL = "owner@example.com"


@pytest.fixture
def owner(db_session: Session) -> User:
    user = create_user(db_session, EMAIL, PASSWORD, "owner")
    db_session.commit()
    return user


@pytest.fixture
def browser(migrated_database_url: str) -> TestClient:
    """A signed-out client that sends the right Origin."""
    return TestClient(app, headers=ORIGIN, follow_redirects=False)


def _login(
    client: TestClient,
    email: str = EMAIL,
    password: str = PASSWORD,
    next: str | None = None,
    headers: dict[str, str] | None = None,
) -> Response:
    data = {"email": email, "password": password} | ({} if next is None else {"next": next})
    return client.post("/api/login", data=data, headers=headers, follow_redirects=False)


def _session_count(db: Session) -> int:
    db.rollback()
    return db.scalar(select(func.count()).select_from(UserSession)) or 0


def test_login_sets_a_session_cookie_and_me_returns_the_role(owner: User, browser: TestClient) -> None:
    response = _login(browser)

    assert response.status_code == 303
    assert "rrc_sid" in response.cookies
    assert browser.get("/api/me").json()["role"] == "owner"


@pytest.mark.parametrize(("proto", "secure"), [(None, False), ("http", False), ("https", True)])
def test_the_session_cookie(owner: User, browser: TestClient, proto: str | None, secure: bool) -> None:
    response = _login(browser, headers={"X-Forwarded-Proto": proto} if proto else None)

    name, *attributes = response.headers["set-cookie"].lower().split("; ")
    assert name.startswith("rrc_sid=")
    assert set(attributes) == {"httponly", "samesite=lax", "path=/", "max-age=2592000"} | (
        {"secure"} if secure else set()
    )


def test_sessions_hold_only_the_hash_of_the_token(owner: User, browser: TestClient, db_session: Session) -> None:
    token = _login(browser).cookies["rrc_sid"]

    row = db_session.execute(text("SELECT * FROM sessions")).mappings().one()
    assert row["token_hash"] == hashlib.sha256(token.encode()).hexdigest()
    assert token not in [str(value) for value in row.values()]
    assert abs(row["expires_at"] - datetime.now(UTC) - timedelta(days=30)) < timedelta(minutes=1)


@pytest.mark.parametrize(
    ("target", "location"),
    [
        (None, "/"),
        ("", "/"),
        ("/activities?sport=run", "/activities?sport=run"),
        ("https://evil.test/", "/"),
        ("//evil.test", "/"),
        ("/\\evil.test", "/"),
        ("/\t/evil.test", "/"),
        ("/\r\nSet-Cookie: a=b", "/"),
        ("activities", "/"),
    ],
)
def test_login_follows_only_same_site_paths(
    owner: User, browser: TestClient, target: str | None, location: str
) -> None:
    assert _login(browser, next=target).headers["location"] == location


def test_login_ignores_the_case_and_spaces_of_the_email(owner: User, browser: TestClient) -> None:
    assert "rrc_sid" in _login(browser, email=" Owner@Example.com ").cookies


@pytest.mark.parametrize(
    ("email", "password"),
    [(EMAIL, "wrong-password-1"), ("nobody@example.com", PASSWORD), ("a\x00@example.com", PASSWORD), ("", "")],
)
def test_a_failed_login_says_nothing_about_the_email(
    owner: User, browser: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch, email: str, password: str
) -> None:
    hashes: list[str] = []
    verify = passwords._hasher.verify  # pyright: ignore[reportPrivateUsage]

    def counting(secret: str, password_hash: str) -> bool:
        hashes.append(password_hash)
        return verify(secret, password_hash)

    monkeypatch.setattr(passwords._hasher, "verify", counting)  # pyright: ignore[reportPrivateUsage]

    response = _login(browser, email=email, password=password, next="/plan?week=2&x=a b")

    assert response.status_code == 303
    assert response.headers["location"] == "/login?error=1&next=%2Fplan%3Fweek%3D2%26x%3Da%20b"
    assert "set-cookie" not in response.headers
    assert _session_count(db_session) == 0
    assert len(hashes) == 1
    # The stand-in for a missing user costs what a real hash costs: same algorithm and parameters.
    assert hashes[0].rsplit("$", 2)[0] == owner.password_hash.rsplit("$", 2)[0]


@pytest.mark.parametrize("email", [EMAIL, "nobody@example.com"])
def test_an_eleventh_login_after_ten_failures_is_throttled(owner: User, browser: TestClient, email: str) -> None:
    for _ in range(MAX_FAILURES):
        assert _login(browser, email=email, password="wrong-password-1").status_code == 303

    response = _login(browser, email=email.upper())

    assert response.status_code == 429
    assert response.json() == {"error": "Too many failed logins. Try again later."}
    assert 0 < int(response.headers["retry-after"]) <= WINDOW_S
    assert "set-cookie" not in response.headers


def test_a_successful_login_clears_the_count(owner: User, browser: TestClient) -> None:
    for _ in range(2):
        for _ in range(MAX_FAILURES - 1):
            _login(browser, password="wrong-password-1")
        assert "rrc_sid" in _login(browser).cookies


def test_the_throttle_forgets_after_the_window() -> None:
    now = [0.0]
    throttle = LoginThrottle(clock=lambda: now[0])
    for _ in range(MAX_FAILURES):
        assert throttle.attempt("a@x.test") is None
        now[0] += 1
    throttle.attempt("b@x.test")

    assert throttle.attempt("a@x.test") == WINDOW_S - MAX_FAILURES
    now[0] = WINDOW_S
    # The first failure is 15 minutes old, so one more attempt fits.
    assert throttle.attempt("a@x.test") is None
    assert len(throttle) == 2

    now[0] = 3 * WINDOW_S
    assert throttle.attempt("c@x.test") is None
    assert len(throttle) == 1


def test_an_attempt_counts_before_its_password_is_checked(owner: User, browser: TestClient) -> None:
    """Guesses sent at the same time must not all pass the check."""
    for _ in range(MAX_FAILURES):
        assert login_throttle.attempt(EMAIL) is None

    assert _login(browser).status_code == 429


def test_me_returns_the_user(signed_in_client: SignedInClient, db_session: Session) -> None:
    client = signed_in_client(EMAIL, role="owner")

    response = client.get("/api/me")

    assert response.status_code == 200
    assert response.json() == {"id": db_session.scalar(select(User.id)), "email": EMAIL, "role": "owner"}


@pytest.mark.parametrize("cookie", [None, "unknown-token", ""])
def test_me_without_a_session(browser: TestClient, cookie: str | None) -> None:
    if cookie is not None:
        browser.cookies.set("rrc_sid", cookie)

    response = browser.get("/api/me")

    assert response.status_code == 401
    assert response.json() == {"error": "Sign in required"}


def test_an_expired_session_does_not_sign_in(signed_in_client: SignedInClient, db_session: Session) -> None:
    client = signed_in_client("a@x.test")
    db_session.execute(update(UserSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    db_session.commit()

    assert client.get("/api/me").json() == {"error": "Sign in required"}


def test_logout_ends_this_session_only(signed_in_client: SignedInClient, db_session: Session) -> None:
    client = signed_in_client("a@x.test")
    other = signed_in_client("b@x.test")
    token = client.cookies["rrc_sid"]

    response = client.post("/api/logout", follow_redirects=False)

    assert response.status_code == 303
    assert response.headers["location"] == "/login"
    assert "max-age=0" in response.headers["set-cookie"].lower()
    assert "rrc_sid" not in client.cookies
    assert _session_count(db_session) == 1
    client.cookies.set("rrc_sid", token)
    assert client.get("/api/me").status_code == 401
    assert other.get("/api/me").status_code == 200


def test_logout_without_a_session_answers_the_same(browser: TestClient) -> None:
    response = browser.post("/api/logout")

    assert response.status_code == 303
    assert response.headers["location"] == "/login"
    assert response.headers["set-cookie"].startswith('rrc_sid="";')


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Origin": "null"},
        {"Origin": "testserver"},
        {"Origin": "http://evil.test"},
        {"Origin": "http://testserver:8000"},
        {"Origin": "https://testserver:80"},
        {"Origin": "http://testserver:port"},
        {"Origin": "http://testserver", "X-Forwarded-Host": "public.test"},
    ],
)
def test_a_write_from_another_origin_changes_nothing(
    signed_in_client: SignedInClient, db_session: Session, headers: dict[str, str]
) -> None:
    session = signed_in_client("a@x.test").cookies["rrc_sid"]
    client = TestClient(app, cookies={"rrc_sid": session}, follow_redirects=False)

    for response in (_login(client, email="a@x.test", headers=headers), client.post("/api/logout", headers=headers)):
        assert response.status_code == 403
        assert response.json() == {"error": "Cross-origin request refused"}
        assert "set-cookie" not in response.headers
    assert _session_count(db_session) == 1


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_every_write_method_needs_the_origin(method: str) -> None:
    response = TestClient(app).request(method, "/api/anything")

    assert response.status_code == 403


@pytest.mark.parametrize(
    "headers",
    [
        {"Origin": "http://public.test:3001", "X-Forwarded-Host": "public.test:3001"},
        {"Origin": "https://public.test", "X-Forwarded-Host": "public.test"},
        {"Origin": "https://public.test", "X-Forwarded-Host": "Public.Test:443"},
        {"Origin": "http://[::1]:8000", "Host": "[::1]:8000"},
    ],
)
def test_a_write_from_the_public_host_passes(headers: dict[str, str]) -> None:
    assert TestClient(app).post("/api/anything", headers=headers).status_code == 404


def test_owner_endpoints_look_absent_to_a_member(signed_in_client: SignedInClient) -> None:
    owner_only = FastAPI()
    install_error_handlers(owner_only)

    @owner_only.get("/owner-only")
    def endpoint(user: Annotated[User, Depends(require_owner)]) -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"role": user.role}

    def get(cookies: dict[str, str]) -> Response:
        return TestClient(owner_only, cookies=cookies).get("/owner-only")

    owner_cookies = dict(signed_in_client(EMAIL, role="owner").cookies)
    member_cookies = dict(signed_in_client("a@x.test").cookies)

    assert get(owner_cookies).json() == {"role": "owner"}
    assert (get(member_cookies).status_code, get(member_cookies).json()) == (404, {"error": "Not found"})
    assert get({}).status_code == 401


def _at_once(count: int, send: Callable[[AsyncClient], Coroutine[Any, Any, None]]) -> None:
    """Runs send count times at the same moment, on one event loop with its real pool of worker threads."""

    async def run() -> None:
        transport = ASGITransport(app, raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url="http://testserver", headers=ORIGIN) as client:
            async with anyio.create_task_group() as tasks:
                for _ in range(count):
                    tasks.start_soon(send, client)

    anyio.run(run)


def test_many_signed_in_requests_at_once_do_not_stall(signed_in_client: SignedInClient) -> None:
    """More requests than the database pool and the worker threads can hold."""
    cookie = signed_in_client("a@x.test").cookies["rrc_sid"]
    statuses: list[int] = []

    async def me(client: AsyncClient) -> None:
        response = await client.get("/api/me", headers={"Cookie": f"rrc_sid={cookie}"})
        statuses.append(response.status_code)

    _at_once(60, me)

    assert statuses == [200] * 60


def test_only_a_few_passwords_are_verified_at_once(owner: User, monkeypatch: pytest.MonkeyPatch) -> None:
    """Each verification takes 64 MiB, and a flood of different emails passes the per-email count."""
    lock = threading.Lock()
    finish = threading.Event()
    running, peak = [0], [0]
    verify = passwords._hasher.verify  # pyright: ignore[reportPrivateUsage]

    def slow(secret: str, password_hash: str) -> bool:
        with lock:
            running[0] += 1
            peak[0] = max(peak[0], running[0])
        finish.wait(timeout=3)
        with lock:
            running[0] -= 1
        return verify(secret, password_hash)

    monkeypatch.setattr(passwords._hasher, "verify", slow)  # pyright: ignore[reportPrivateUsage]
    responses: list[Response] = []
    refused: list[Response] = []
    numbers = iter(range(20))

    async def login(client: AsyncClient) -> None:
        data = {"email": f"{next(numbers)}@x.test", "password": "wrong-password-1"}
        responses.append(await client.post("/api/login", data=data))
        if len(responses) == 20 - MAX_VERIFICATIONS:
            # Every slot is taken. Turned away this often, the owner's email must still not count as failing.
            for _ in range(MAX_FAILURES + 1):
                refused.append(await client.post("/api/login", data={"email": EMAIL, "password": PASSWORD}))
            # The slot holders may still be on their way to argon2.
            with anyio.move_on_after(2):
                while running[0] < MAX_VERIFICATIONS:
                    await anyio.sleep(0.01)
            finish.set()

    _at_once(20, login)

    assert peak[0] == MAX_VERIFICATIONS
    assert sorted(r.status_code for r in responses) == [303] * MAX_VERIFICATIONS + [429] * (20 - MAX_VERIFICATIONS)
    busy = [r for r in responses if r.status_code == 429] + refused
    assert {(r.status_code, r.headers["retry-after"], r.text) for r in busy} == {
        (429, "1", '{"error":"Too many logins at once. Try again in a moment."}')
    }
    assert "rrc_sid" in _login(TestClient(app, headers=ORIGIN)).cookies


@pytest.mark.parametrize(
    "content_type",
    ["multipart/form-data; boundary=x", "Multipart/Form-Data; boundary=x", "application/json", "text/plain", None],
)
def test_login_refuses_other_content_types_before_reading_the_body(
    owner: User, browser: TestClient, monkeypatch: pytest.MonkeyPatch, content_type: str | None
) -> None:
    """A multipart parser writes large files to disk, and this route is open to anyone."""
    parsed: list[bool] = []
    parse = MultiPartParser.parse

    async def spying(self: MultiPartParser) -> object:
        parsed.append(True)
        return await parse(self)

    monkeypatch.setattr(MultiPartParser, "parse", spying)
    body = b'--x\r\nContent-Disposition: form-data; name="f"; filename="f"\r\n\r\ndata\r\n--x--\r\n'

    response = browser.post(
        "/api/login", content=body, headers={"Content-Type": content_type} if content_type else None
    )

    assert response.status_code == 415
    assert response.json() == {"error": "Send the form as application/x-www-form-urlencoded"}
    assert parsed == []


def test_login_takes_a_urlencoded_form_with_a_charset(owner: User, browser: TestClient) -> None:
    response = browser.post(
        "/api/login",
        content=f"email={EMAIL}&password={PASSWORD}",
        headers={"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"},
    )

    assert "rrc_sid" in response.cookies


def test_login_deletes_the_users_expired_sessions(owner: User, browser: TestClient, db_session: Session) -> None:
    other = create_user(db_session, "a@x.test", PASSWORD, "member")
    past = datetime.now(UTC) - timedelta(seconds=1)
    later = datetime.now(UTC) + timedelta(days=1)
    db_session.add_all(
        [
            UserSession(token_hash="mine-expired", user_id=owner.id, expires_at=past),
            UserSession(token_hash="mine-live", user_id=owner.id, expires_at=later),
            UserSession(token_hash="theirs-expired", user_id=other.id, expires_at=past),
        ]
    )
    db_session.commit()

    token = _login(browser).cookies["rrc_sid"]

    db_session.rollback()
    left = set(db_session.scalars(select(UserSession.token_hash)))
    assert left == {"mine-live", "theirs-expired", hashlib.sha256(token.encode()).hexdigest()}


@pytest.fixture
def logged(caplog: pytest.LogCaptureFixture) -> Iterator[pytest.LogCaptureFixture]:
    with caplog.at_level(logging.DEBUG):
        yield caplog


def test_signing_in_and_out_logs_no_email_password_or_token(
    owner: User, browser: TestClient, logged: pytest.LogCaptureFixture, capsys: pytest.CaptureFixture[str]
) -> None:
    _login(browser, password="a-wrong-password")
    _login(browser, email="nobody@example.com")
    token = _login(browser).cookies["rrc_sid"]
    browser.get("/api/me")
    browser.post("/api/logout")
    for _ in range(MAX_FAILURES + 1):
        _login(browser, password="a-wrong-password")

    printed = "\n".join(JsonFormatter().format(record) for record in logged.records) + "".join(capsys.readouterr())
    assert "/api/login" in printed
    for secret in (EMAIL, "nobody@example.com", PASSWORD, "a-wrong-password", token, owner.password_hash):
        assert secret not in printed


def test_a_database_error_during_login_holds_no_email_or_password(browser: TestClient, db_session: Session) -> None:
    """The error reaches the server's log, the span and GlitchTip with its text."""
    db_session.execute(text("DROP TABLE users CASCADE"))
    db_session.commit()

    with pytest.raises(Exception, match="users") as failure:
        _login(browser)

    error = failure.value
    record = logging.LogRecord(
        "uvicorn.error", logging.ERROR, __file__, 1, "failed", None, (type(error), error, error.__traceback__)
    )
    printed = JsonFormatter().format(record) + "".join(format_exception(error))
    assert EMAIL not in printed
    assert PASSWORD not in printed
