import json
import logging
import sys
from datetime import UTC, datetime

from opentelemetry import trace


class JsonFormatter(logging.Formatter):
    """One JSON object per line, with the active trace and span ids when there is a valid span."""

    def format(self, record: logging.LogRecord) -> str:
        body: dict[str, object] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname.lower(),
            "msg": record.getMessage(),
            "logger": record.name,
        }
        context = trace.get_current_span().get_span_context()
        if context.is_valid:
            body["trace_id"] = format(context.trace_id, "032x")
            body["span_id"] = format(context.span_id, "016x")
        if record.exc_info and record.exc_info[1] is not None:
            # The type and message only: a traceback can carry values from the request.
            error = record.exc_info[1]
            body["exc"] = {"type": type(error).__name__, "message": str(error)}
        return json.dumps(body)


_handler = logging.StreamHandler(sys.stdout)
_handler.setFormatter(JsonFormatter())


def configure_logging() -> None:
    """Send every log line, uvicorn's included, through the JSON formatter on stdout."""
    root = logging.getLogger()
    # Added, not assigned: opentelemetry-instrument attaches its own handler to the root logger.
    if _handler not in root.handlers:
        root.addHandler(_handler)
    root.setLevel(logging.INFO)
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        logger = logging.getLogger(name)
        logger.handlers = []
        logger.propagate = True
