from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal
from uuid import UUID

from pydantic import Field, SecretStr, field_validator, model_validator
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
    deployment_mode: Literal["local", "hosted"] = "local"
    supabase_url: str | None = None
    supabase_publishable_key: SecretStr | None = None
    auth_cookie_secure: bool = True
    auth_session_seconds: int = Field(default=43_200, ge=300, le=86_400)
    auth_callback_url: str = "http://localhost:8002/api/v1/auth/callback"
    auth_github_enabled: bool = False
    web_app_url: str = "http://localhost:5175"
    github_app_id: int | None = Field(default=None, gt=0)
    github_app_slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{1,100}$")
    github_client_id: str | None = None
    github_client_secret: SecretStr | None = None
    github_token_key: SecretStr | None = None
    github_callback_url: str = "http://localhost:8002/api/v1/github/auth/callback"

    @model_validator(mode="after")
    def validate_github(self) -> Settings:
        values = [
            self.github_app_id,
            self.github_app_slug,
            self.github_client_id,
            self.github_client_secret,
            self.github_token_key,
        ]
        if any(values):
            if not all(values):
                raise ValueError("GitHub repository integration requires all GitHub App settings")
            from urllib.parse import urlparse

            from cryptography.fernet import Fernet

            assert self.github_token_key is not None
            Fernet(self.github_token_key.get_secret_value().encode())
            target = urlparse(self.github_callback_url)
            if (
                target.scheme not in {"https", "http"}
                or not target.hostname
                or target.username
                or target.query
                or target.fragment
                or (target.scheme == "http" and target.hostname not in {"localhost", "127.0.0.1"})
            ):
                raise ValueError("GitHub callback requires HTTPS except on loopback")
        return self

    @model_validator(mode="after")
    def validate_hosted_auth(self) -> Settings:
        if self.deployment_mode == "hosted":
            from urllib.parse import urlparse

            url = urlparse(self.supabase_url or "")
            if (
                url.scheme != "https"
                or not url.hostname
                or url.username
                or url.query
                or url.fragment
            ):
                raise ValueError("Hosted mode requires an HTTPS Supabase project URL")
            if not self.supabase_publishable_key:
                raise ValueError("Hosted mode requires a Supabase publishable key")
            if not self.auth_cookie_secure:
                raise ValueError("Hosted authentication requires secure cookies")
            for address in (self.auth_callback_url, self.web_app_url):
                target = urlparse(address)
                if (
                    target.scheme not in {"https", "http"}
                    or not target.hostname
                    or target.username
                    or target.query
                    or target.fragment
                    or (
                        target.scheme == "http"
                        and target.hostname not in {"localhost", "127.0.0.1"}
                    )
                ):
                    raise ValueError("Auth URLs require HTTPS except on loopback")
        return self

    runtime_cookie_secure: bool = False
    runtime_credential_backend: Literal["keyring", "encrypted_database"] = "keyring"
    runtime_provider_token_key: SecretStr | None = None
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

    gemini_api_key: str | None = Field(default=None, validation_alias="GEMINI_API_KEY")
    gemini_model: str = "gemini-3.8-flash"
    planning_provider: Literal[
        "gemini", "chatgpt", "gemini_subscription", "claude_subscription", "workspace"
    ] = "gemini"
    planning_account_id: UUID | None = None
    planning_workspace_id: UUID | None = None
    assistant_workspace_ids: frozenset[UUID] = frozenset()
    planning_model: str | None = Field(default=None, min_length=1, max_length=200)
    team_builds_enabled: bool = False
    team_execution_enabled: bool = False
    execution_backend: Literal["vercel", "local_docker"] = "vercel"
    execution_vercel_token: SecretStr | None = None
    execution_vercel_team_id: str | None = None
    execution_vercel_project_id: str | None = None

    @property
    def chat_workspaces(self) -> frozenset[UUID]:
        if not self.team_builds_enabled or not self.planning_workspace_id:
            return frozenset()
        return self.assistant_workspace_ids.union({self.planning_workspace_id})

    @model_validator(mode="after")
    def validate_planning_provider(self) -> Settings:
        if self.planning_provider == "workspace":
            if (
                self.runtime_credential_backend != "encrypted_database"
                or self.runtime_provider_token_key is None
            ):
                raise ValueError(
                    "Workspace planning requires a protected database credential vault"
                )
            if self.planning_account_id is not None or self.planning_model is not None:
                raise ValueError("Workspace planning uses role assignments, not operator accounts")
        if self.team_execution_enabled and not self.planning_workspace_id:
            raise ValueError("Team execution requires an authorized workspace")
        if (
            self.team_execution_enabled
            and self.execution_backend == "vercel"
            and not all(
                (
                    self.execution_vercel_token,
                    self.execution_vercel_team_id,
                    self.execution_vercel_project_id,
                )
            )
        ):
            raise ValueError("Vercel execution requires server-side Vercel configuration")
        if self.team_builds_enabled and self.planning_provider == "gemini":
            raise ValueError(
                "Team change generation requires an explicitly scoped subscription provider"
            )
        if self.planning_provider in {
            "chatgpt",
            "gemini_subscription",
            "claude_subscription",
        } and not all((self.planning_account_id, self.planning_workspace_id, self.planning_model)):
            raise ValueError(
                "Subscription planning requires an explicit account, workspace, and model"
            )
        return self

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
