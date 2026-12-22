import json
import logging

from opentelemetry import trace
from opentelemetry.trace import NonRecordingSpan, SpanContext, TraceFlags

from app.logging import JsonFormatter

TRACE_ID = 0x0AF7651916CD43DD8448EB211C80319C
SPAN_ID = 0xB7AD6B7169203331


def _record(message: str = "hello", *args: object) -> logging.LogRecord:
    return logging.LogRecord("app.test", logging.WARNING, __file__, 1, message, args, None)


def test_log_line_is_json_with_trace_id() -> None:
    context = SpanContext(TRACE_ID, SPAN_ID, is_remote=False, trace_flags=TraceFlags(TraceFlags.SAMPLED))
    with trace.use_span(NonRecordingSpan(context)):
        line = JsonFormatter().format(_record("ready %s", "now"))
    body = json.loads(line)
    assert body["level"] == "warning"
    assert body["msg"] == "ready now"
    assert body["logger"] == "app.test"
    assert body["trace_id"] == "0af7651916cd43dd8448eb211c80319c"
    assert body["span_id"] == "b7ad6b7169203331"
    assert "time" in body


def test_log_line_has_no_trace_ids_outside_a_span() -> None:
    body = json.loads(JsonFormatter().format(_record()))
    assert "trace_id" not in body
    assert "span_id" not in body


def test_log_line_carries_the_exception_type_and_message_only() -> None:
    try:
        raise ValueError("boom")
    except ValueError:
        import sys

        record = logging.LogRecord("app.test", logging.ERROR, __file__, 1, "failed", None, sys.exc_info())
    body = json.loads(JsonFormatter().format(record))
    assert body["exc"] == {"type": "ValueError", "message": "boom"}
