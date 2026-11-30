from __future__ import annotations

import argparse
import json
import logging

from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.job_queue import planning_queue_status

from daftar_worker.provider_factory import planning_provider
from daftar_worker.worker import (
    PlanningWorker,
    install_signal_handlers,
    planning_checkpointer,
    typed_session_factory,
)


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description="Daftar durable planning worker")
    mode = result.add_mutually_exclusive_group()
    mode.add_argument("--once", action="store_true", help="Claim at most one available job")
    mode.add_argument(
        "--setup-checkpoints",
        action="store_true",
        help="Create or upgrade the official LangGraph checkpoint tables and exit",
    )
    mode.add_argument(
        "--queue-status", action="store_true", help="Print aggregate planning queue status and exit"
    )
    result.add_argument("--worker-id", help="Stable operational label; a random ID is the default")
    return result


def main() -> None:
    args = parser().parse_args()
    settings = get_settings()
    logging.basicConfig(
        level=settings.log_level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    if args.queue_status:
        with SessionLocal() as db:
            print(json.dumps(planning_queue_status(db), sort_keys=True))
        return
    with planning_checkpointer(settings.database_url) as checkpointer:
        if args.setup_checkpoints:
            checkpointer.setup()
            logging.getLogger(__name__).info("LangGraph checkpoint schema is ready")
            return
        provider = (
            None if settings.planning_provider == "workspace" else planning_provider(settings)
        )
        worker = PlanningWorker(
            typed_session_factory(SessionLocal),
            provider,
            checkpointer,
            settings,
            worker_id=args.worker_id,
        )
        install_signal_handlers(worker)
        if args.once:
            worker.run_once()
        else:
            worker.run_forever()


if __name__ == "__main__":
    main()
