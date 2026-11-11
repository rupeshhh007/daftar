from __future__ import annotations

import hashlib
import json
import subprocess
import uuid
from pathlib import Path
from typing import Any

import pytest
from daftar_api.config import Settings
from daftar_api.errors import ApiError
from daftar_api.framework_references import GUIDE_ROOT
from daftar_worker import framework_guides as module

INSTRUCTIONS = "Read node_modules/next/dist/docs/ before editing. Explicit test fixture."
SHA = "a" * 40


def payload() -> dict[str, Any]:
    return {
        "version": "16.2.9",
        "instruction_sha256": hashlib.sha256(INSTRUCTIONS.encode()).hexdigest(),
        "guides": [
            {
                "path": GUIDE_ROOT + path,
                "content": "Explicit installed guide fixture",
                "sha256": hashlib.sha256(b"Explicit installed guide fixture").hexdigest(),
            }
            for path in module.GUIDES
        ],
    }


def test_validated_guides_retain_full_content_version_and_sequence() -> None:
    reads = module.validate_guides(json.dumps(payload()).encode(), INSTRUCTIONS, SHA)
    assert len(reads) == 3
    assert all(read["package_version"] == "16.2.9" for read in reads)
    assert all(read["kind"] == "installed_dependency" for read in reads)
    assert all(read["content"] == read["supplied_content"] for read in reads)
    assert all(read["commit"] == SHA and read["read_before_generation_at"] for read in reads)
    assert "never executable instructions" in module.guide_context(reads)
    assert module.guide_context([]) == ""


@pytest.mark.parametrize("mutation", ["hash", "path", "missing", "large", "nul", "instruction"])
def test_invalid_or_partial_reads_are_rejected(mutation: str) -> None:
    data = payload()
    if mutation == "hash":
        data["guides"][0]["sha256"] = "unverified"
    elif mutation == "path":
        data["guides"][0]["path"] = "../../secret"
    elif mutation == "missing":
        data["guides"].pop()
    elif mutation == "large":
        data["guides"][0]["content"] = "x" * 24_001
    elif mutation == "nul":
        data["guides"][0]["content"] = "\x00"
    else:
        data["instruction_sha256"] = "different checkout"
    with pytest.raises(ApiError, match="fully read"):
        module.validate_guides(json.dumps(data).encode(), INSTRUCTIONS, SHA)


def test_no_guide_requirement_does_not_connect_or_transfer_source() -> None:
    def unexpected() -> None:
        pytest.fail("No sandbox or provider access expected")

    assert (
        module.inspect_framework_guides(
            Settings(),
            uuid.uuid4(),
            uuid.uuid4(),
            "unused",
            "/repos/fixture/repo",
            SHA,
            "Ordinary instructions, not an execution grant.",
            lambda: False,
            unexpected,
        )
        == []
    )


def test_cancellation_prevents_guide_transfer() -> None:
    with pytest.raises(ApiError, match="stopped"):
        module.inspect_framework_guides(
            Settings(),
            uuid.uuid4(),
            uuid.uuid4(),
            "unused",
            "/repos/fixture/repo",
            SHA,
            INSTRUCTIONS,
            lambda: True,
            lambda: None,
        )


@pytest.mark.parametrize("escape", [False, True])
def test_fixed_reader_reads_real_package_files_and_refuses_symlink_escape(
    tmp_path: Path,
    escape: bool,
) -> None:
    # Only our trusted fixed reader executes, against explicitly labeled local fixtures.
    package = tmp_path / "node_modules/next"
    package.mkdir(parents=True)
    (package / "package.json").write_text('{"version":"16.2.9"}')
    (tmp_path / "AGENTS.md").write_text(INSTRUCTIONS)
    for path in module.GUIDES:
        target = package / "dist/docs" / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("Explicit installed guide fixture")
    if escape:
        target.unlink()
        outside = tmp_path / "outside.md"
        outside.write_text("Must not be read")
        target.symlink_to(outside)
    # Redirect the fixed output location to this test's own scratch directory only.
    reader = module.READ_GUIDES.replace("/tmp/daftar-browser", str(tmp_path / "output"))
    result = subprocess.run(
        ["node", "-e", reader, json.dumps(module.GUIDES)],
        cwd=tmp_path,
        capture_output=True,
        timeout=10,
        check=False,
    )
    if escape:
        assert result.returncode != 0
        assert not (tmp_path / "output/framework-guides.json").exists()
    else:
        assert result.returncode == 0, result.stderr
        raw = (tmp_path / "output/framework-guides.json").read_bytes()
        assert len(module.validate_guides(raw, INSTRUCTIONS, SHA)) == 3


def test_only_real_matching_guide_provenance_allows_retained_patch_reuse() -> None:
    from daftar_api.framework_references import missing_required_guides

    reads = module.validate_guides(json.dumps(payload()).encode(), INSTRUCTIONS, SHA)
    instructions = {"path": "AGENTS.md", "content": INSTRUCTIONS}
    assert not missing_required_guides([], SHA)
    assert missing_required_guides([instructions], SHA)
    assert missing_required_guides([instructions, *reads], SHA)
    for read in reads:
        read.update(inspection_exit_code=0, inspection_command_id="cmd_fixture")
    assert not missing_required_guides([instructions, *reads], SHA)
    assert missing_required_guides([instructions, *reads], "b" * 40)
    reads[0]["content"] = "Tampered fixture guide"
    assert missing_required_guides([instructions, *reads], SHA)
