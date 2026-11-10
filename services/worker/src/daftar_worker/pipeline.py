"""Run a scoped execution pipeline in one process on a small hosted instance."""

from __future__ import annotations

import logging
import signal
import threading
from collections.abc import Callable, Sequence

logger = logging.getLogger(__name__)


def run_cycle(stages: Sequence[Callable[[], bool]], stop: threading.Event) -> bool:
    worked = False
    for stage in stages:
        if stop.is_set():
            break
        # Do not short-circuit: each queue gets a chance even if an earlier one worked.
        worked = stage() or worked
    return worked


def main() -> None:
    from daftar_api.config import get_settings
    from daftar_api.db import SessionLocal
    from langgraph.checkpoint.postgres import PostgresSaver

    from daftar_worker.assistant_worker import AssistantWorker
    from daftar_worker.autopilot_worker import AutopilotCoordinator
    from daftar_worker.provider_factory import planning_provider
    from daftar_worker.publication_worker import PublicationWorker
    from daftar_worker.review_worker import ReviewWorker
    from daftar_worker.team_build_worker import TeamBuildWorker
    from daftar_worker.verification_worker import VerificationWorker
    from daftar_worker.worker import PlanningWorker, checkpoint_database_url, typed_session_factory

    settings = get_settings()
    if not settings.planning_workspace_id or not settings.team_builds_enabled:
        raise RuntimeError("Choose the execution workspace and enable team builds")
    stop = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    logging.basicConfig(level=settings.log_level)
    source = TeamBuildWorker()
    source.stop = stop
    reviewer = ReviewWorker(stop)
    verifier = VerificationWorker() if settings.team_execution_enabled else None
    if verifier:
        verifier.stop = stop
        verifier.coordinator_enabled = True
    coordinator = AutopilotCoordinator(settings.planning_workspace_id) if verifier else None
    publisher = (
        PublicationWorker(settings.planning_workspace_id, presence=source.presence)
        if verifier
        else None
    )

    def heartbeat() -> None:
        while not stop.is_set():
            try:
                source.presence()
                if verifier:
                    verifier.presence()
            except Exception:
                logger.warning("Pipeline presence unavailable; clients will see stale capacity")
            stop.wait(5)

    presence = threading.Thread(target=heartbeat, daemon=True)
    assistant = threading.Thread(target=AssistantWorker(stop).run, daemon=True)
    presence.start()
    assistant.start()
    try:
        with PostgresSaver.from_conn_string(
            checkpoint_database_url(settings.database_url)
        ) as saver:
            planner = PlanningWorker(
                typed_session_factory(SessionLocal),
                None if settings.planning_provider == "workspace" else planning_provider(settings),
                saver,
                settings,
            )
            planner.stop_requested = stop
            stages = [planner.run_once, source.run_once]
            if verifier:
                stages.append(verifier.run_once)
            stages.append(reviewer.run_once)
            if publisher:
                stages.append(publisher.run_once)
            while not stop.is_set():
                try:
                    if not assistant.is_alive() or not presence.is_alive():
                        raise RuntimeError("A requested pipeline service stopped")
                    if coordinator:
                        coordinator.tick()
                    if not run_cycle(stages, stop):
                        stop.wait(settings.worker_poll_seconds)
                except RuntimeError:
                    raise
                except Exception:
                    logger.error(
                        "Pipeline queue unavailable; retrying without replaying side effects"
                    )
                    stop.wait(5)
    finally:
        stop.set()
        presence.join(timeout=6)
        assistant.join(timeout=6)


if __name__ == "__main__":
    main()
