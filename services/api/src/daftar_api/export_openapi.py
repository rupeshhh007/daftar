from __future__ import annotations

import json
from pathlib import Path

from daftar_api.main import app


def main() -> None:
    repository_root = Path(__file__).resolve().parents[4]
    output = repository_root / "packages" / "contracts" / "openapi.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(output)


if __name__ == "__main__":
    main()
