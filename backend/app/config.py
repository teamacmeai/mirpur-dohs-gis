from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DEV_JWT_SECRET = "dev-insecure-change-me"
MIN_PROD_SECRET_LEN = 32


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENV: Literal["dev", "test", "prod"] = "dev"
    DATABASE_URL: str = "postgresql://dohs_app:change-me-in-local-env@db:5432/mirpur_dohs"
    JWT_SECRET: str = DEFAULT_DEV_JWT_SECRET
    JWT_TTL_MINUTES: int = 480
    COOKIE_SECURE: bool = False
    TRUST_PROXY: bool = False
    LOG_LEVEL: str = "INFO"
    MAX_UPLOAD_MB: int = 10

    @model_validator(mode="after")
    def validate_prod_settings(self) -> "Settings":
        if self.ENV == "prod":
            secret = self.JWT_SECRET.strip()
            if not secret or secret == DEFAULT_DEV_JWT_SECRET or len(secret) < MIN_PROD_SECRET_LEN:
                raise ValueError(
                    "JWT_SECRET must be a strong non-default value (>= 32 chars) when ENV=prod."
                )
            if not self.DATABASE_URL.strip():
                raise ValueError("DATABASE_URL must be set when ENV=prod.")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
