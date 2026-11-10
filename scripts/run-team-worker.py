"""Start the team planning worker with the same ignored configuration as the team API."""

from pathlib import Path

from dotenv import load_dotenv


def main() -> None:
    source = Path(__file__).resolve().parents[1] / ".env.team.local"
    if not source.is_file():
        raise SystemExit("Configure .env.team.local before starting the team worker")
    # Load before importing any database/provider module that caches settings.
    load_dotenv(source, override=True)
    from daftar_worker.cli import main as run_worker

    run_worker()


if __name__ == "__main__":
    main()
