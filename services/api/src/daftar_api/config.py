from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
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
    runtime_cookie_secure: bool = False
    runtime_session_ttl_seconds: int = Field(default=43_200, ge=300, le=86_400)
    runtime_oauth_callback_url: str = "http://127.0.0.1:8000/api/v1/runtime/auth/callback"
    runtime_data_dir: Path = Path.home() / ".local" / "share" / "daftar"
    runtime_worktree_root: Path = Path.home() / ".local" / "share" / "daftar" / "worktrees"
    runtime_codex_binary: str = "codex"
    runtime_antigravity_binary: str = "agy"
    runtime_antigravity_enabled: bool = False
    runtime_max_chat_generations: int = Field(default=2, ge=1, le=8)
    runtime_chat_subscriber_queue_size: int = Field(default=256, ge=16, le=4096)
    runtime_max_coding_agents: int = Field(default=1, ge=1, le=1)
    runtime_max_corrective_retries: int = Field(default=2, ge=0, le=5)
    runtime_max_calls_per_task: int = Field(default=3, ge=1, le=10)
    runtime_session_duration_seconds: int = Field(default=7_200, ge=60, le=14_400)
    runtime_idle_process_seconds: int = Field(default=900, ge=30, le=3_600)

    @field_validator("runtime_data_dir", "runtime_worktree_root", mode="after")
    @classmethod
    def expand_runtime_paths(cls, value: Path) -> Path:
        return value.expanduser()


@lru_cache
def get_settings() -> Settings:
    return Settings()
