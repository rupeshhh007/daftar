import threading
from unittest.mock import Mock

import pytest
from daftar_worker.hosted import service_commands
from daftar_worker.pipeline import run_cycle


def test_pipeline_polls_every_stage_without_short_circuiting() -> None:
    stages = [Mock(return_value=True), Mock(return_value=False), Mock(return_value=True)]
    assert run_cycle(stages, threading.Event())
    for stage in stages:
        stage.assert_called_once()
    assert not run_cycle([Mock(return_value=False)], threading.Event())


def test_shutdown_stops_later_stages_without_claiming_work() -> None:
    stop = threading.Event()

    def stopping() -> bool:
        stop.set()
        return True

    remaining = Mock()
    assert run_cycle([stopping, remaining], stop)
    remaining.assert_not_called()


def test_stage_failure_is_not_reported_as_success() -> None:
    with pytest.raises(ConnectionError):
        run_cycle([Mock(side_effect=ConnectionError())], threading.Event())
    assert service_commands(["api", "pipeline"], 8000)[1][1][-1] == "daftar_worker.pipeline"
