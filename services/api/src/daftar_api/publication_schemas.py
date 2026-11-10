from __future__ import annotations

import uuid
from typing import Literal

from pydantic import Field

from daftar_api.schemas import ApiModel


class PublicationCreate(ApiModel):
    approval_digest: str = Field(pattern=r"^[a-f0-9]{64}$")
    patch_digest: str = Field(pattern=r"^[a-f0-9]{64}$")
    verification_id: uuid.UUID
    publish_approved: Literal[True]


class PublicationResponse(ApiModel):
    id: uuid.UUID
    build_id: uuid.UUID
    state: Literal["QUEUED", "RUNNING", "PUBLISHED", "NEEDS_INPUT"]
    phase: str
    branch: str
    title: str
    body: str
    patch_digest: str
    approval_digest: str
    pr_url: str | None


class PublicationPreview(ApiModel):
    repository: str
    base_commit: str
    base_branch: str
    branch: str
    title: str
    body: str
    patch_digest: str
    approval_digest: str
    verification_id: uuid.UUID


class PublicationStatus(ApiModel):
    latest: PublicationResponse | None
    preview: PublicationPreview | None
    writable: bool
    reason: str | None
