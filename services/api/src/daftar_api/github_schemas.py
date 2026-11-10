from __future__ import annotations

import uuid
from typing import Annotated, Literal

from pydantic import AfterValidator, Field, StringConstraints

from daftar_api.schemas import ApiModel


def valid_repo_name(value: str) -> str:
    if value.split("/")[1] in {".", ".."}:
        raise ValueError("Invalid repository name")
    return value


RepoName = Annotated[
    str,
    StringConstraints(pattern=r"^[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$", max_length=240),
    AfterValidator(valid_repo_name),
]


class GitHubStatus(ApiModel):
    configured: bool
    connected: bool
    login: str | None = None
    install_url: str | None = None


class GitHubConnect(ApiModel):
    project_id: uuid.UUID | None = None


class GitHubAuthorization(ApiModel):
    authorization_url: str


class GitHubInstallation(ApiModel):
    id: int
    account: str


class GitHubInstallations(ApiModel):
    items: list[GitHubInstallation]
    next_page: int | None = None


class GitHubRepository(ApiModel):
    id: int
    full_name: RepoName
    default_branch: str
    private: bool


class GitHubRepositories(ApiModel):
    items: list[GitHubRepository]
    next_page: int | None = None


class RepositoryBind(ApiModel):
    installation_id: int = Field(gt=0)
    repository_id: int = Field(gt=0)
    full_name: RepoName


class RepositoryLink(ApiModel):
    installation_id: int
    repository_id: int
    full_name: str
    default_branch: str


class ProjectRepositoryStatus(ApiModel):
    repository: RepositoryLink | None = None


class GitHubBranch(ApiModel):
    name: str
    sha: str
    protected: bool


class GitHubBranches(ApiModel):
    items: list[GitHubBranch]
    next_page: int | None = None


class RepositoryEntry(ApiModel):
    name: str
    path: str
    type: Literal["file", "dir", "symlink", "submodule"]
    size: int


class RepositoryContent(ApiModel):
    path: str
    commit_sha: str
    type: Literal["file", "dir", "symlink", "submodule"]
    entries: list[RepositoryEntry] = Field(default_factory=list)
    text: str | None = None
    unavailable: str | None = None
    directory_limit_reached: bool = False
