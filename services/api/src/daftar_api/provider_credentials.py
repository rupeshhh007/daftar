"""Explicit cloud vault. Never imports/migrates the operator's OS credentials."""

from __future__ import annotations

import json
import uuid
from typing import TYPE_CHECKING

from cryptography.fernet import Fernet, InvalidToken
from pydantic import ValidationError
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import ProviderCredentialBlob

if TYPE_CHECKING:
    from daftar_api.oauth import CredentialRecord


class EncryptedDatabaseCredentialStore:
    def __init__(self, key: str, sessions: sessionmaker[Session] = SessionLocal) -> None:
        try:
            self.cipher = Fernet(key.encode())
        except (ValueError, TypeError):
            raise ApiError(
                503, "SECURE_STORAGE_UNAVAILABLE", "Configure a valid provider vault key"
            ) from None
        self.sessions = sessions

    def get(self, account_id: uuid.UUID) -> CredentialRecord | None:
        from daftar_api.oauth import CredentialRecord

        with self.sessions() as db:
            row = db.get(ProviderCredentialBlob, account_id)
            if row is None:
                return None
            try:
                payload = json.loads(self.cipher.decrypt(row.ciphertext.encode()))
                if not isinstance(payload, dict) or payload.get("account_id") != str(account_id):
                    raise ValueError
                return CredentialRecord.model_validate(payload["credential"])
            except (InvalidToken, ValidationError, ValueError, TypeError, KeyError):
                raise ApiError(
                    503, "SECURE_STORAGE_UNAVAILABLE", "Provider credentials could not be decrypted"
                ) from None

    def set(self, account_id: uuid.UUID, record: CredentialRecord) -> None:
        with self.sessions() as db, db.begin():
            self.set_in_transaction(db, account_id, record)

    def set_in_transaction(
        self, db: Session, account_id: uuid.UUID, record: CredentialRecord
    ) -> None:
        payload = json.dumps(
            {"account_id": str(account_id), "credential": record.model_dump(mode="json")}
        ).encode()
        encrypted = self.cipher.encrypt(payload).decode()
        statement = insert(ProviderCredentialBlob).values(
            account_id=account_id, ciphertext=encrypted
        )
        db.execute(
            statement.on_conflict_do_update(
                index_elements=[ProviderCredentialBlob.account_id],
                set_={"ciphertext": encrypted},
            )
        )

    def delete(self, account_id: uuid.UUID) -> None:
        with self.sessions() as db, db.begin():
            row = db.get(ProviderCredentialBlob, account_id)
            if row:
                db.delete(row)
