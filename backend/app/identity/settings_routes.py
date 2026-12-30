import json
from typing import Annotated, Any, cast

from fastapi import APIRouter, Depends, Request, Response
from starlette.requests import ClientDisconnect

from app.contract import DomainError, SettingBody
from app.identity.deps import CurrentUser, Db
from app.identity.models import PORTED_SETTING_KEYS
from app.identity.settings_repo import delete_setting, get_setting, set_setting
from app.identity.settings_schemas import parse_setting

MAX_BYTES = 64 * 1024

router = APIRouter()


def setting_key(key: str, _: CurrentUser) -> str:
    """The key of the path, once the caller is signed in."""
    if key not in PORTED_SETTING_KEYS:
        raise DomainError(404, "Unknown setting")
    return key


SettingKey = Annotated[str, Depends(setting_key)]


def _not_json(constant: str) -> None:
    # Python reads NaN and Infinity, which are not JSON.
    raise ValueError(constant)


async def new_value(request: Request, key: SettingKey) -> Any:
    """The value of the body {"value": …}. Read by hand, so the size and the errors match the Next handler's."""
    received = bytearray()
    try:
        async for chunk in request.stream():
            received += chunk
            if len(received) > MAX_BYTES:
                raise DomainError(413, "Too large")
    except ClientDisconnect:
        # The caller left mid-body. That is not a fault of the api, so it must not be logged as one.
        raise DomainError(400, "Incomplete body") from None
    try:
        # Decoded as the Fetch API decodes it for the Next handler.
        body = json.loads(received.decode("utf-8-sig", errors="replace"), parse_constant=_not_json)
    except (ValueError, RecursionError):
        raise DomainError(400, "Invalid JSON") from None
    if not isinstance(body, dict):
        raise DomainError(400, 'Expected {"value": …}')
    return parse_setting(key, cast(dict[str, Any], body).get("value"))


_VALUE_BODY: dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            "application/json": {"schema": {"type": "object", "required": ["value"], "properties": {"value": {}}}}
        },
    }
}


@router.get("/api/settings/{key}")
def read_setting(key: SettingKey, user: CurrentUser, db: Db) -> SettingBody:
    value = get_setting(db, user.id, key)
    # Gives the connection back before the answer waits for a worker thread, as current_user does.
    db.close()
    return SettingBody(key=key, value=value)


@router.put("/api/settings/{key}", openapi_extra=_VALUE_BODY)
def write_setting(key: SettingKey, value: Annotated[Any, Depends(new_value)], user: CurrentUser, db: Db) -> SettingBody:
    set_setting(db, user.id, key, value)
    db.commit()
    return SettingBody(key=key, value=value)


@router.delete("/api/settings/{key}", status_code=204, response_class=Response)
def remove_setting(key: SettingKey, user: CurrentUser, db: Db) -> None:
    delete_setting(db, user.id, key)
    db.commit()
