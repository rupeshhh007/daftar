"""Cloud credential storage tests use disposable, non-secret fixture tokens."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from cryptography.fernet import Fernet
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import ProviderCredentialBlob
from daftar_api.oauth import CredentialRecord
from daftar_api.provider_credentials import EncryptedDatabaseCredentialStore


def test_vault_encrypts_records_binds_account_and_fails_closed_on_wrong_key() -> None:
    key = Fernet.generate_key().decode()
    store = EncryptedDatabaseCredentialStore(key)
    account, swapped = uuid.uuid4(), uuid.uuid4()
    record = CredentialRecord(
        issuer="https://auth.openai.com",
        subject="fixture",
        client_id="fixture-client",
        ext_agent_host_id="fixture-host",
        id_token="fixture-id-token",
        access_token="fixture-access-token",
        refresh_token="fixture-refresh-token",
        expires_at=datetime.now(UTC) + timedelta(hours=1),
        scopes=["fixture-scope"],
    )
    try:
        assert store.get(account) is None
        store.set(account, record)
        assert store.get(account) == record
        with SessionLocal() as db, db.begin():
            row = db.get(ProviderCredentialBlob, account)
            assert row and "fixture-refresh-token" not in row.ciphertext
            db.add(ProviderCredentialBlob(account_id=swapped, ciphertext=row.ciphertext))
        with pytest.raises(ApiError) as mismatch:
            store.get(swapped)
        assert mismatch.value.code == "SECURE_STORAGE_UNAVAILABLE"
        other = EncryptedDatabaseCredentialStore(Fernet.generate_key().decode())
        with pytest.raises(ApiError) as wrong_key:
            other.get(account)
        assert "fixture-refresh-token" not in str(wrong_key.value)
        store.set(account, record.model_copy(update={"access_token": "fixture-updated-token"}))
        saved = store.get(account)
        assert saved and saved.access_token == "fixture-updated-token"
    finally:
        store.delete(account)
        store.delete(swapped)
    assert store.get(account) is None
