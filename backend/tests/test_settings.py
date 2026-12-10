import pytest

from app.settings import Settings


def test_defaults_when_env_is_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VERSION", raising=False)
    monkeypatch.delenv("GIT_SHA", raising=False)
    settings = Settings(_env_file=None)  # pyright: ignore[reportCallIssue]
    assert settings.version == "dev"
    assert settings.git_sha == "unknown"


def test_reads_version_and_git_sha_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERSION", "1.2.3")
    monkeypatch.setenv("GIT_SHA", "abc123")
    settings = Settings(_env_file=None)  # pyright: ignore[reportCallIssue]
    assert settings.version == "1.2.3"
    assert settings.git_sha == "abc123"
