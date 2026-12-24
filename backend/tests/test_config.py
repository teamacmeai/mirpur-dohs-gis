import pytest
from pydantic import ValidationError

from app.config import DEFAULT_DEV_JWT_SECRET, Settings


def test_settings_dev_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("JWT_SECRET", raising=False)
    monkeypatch.delenv("MAX_UPLOAD_MB", raising=False)
    settings = Settings(_env_file=None)
    assert settings.ENV == "dev"
    assert settings.JWT_SECRET == DEFAULT_DEV_JWT_SECRET
    assert settings.MAX_UPLOAD_MB == 10


def test_settings_prod_rejects_default_secret() -> None:
    with pytest.raises(ValidationError):
        Settings(ENV="prod", JWT_SECRET=DEFAULT_DEV_JWT_SECRET, _env_file=None)


def test_settings_prod_rejects_empty_or_short_secret() -> None:
    with pytest.raises(ValidationError):
        Settings(ENV="prod", JWT_SECRET="", _env_file=None)
    with pytest.raises(ValidationError):
        Settings(ENV="prod", JWT_SECRET="too-short-secret", _env_file=None)


def test_settings_prod_accepts_strong_secret() -> None:
    strong_secret = "a" * 40
    settings = Settings(
        ENV="prod",
        JWT_SECRET=strong_secret,
        DATABASE_URL="postgresql://user:pass@db:5432/app",
        _env_file=None,
    )
    assert settings.ENV == "prod"
    assert settings.JWT_SECRET == strong_secret
