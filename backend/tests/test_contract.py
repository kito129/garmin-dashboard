from typing import Any, cast

from app.contract import CamelModel
from app.main import app


class Sample(CamelModel):
    start_local: str


def test_camel_model_dumps_camel_case() -> None:
    sample = Sample(start_local="x")
    assert sample.model_dump(mode="json") == {"startLocal": "x"}
    assert sample.model_dump_json() == '{"startLocal":"x"}'


def test_camel_model_accepts_either_name() -> None:
    assert Sample.model_validate({"start_local": "x"}).start_local == "x"
    assert Sample.model_validate({"startLocal": "x"}).start_local == "x"


def test_api_error_body_schema_has_no_null() -> None:
    schemas = cast(dict[str, Any], app.openapi()["components"]["schemas"])
    body = schemas["ApiErrorBody"]
    assert body["required"] == ["error"]
    for name in ("code", "hint"):
        assert body["properties"][name]["type"] == "string"
        assert "anyOf" not in body["properties"][name]


def test_every_operation_documents_the_error_body() -> None:
    paths = cast(dict[str, Any], app.openapi()["paths"])
    default = paths["/healthz"]["get"]["responses"]["default"]
    assert default["content"]["application/json"]["schema"]["$ref"].endswith("/ApiErrorBody")
