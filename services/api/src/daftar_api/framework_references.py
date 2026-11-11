"""The bounded installed-reference convention supported by source generation."""

from __future__ import annotations

import hashlib
from typing import Any

GUIDE_ROOT = "node_modules/next/dist/docs/"
NEXT_GUIDES = (
    "01-app/01-getting-started/01-installation.md",
    "01-app/01-getting-started/03-layouts-and-pages.md",
    "01-app/03-api-reference/05-config/03-eslint.md",
)


def missing_required_guides(reads: list[dict[str, Any]], commit: str | None) -> bool:
    required = any(
        read.get("path") == "AGENTS.md"
        and isinstance(read.get("content"), str)
        and GUIDE_ROOT in read["content"]
        for read in reads
    )
    if not required:
        return False
    supplied = {
        read.get("path")
        for read in reads
        if read.get("kind") == "installed_dependency"
        and read.get("package") == "next"
        and read.get("package_version")
        and read.get("commit") == commit
        and read.get("inspection_exit_code") == 0
        and read.get("inspection_command_id")
        and read.get("read_before_generation_at")
        and isinstance(read.get("content"), str)
        and read.get("sha256") == hashlib.sha256(read["content"].encode()).hexdigest()
    }
    return not {GUIDE_ROOT + path for path in NEXT_GUIDES}.issubset(supplied)
