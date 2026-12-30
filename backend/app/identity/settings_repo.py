"""The api's reads and writes of user_settings. Each takes the user, so none can reach another user's rows."""

from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.identity.models import UserSetting


def get_setting(db: Session, user_id: int, key: str) -> Any:
    """The stored value. None when nothing is stored, and also when null is."""
    return db.scalar(select(UserSetting.value).where(UserSetting.user_id == user_id, UserSetting.key == key))


def set_setting(db: Session, user_id: int, key: str, value: Any) -> None:
    """The caller commits."""
    statement = insert(UserSetting).values(user_id=user_id, key=key, value=value)
    db.execute(
        statement.on_conflict_do_update(
            index_elements=[UserSetting.user_id, UserSetting.key],
            set_={"value": statement.excluded["value"], "updated_at": func.now()},
        )
    )


def delete_setting(db: Session, user_id: int, key: str) -> None:
    """The caller commits."""
    db.execute(delete(UserSetting).where(UserSetting.user_id == user_id, UserSetting.key == key))
