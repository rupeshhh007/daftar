"""Refuse integration tests against an implicit or ordinary application database."""

from __future__ import annotations

import os

import pytest
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


def pytest_configure() -> None:
    value = os.environ.get("DAFTAR_DATABASE_URL", "")
    try:
        database = make_url(value).database or ""
    except (ArgumentError, ValueError):
        database = ""
    if "test" not in database.lower().split("_"):
        raise pytest.UsageError(
            "Set DAFTAR_DATABASE_URL explicitly to a dedicated test database "
            "whose name includes an underscore-delimited 'test' segment "
            "(for example daftar_test). Tests may commit queue fixtures; "
            "never use a pilot or production database."
        )
