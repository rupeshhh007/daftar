from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from daftar_api.schemas import ApiModel, NonBlankShort

Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=320, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$"
    ),
]


class EmailSignIn(ApiModel):
    email: Email


class SignInDestination(ApiModel):
    return_to: Annotated[
        str, StringConstraints(max_length=200, pattern=r"^/(?:app|join#[A-Za-z0-9_-]{32,100})$")
    ] = "/app"


class SignInRequest(EmailSignIn, SignInDestination):
    pass


class SignInOptions(ApiModel):
    github: bool


class OAuthStart(ApiModel):
    authorization_url: str


class VerifySignIn(EmailSignIn):
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6,8}$")]


class UserResponse(ApiModel):
    id: uuid.UUID
    email: str


class WorkspaceCreate(ApiModel):
    name: NonBlankShort


class WorkspaceResponse(ApiModel):
    id: uuid.UUID
    name: str
    role: Literal["owner", "member"]


class AuthSessionResponse(ApiModel):
    mode: Literal["local", "hosted"]
    user: UserResponse | None = None
    csrf_token: str | None = None
    expires_at: datetime | None = None
    workspaces: list[WorkspaceResponse] = Field(default_factory=list)


class MemberResponse(UserResponse):
    role: Literal["owner", "member"]


class InvitationResponse(ApiModel):
    id: uuid.UUID
    email: str
    expires_at: datetime
    accepted_at: datetime | None
    revoked_at: datetime | None


class InvitationCreated(InvitationResponse):
    token: str


class InvitationPreview(ApiModel):
    workspace_name: str
    expires_at: datetime
    already_member: bool


class InvitationAccept(ApiModel):
    token: Annotated[str, StringConstraints(min_length=32, max_length=100)]


class WorkspaceDetail(ApiModel):
    workspace: WorkspaceResponse
    members: list[MemberResponse]
    invitations: list[InvitationResponse]
