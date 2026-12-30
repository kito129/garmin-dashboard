from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings. VERSION and GIT_SHA come from the image build args."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    version: str = "dev"
    git_sha: str = "unknown"
    # SQLAlchemy URL, e.g. postgresql+psycopg://user:password@host:5432/db. Unset means no database.
    database_url: str | None = None
    # GlitchTip DSN. Empty or unset: errors are not reported.
    sentry_dsn: str | None = None
    # Fernet keys, comma-separated: the first encrypts, all of them decrypt. Checked on use, not at startup.
    encryption_keys: SecretStr | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
