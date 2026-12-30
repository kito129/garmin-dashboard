from typing import Any, Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from pydantic.json_schema import SkipJsonSchema


class CamelModel(BaseModel):
    """Base for every wire model: snake_case in Python, camelCase in JSON, and either name accepted on input."""

    model_config = ConfigDict(
        alias_generator=to_camel, validate_by_name=True, validate_by_alias=True, serialize_by_alias=True
    )


class ApiErrorBody(CamelModel):
    """The one JSON error shape every api route answers with, the same as the Next handlers' ApiErrorBody."""

    error: str
    # SkipJsonSchema keeps null out of the spec, so the generated type is `code?: string`, as on the Next side.
    code: str | SkipJsonSchema[None] = None
    hint: str | SkipJsonSchema[None] = None


class DomainError(Exception):
    """Raised by a handler to answer with this status and error body."""

    def __init__(self, status: int, message: str, code: str | None = None, hint: str | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.body = ApiErrorBody(error=message, code=code, hint=hint)


class VersionBody(CamelModel):
    """The api's release version and the commit it was built from."""

    version: str
    git_sha: str


class MeBody(CamelModel):
    """The signed-in user."""

    id: int
    email: str
    role: Literal["owner", "member"]


class SettingBody(CamelModel):
    """One of the signed-in user's settings. The value is null when nothing is saved."""

    key: str
    value: Any
