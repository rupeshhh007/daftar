from __future__ import annotations

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="DAFTAR_",
        extra="ignore",
    )

    database_url: str = "postgresql+psycopg://daftar:daftar@localhost:5432/daftar"
    log_level: str = "INFO"
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    gemini_api_key: str | None = Field(default=None, validation_alias="GEMINI_API_KEY")
    gemini_model: str = "gemini-3.8-flash"
    llm_timeout_seconds: float = Field(default=60.0, gt=0, le=600)
    llm_max_retries: int = Field(default=2, ge=0, le=5)
    max_planning_tokens: int = Field(default=8_192, ge=512, le=65_536)
    max_planning_calls_per_run: int = Field(default=6, ge=2, le=20)
    max_plan_revisions: int = Field(default=5, ge=0, le=20)
    worker_lease_seconds: float = Field(default=90.0, gt=5, le=3_600)
    worker_poll_seconds: float = Field(default=1.0, ge=0.1, le=60)


@lru_cache
def get_settings() -> Settings:
    return Settings()
