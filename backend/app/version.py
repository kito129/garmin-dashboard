from fastapi import APIRouter

from app.contract import VersionBody
from app.settings import get_settings

router = APIRouter()


@router.get("/api/version")
def get_version() -> VersionBody:
    settings = get_settings()
    return VersionBody(version=settings.version, git_sha=settings.git_sha)
