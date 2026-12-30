from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints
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


# The limit is far above any real value. Having a constraint at all makes pydantic refuse a lone surrogate, which
# JSON can carry and which would fail later, when the string is encoded.
Text = Annotated[str, StringConstraints(max_length=1024)]


# A shape check, in ASCII only: Python and Postgres disagree on how some other letters are lowercased, and the users
# table refuses an email that Postgres would lowercase further. It also keeps out what Postgres cannot store.
Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[!-?A-~]+@[!-?A-~]+$")]


class LinkBody(CamelModel):
    """A single-use invite or password reset link."""

    url: str
    # Epoch milliseconds.
    expires_at: int


class ResetLinkBody(CamelModel):
    email: Email


class SignupBody(CamelModel):
    token: Text
    email: Email
    password: Text


class PasswordResetBody(CamelModel):
    token: Text
    password: Text
