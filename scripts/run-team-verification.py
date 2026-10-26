from pathlib import Path

from dotenv import load_dotenv


def main() -> None:
    path = Path(__file__).resolve().parents[1] / ".env.team.local"
    if not path.is_file():
        raise SystemExit("Configure .env.team.local first")
    load_dotenv(path, override=True)
    from daftar_worker.verification_worker import main as run

    run()


if __name__ == "__main__":
    main()
