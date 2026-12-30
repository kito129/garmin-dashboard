"""What a setting's value may be. charts.prefs follows src/lib/charts/prefs.ts, which the Next app still runs."""

import re
from math import isfinite
from typing import Annotated, Any, Literal, cast

from pydantic import AfterValidator, BaseModel, Field, TypeAdapter, ValidationError

from app.contract import DomainError

# openapi/settings-parity.json holds these lists too, and both apps' tests compare them with it.
Sport = Literal["running", "cycling", "hiking", "racket", "swimming", "strength", "mindbody", "other"]
MetricKey = Literal["pace", "speed", "hr", "power", "cadence", "alt", "vo", "gct", "vr", "stride"]
ChartView = Literal["stacked", "overlay"]
ChartHeight = Literal["compact", "normal", "tall"]
MAX_OVERLAY_METRICS = 3

# Far deeper than any layout. A response can only be serialized to about 250 levels.
MAX_DEPTH = 64
# jsonb text holds neither NUL nor half of a surrogate pair.
_UNSTORABLE_CHARACTER = re.compile("[\x00\ud800-\udfff]")


def _no_duplicates(keys: list[MetricKey]) -> list[MetricKey]:
    if len(set(keys)) != len(keys):
        raise ValueError("A metric is listed twice")
    return keys


MetricList = Annotated[list[MetricKey], AfterValidator(_no_duplicates)]


class SportChartPrefs(BaseModel):
    """What one sport's activity charts remember. Unknown fields are dropped."""

    view: ChartView
    visible: MetricList
    overlay: Annotated[MetricList, Field(max_length=MAX_OVERLAY_METRICS)]
    height: ChartHeight


_CHART_PREFS = TypeAdapter(dict[Sport, SportChartPrefs])


def _unstorable(value: Any) -> str | None:
    """Why the database or the response could not hold this value."""
    pending: list[tuple[Any, int]] = [(value, 1)]
    while pending:
        item, depth = pending.pop()
        if isinstance(item, str) and _UNSTORABLE_CHARACTER.search(item):
            return "Text holds a character that cannot be stored"
        if isinstance(item, float) and not isfinite(item):
            return "A number is out of range"
        if isinstance(item, (dict, list)):
            if depth > MAX_DEPTH:
                return "Nested too deeply"
            if isinstance(item, dict):
                entries = cast(dict[str, Any], item)
                children = [*entries.keys(), *entries.values()]
            else:
                children = cast(list[Any], item)
            pending.extend((child, depth + 1) for child in children)
    return None


def parse_setting(key: str, value: Any) -> Any:
    """The value to store under this key. Raises a 400 whose message never quotes the value."""
    if key == "charts.prefs":
        try:
            return _CHART_PREFS.dump_python(_CHART_PREFS.validate_python(value), mode="json")
        except ValidationError as error:
            # Only msg: an error's input is the value itself. Three, because a long list gives one error per item.
            problem = "; ".join(entry["msg"] for entry in error.errors()[:3])
    else:
        problem = _unstorable(value)
        if problem is None:
            return value
    raise DomainError(400, f"Invalid value for {key}: {problem}")
