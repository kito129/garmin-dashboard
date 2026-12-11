from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings. VERSION and GIT_SHA come from the image build args."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    version: str = "dev"
    git_sha: str = "unknown"


@lru_cache
def get_settings() -> Settings:
    return Settings()
