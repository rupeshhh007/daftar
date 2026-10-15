from __future__ import annotations

import argparse
import uuid

from daftar_api.db import SessionLocal
from daftar_api.repositories import approve_repository


def main() -> None:
    parser = argparse.ArgumentParser(description="Daftar local runtime administration")
    subparsers = parser.add_subparsers(dest="command", required=True)
    approve = subparsers.add_parser(
        "approve-repository", help="Locally approve an already registered repository for writes"
    )
    approve.add_argument("repository_id", type=uuid.UUID)
    args = parser.parse_args()
    if args.command == "approve-repository":
        with SessionLocal() as db, db.begin():
            repository = approve_repository(db, args.repository_id)
            print(f"Approved {repository.canonical_path} for isolated workspace writes")


if __name__ == "__main__":
    main()
