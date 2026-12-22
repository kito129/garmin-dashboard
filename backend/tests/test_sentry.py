from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from fastapi import FastAPI
from fastapi.testclient import TestClient
from opentelemetry import trace
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from app.sentry import init_sentry
from app.settings import Settings

DSN = "http://key@localhost:9/1"


class Capture(Transport):
    def __init__(self) -> None:
        super().__init__()
        self.events: list[dict[str, Any]] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        for item in envelope.items:
            payload = item.payload.json
            if item.type == "event" and payload is not None:
                self.events.append(payload)


@pytest.fixture(autouse=True)
def reset_sentry() -> Iterator[None]:
    yield
    sentry_sdk.get_client().close()
    sentry_sdk.get_global_scope().set_client(None)


def test_sentry_not_initialized_without_dsn() -> None:
    init_sentry(Settings(sentry_dsn=None))
    assert sentry_sdk.get_client().is_active() is False


def test_empty_dsn_does_not_initialize() -> None:
    init_sentry(Settings(sentry_dsn=""))
    assert sentry_sdk.get_client().is_active() is False


def test_sentry_initializes_with_a_dsn_and_keeps_the_tracer_provider() -> None:
    provider = trace.get_tracer_provider()
    init_sentry(Settings(sentry_dsn=DSN, version="1.2.3"))
    client = sentry_sdk.get_client()
    assert client.is_active() is True
    assert client.options["data_collection"]["user_info"] is False
    assert client.options["release"] == "1.2.3"
    assert trace.get_tracer_provider() is provider


def test_event_carries_no_request_body_or_cookies() -> None:
    capture = Capture()
    init_sentry(Settings(sentry_dsn=DSN), transport=capture)
    app = FastAPI()

    @app.post("/boom")
    def boom() -> None:
        heart_rate = 51
        raise RuntimeError(f"boom {heart_rate - 51}")

    client = TestClient(app, raise_server_exceptions=False, cookies={"rrc_session": "secret"})
    client.post(
        "/boom?email=me@example.com",
        json={"email": "me@example.com", "heartRate": 51},
        headers={"Authorization": "Bearer secret"},
    )
    sentry_sdk.flush()

    assert len(capture.events) == 1
    event = capture.events[0]
    request = event["request"]
    assert "data" not in request
    assert "cookies" not in request
    assert not request.get("headers")
    assert "query_string" not in request
    assert "user" not in event
    frames = event["exception"]["values"][0]["stacktrace"]["frames"]
    assert all("vars" not in frame for frame in frames)
