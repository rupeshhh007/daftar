"""Opt-in real Chromium fixture; never writes mission or agent activity records."""

from __future__ import annotations

import json
import os
import uuid

import pytest
from daftar_api.browser_checks import BrowserProbeRequest
from daftar_worker.browser_verification import BROWSER_INSTALL, audit_source, validate_interactions
from daftar_worker.docker_executor import DockerExecutor


@pytest.mark.integration
@pytest.mark.skipif(
    os.getenv("DAFTAR_RUN_BROWSER_FIXTURE") != "1",
    reason="Opt-in isolated Docker/Chromium fixture with npm dependency download",
)
def test_real_keyboard_probes_reject_wrong_names_hidden_tab_targets_and_ambiguous_elements() -> (
    None
):
    executor = DockerExecutor()
    session = executor.create(uuid.uuid4())
    try:
        install = executor.launch(session, BROWSER_INSTALL)
        assert executor.wait(session, install, lambda: False) == 0
        executor.network(session, dependencies=False)
        html = """<!doctype html><html lang="en"><head><meta name="viewport"
        content="width=device-width,initial-scale=1"><title>Browser probe fixture</title>
        <style>a:focus-visible{outline:3px solid blue}</style></head><body>
        <a id="email" href="mailto:fixture@example.invalid">Email</a>
        <a id="untabbable" tabindex="-1" href="#">Hidden</a>
        <a id="wrong-name" aria-label="Other" href="#">Expected</a>
        <a class="duplicate" href="#">Duplicate</a><a class="duplicate" href="#">Duplicate</a>
        </body></html>"""
        server = (
            'import http from "node:http"; http.createServer((req,res)=>{'
            'res.writeHead(200,{"Content-Type":"text/html"});res.end('
            + json.dumps(html)
            + ')}).listen(3000,"127.0.0.1");'
        )
        executor.upload(session, {"server.mjs": server.encode()})
        task = uuid.uuid4()
        probes = [
            BrowserProbeRequest(
                id=str(index),
                task_id=task,
                criterion_index=index,
                selector=selector,
                role="link",
                name=name,
                kind="keyboard",
                viewport="Mobile",
                theme="dark",
            )
            for index, (selector, name) in enumerate(
                [
                    ("#email", "Email"),
                    ("#untabbable", "Hidden"),
                    ("#wrong-name", "Expected"),
                    (".duplicate", "Duplicate"),
                ]
            )
        ]
        for selected, expected_exit in [(probes, 1), (probes[:1], 0)]:
            executor.upload(
                session,
                {"audit.mjs": audit_source(["node", "server.mjs"], selected)},
                cwd="/tmp/daftar-browser",
            )
            command = executor.launch(session, ["node", "/tmp/daftar-browser/audit.mjs"])
            assert executor.wait(session, command, lambda: False) == expected_exit
            results = validate_interactions(
                executor.read_file(session, "interactions.json", limit=64000), selected
            )
            assert results[0]["status"] == "PASSED"
            assert results[0]["forward_tabs"] == 1 and results[0]["reverse_tabs"] == 1
            assert "3px" in str(results[0]["focus_outline"])
            assert all(row["status"] == "FAILED" for row in results[1:])
    finally:
        executor.stop(session)
