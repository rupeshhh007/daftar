from __future__ import annotations

import argparse
import logging

from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from langgraph.checkpoint.postgres import PostgresSaver

from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
from daftar_worker.provider import GeminiPlanningProvider, PlanningProvider
from daftar_worker.worker import (
    PlanningWorker,
    checkpoint_database_url,
    install_signal_handlers,
    typed_session_factory,
)


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description="Daftar durable planning worker")
    result.add_argument("--once", action="store_true", help="Claim at most one available job")
    result.add_argument(
        "--setup-checkpoints",
        action="store_true",
        help="Create or upgrade the official LangGraph checkpoint tables and exit",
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
    checkpoint_url = checkpoint_database_url(settings.database_url)
    with PostgresSaver.from_conn_string(checkpoint_url) as checkpointer:
        if args.setup_checkpoints:
            checkpointer.setup()
            logging.getLogger(__name__).info("LangGraph checkpoint schema is ready")
            return
        provider: PlanningProvider = (
            ChatGPTPlanningProvider(settings)
            if settings.planning_provider == "chatgpt"
            else GeminiPlanningProvider(settings)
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
