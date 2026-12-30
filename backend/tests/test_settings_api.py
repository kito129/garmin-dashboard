import json
import logging
import traceback
from pathlib import Path
from typing import Any, get_args

import anyio
import pytest
from conftest import ORIGIN, SignedInClient
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import DataError
from sqlalchemy.orm import Session
from starlette.types import Message, Scope

from app.identity.models import PORTED_SETTING_KEYS, UserSetting
from app.identity.settings_repo import set_setting
from app.identity.settings_schemas import (
    MAX_OVERLAY_METRICS,
    ChartHeight,
    ChartView,
    MetricKey,
    Sport,
    SportChartPrefs,
)
from app.identity.users import create_user
from app.logging import JsonFormatter
from app.main import app

# The same requests and answers run against the Next handler in route.test.ts.
PARITY = json.loads((Path(__file__).resolve().parents[2] / "openapi" / "settings-parity.json").read_text())
MAX_BYTES: int = PARITY["maxBytes"]
LAYOUT = "/api/settings/dashboard.layout"
# Made up. It stands for a health value, which no error or log may quote.
SECRET = "made-up-value-192"


def _body(value: str) -> str:
    return f'{{"value": {value}}}'


def test_the_lists_match_the_next_app() -> None:
    prefs = PARITY["chartPrefs"]

    assert list(PORTED_SETTING_KEYS) == PARITY["keys"]
    assert list(get_args(Sport)) == prefs["sports"]
    assert list(get_args(MetricKey)) == prefs["metrics"]
    assert list(get_args(ChartView)) == prefs["views"]
    assert list(get_args(ChartHeight)) == prefs["heights"]
    assert list(SportChartPrefs.model_fields) == prefs["fields"]
    assert MAX_OVERLAY_METRICS == prefs["maxOverlay"]


@pytest.mark.parametrize("case", PARITY["cases"], ids=lambda case: case["name"])
def test_settings_parity(signed_in_client: SignedInClient, case: dict[str, Any]) -> None:
    client = signed_in_client("a@x.test")
    for number, step in enumerate(case["steps"]):
        send: str | None = step.get("send")
        if send is not None and "fill" in step:
            send = send.replace("{fill}", step["fill"]["text"] * step["fill"]["times"])
        response = client.request(step["method"], f"/api/settings/{step['key']}", content=send)
        where = f"step {number}: {step['method']} {step['key']} {step.get('send', '')}"

        assert response.status_code == step["status"], where
        if "errorPrefix" in step:
            assert response.json()["error"].startswith(step["errorPrefix"]), where
            assert len(response.json()["error"]) <= step.get("maxErrorLength", MAX_BYTES), where
        elif "json" in step:
            assert response.json() == step["json"], where
        else:
            assert response.content == b"", where


@pytest.mark.parametrize("key", ["ai.model", "training.vdot", "nope"])
@pytest.mark.parametrize("method", ["GET", "PUT", "DELETE"])
def test_a_key_that_is_not_ported_is_unknown(signed_in_client: SignedInClient, method: str, key: str) -> None:
    client = signed_in_client("a@x.test")

    response = client.request(method, f"/api/settings/{key}", json={"value": "gpt-oss"} if method == "PUT" else None)

    assert response.status_code == 404
    assert response.json() == {"error": "Unknown setting"}


@pytest.mark.parametrize("key", ["dashboard.layout", "ai.model"])
@pytest.mark.parametrize("method", ["GET", "PUT", "DELETE"])
def test_without_a_session_every_method_answers_401(migrated_database_url: str, method: str, key: str) -> None:
    client = TestClient(app, headers=ORIGIN)

    response = client.request(method, f"/api/settings/{key}", content="{" if method == "PUT" else None)

    assert response.status_code == 401
    assert response.json() == {"error": "Sign in required"}


def test_a_write_from_another_origin_is_refused(signed_in_client: SignedInClient) -> None:
    client = signed_in_client("a@x.test")

    response = client.put(LAYOUT, json={"value": []}, headers={"Origin": "http://evil.test"})

    assert response.status_code == 403
    assert client.get(LAYOUT).json()["value"] is None


def test_a_client_that_leaves_mid_body_is_not_an_unhandled_error(
    signed_in_client: SignedInClient, caplog: pytest.LogCaptureFixture
) -> None:
    token = signed_in_client("a@x.test").cookies["rrc_sid"]
    headers = {"host": "testserver", "cookie": f"rrc_sid={token}", **ORIGIN}
    scope: Scope = {
        "type": "http",
        "method": "PUT",
        "path": LAYOUT,
        "query_string": b"",
        "headers": [(name.lower().encode(), value.encode()) for name, value in headers.items()],
    }
    incoming: list[Message] = [
        {"type": "http.request", "body": b'{"value": [', "more_body": True},
        {"type": "http.disconnect"},
    ]
    sent: list[Message] = []

    async def receive() -> Message:
        return incoming.pop(0)

    async def send(message: Message) -> None:
        sent.append(message)

    # An exception that escapes the app is what uvicorn logs as "Exception in ASGI application".
    anyio.run(app, scope, receive, send)

    assert sent[0]["status"] == 400
    assert [record.getMessage() for record in caplog.records if record.levelno >= logging.ERROR] == []


