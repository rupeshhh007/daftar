from __future__ import annotations

import uuid
from collections.abc import Generator

import pytest
from daftar_api.config import get_settings
from daftar_api.db import engine as app_engine
from daftar_api.domain import AgentRole
from daftar_api.models import LOCAL_WORKSPACE_ID, Agent, Project
from daftar_worker.worker import checkpoint_database_url
from langgraph.checkpoint.postgres import PostgresSaver
from sqlalchemy import delete
from sqlalchemy.orm import Session


@pytest.fixture
def checkpointer() -> Generator[PostgresSaver, None, None]:
    checkpoint_url = checkpoint_database_url(get_settings().database_url)
    with PostgresSaver.from_conn_string(checkpoint_url) as saver:
        saver.setup()
        yield saver


@pytest.fixture
def committed_project_id() -> Generator[uuid.UUID, None, None]:
    project_id = uuid.uuid4()
    with Session(app_engine) as session, session.begin():
        project = Project(
            id=project_id,
            workspace_id=LOCAL_WORKSPACE_ID,
            name=f"Worker Test {project_id}",
        )
        project.agents.extend(
            [
                Agent(role=AgentRole.MANAGER.value, display_name="Manager", enabled=True),
                Agent(
                    role=AgentRole.PRODUCT_MANAGER.value,
                    display_name="Product Manager",
                    enabled=True,
                ),
            ]
        )
        session.add(project)
    try:
        yield project_id
    finally:
        with Session(app_engine) as session, session.begin():
            session.execute(delete(Project).where(Project.id == project_id))
