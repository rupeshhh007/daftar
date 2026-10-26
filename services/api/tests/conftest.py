from __future__ import annotations

import uuid
from collections.abc import Generator

import pytest
from daftar_api.config import get_settings
from daftar_api.db import engine as app_engine
from daftar_api.db import get_db
from daftar_api.domain import AgentRole
from daftar_api.main import create_app
from daftar_api.models import LOCAL_WORKSPACE_ID, Agent, Project
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete
from sqlalchemy.orm import Session


@pytest.fixture(scope="session")
def database_engine():  # type: ignore[no-untyped-def]
    engine = create_engine(get_settings().database_url, pool_pre_ping=True)
    yield engine
    engine.dispose()


@pytest.fixture
def db_session(database_engine) -> Generator[Session, None, None]:  # type: ignore[no-untyped-def]
    connection = database_engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    app = create_app()
    connection = db_session.connection()

    def override_db() -> Generator[Session, None, None]:
        with Session(bind=connection, join_transaction_mode="create_savepoint") as request_session:
            yield request_session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def committed_project_id() -> Generator[uuid.UUID, None, None]:
    project_id = uuid.uuid4()
    with Session(app_engine) as session, session.begin():
        project = Project(
            id=project_id,
            workspace_id=LOCAL_WORKSPACE_ID,
            name=f"Concurrent Test {project_id}",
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