def test_a_body_of_64_kib_is_stored_and_one_byte_more_is_too_large(signed_in_client: SignedInClient) -> None:
    client = signed_in_client("a@x.test")
    filler = "x" * (MAX_BYTES - len(_body('""')))

    assert client.put(LAYOUT, content=_body(f'"{filler}"')).status_code == 200
    response = client.put(LAYOUT, content=_body(f'"{filler}x"'))

    assert response.status_code == 413
    assert response.json() == {"error": "Too large"}
    assert client.get(LAYOUT).json()["value"] == filler


def test_a_null_value_is_stored_as_json_null(signed_in_client: SignedInClient, db_session: Session) -> None:
    client = signed_in_client("a@x.test")

    assert client.put(LAYOUT, json={"value": None}).status_code == 200

    assert db_session.scalar(select(func.jsonb_typeof(UserSetting.value))) == "null"


def test_a_second_put_updates_updated_at(signed_in_client: SignedInClient, db_session: Session) -> None:
    client = signed_in_client("a@x.test")
    client.put(LAYOUT, json={"value": [1]})
    first = db_session.scalar(select(UserSetting.updated_at))
    db_session.rollback()

    client.put(LAYOUT, json={"value": [2]})

    second = db_session.scalar(select(UserSetting.updated_at))
    assert first is not None and second is not None and second > first


# What JavaScript and SQLite accept but Postgres or the response cannot hold. Each must be refused, never a 500.
@pytest.mark.parametrize(
    "value",
    [
        r'"a\u0000b"',
        r'{"a\u0000b": 1}',
        r'["\ud800"]',
        "1e400",
        "[-1e400]",
        "[" * 65 + "]" * 65,
        "[" * 30_000 + "]" * 30_000,
        "1" * 5000,
    ],
    ids=["nul", "nul key", "lone surrogate", "infinity", "minus infinity", "65 deep", "very deep", "huge number"],
)
def test_a_value_that_cannot_be_stored_is_a_400(signed_in_client: SignedInClient, value: str) -> None:
    client = signed_in_client("a@x.test")

    response = client.put(LAYOUT, content=_body(value))

    assert response.status_code == 400
    error = response.json()["error"]
    assert error == "Invalid JSON" or error.startswith("Invalid value for dashboard.layout: ")
    assert client.get(LAYOUT).json()["value"] is None


@pytest.mark.parametrize(
    "value",
    [r'{"\ud800": {}}', r'{"running": {"view": "stacked", "visible": ["\ud800"], "overlay": [], "height": "tall"}}'],
    ids=["sport", "metric"],
)
def test_chart_prefs_with_a_lone_surrogate_are_a_400(signed_in_client: SignedInClient, value: str) -> None:
    client = signed_in_client("a@x.test")

    response = client.put("/api/settings/charts.prefs", content=_body(value))

    assert response.status_code == 400
    assert response.json()["error"].startswith("Invalid value for charts.prefs: ")


def test_chart_prefs_drop_an_unknown_field_however_deep(signed_in_client: SignedInClient) -> None:
    client = signed_in_client("a@x.test")
    prefs = '"view": "stacked", "visible": [], "overlay": [], "height": "tall"'
    value = f'{{"running": {{{prefs}, "extra": {"[" * 500}{"]" * 500}}}}}'

    assert client.put("/api/settings/charts.prefs", content=_body(value)).status_code == 200

    assert client.get("/api/settings/charts.prefs").json()["value"] == {"running": json.loads(f"{{{prefs}}}")}


def test_a_value_64_deep_is_stored_and_read_back(signed_in_client: SignedInClient) -> None:
    client = signed_in_client("a@x.test")
    value = "[" * 64 + "]" * 64

    assert client.put(LAYOUT, content=_body(value)).status_code == 200

    assert client.get(LAYOUT).json()["value"] == json.loads(value)


def test_a_broken_rule_does_not_quote_the_value(
    signed_in_client: SignedInClient, caplog: pytest.LogCaptureFixture
) -> None:
    client = signed_in_client("a@x.test")
    prefs = {"running": {"view": SECRET, "visible": [SECRET], "overlay": [], "height": SECRET}}

    response = client.put("/api/settings/charts.prefs", json={"value": prefs})

    assert response.status_code == 400
    assert SECRET not in response.text
    assert SECRET not in caplog.text


def test_a_database_error_does_not_quote_the_value(db_session: Session) -> None:
    user = create_user(db_session, "a@x.test", "correct-horse-battery", "member")
    db_session.commit()

    # The route refuses a NUL, so only the repository can make Postgres quote the value in its error.
    with pytest.raises(DataError) as raised:
        set_setting(db_session, user.id, "dashboard.layout", [SECRET, "\x00"])

    error = raised.value
    record = logging.LogRecord("x", logging.ERROR, "x", 1, "failed", None, (type(error), error, error.__traceback__))
    assert SECRET not in "".join(traceback.format_exception(error))
    assert SECRET not in JsonFormatter().format(record)
