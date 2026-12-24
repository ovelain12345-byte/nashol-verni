"""Локальный PostgreSQL для разработки (на базе бинарников из пакета pgserver).

Скрипт управляет отдельным кластером PostgreSQL (по умолчанию в профиле
пользователя, на Windows — %LOCALAPPDATA%\\nashol-verni\\pgdata):
    python scripts/pg_dev.py start    # инициализировать (если нужно) и запустить
    python scripts/pg_dev.py stop     # остановить
    python scripts/pg_dev.py status   # проверить состояние
    python scripts/pg_dev.py psql     # открыть psql к базе проекта

Параметры подключения берутся из backend/.env (POSTGRES_*).
Это удобно для локальной разработки; в продакшене используется обычный
PostgreSQL-сервер, а Django подключается к нему через те же переменные .env.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")

try:
    import pgserver
except ImportError:  # pragma: no cover
    print("Не установлен пакет pgserver. Выполните: pip install -r requirements-dev.txt")
    raise SystemExit(1)


def default_pgdata() -> Path:
    """Путь к данным PostgreSQL.

    На Windows бинарники PostgreSQL не понимают кириллицу в пути к кластеру
    (путь проекта «Нашёл верни» содержит кириллицу), поэтому по умолчанию
    используем ASCII-путь в профиле пользователя. Можно переопределить
    переменной PGDATA_DIR в backend/.env.
    """
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home())
        return base / "nashol-verni" / "pgdata"
    return BACKEND_DIR / ".pgdata"


def _is_ascii_path(path: Path) -> bool:
    return all(ord(ch) < 128 for ch in str(path))


def resolve_pginstall() -> Path:
    """Папка с бинарниками PostgreSQL (pginstall) в ASCII-пути.

    Если пакет pgserver установлен в путь с кириллицей (например, .venv внутри
    папки «Нашёл верни»), initdb на Windows падает. В этом случае копируем
    pginstall в ASCII-папку рядом с кластером.
    """
    src = Path(pgserver.__file__).resolve().parent / "pginstall"
    if os.name != "nt" or _is_ascii_path(src):
        return src
    dst = default_pgdata().parent / "pginstall"
    marker = dst / "bin" / "initdb.exe"
    if not marker.exists():
        print(f"Копирование бинарников PostgreSQL в ASCII-путь {dst} ...")
        shutil.copytree(src, dst, dirs_exist_ok=True)
    return dst


BIN_DIR = resolve_pginstall() / "bin"
INITDB = BIN_DIR / ("initdb.exe" if os.name == "nt" else "initdb")
PG_CTL = BIN_DIR / ("pg_ctl.exe" if os.name == "nt" else "pg_ctl")
PSQL = BIN_DIR / ("psql.exe" if os.name == "nt" else "psql")


def load_config() -> dict:
    load_dotenv(BACKEND_DIR / ".env", override=True)
    return {
        "db": os.getenv("POSTGRES_DB", "nashol_verni"),
        "user": os.getenv("POSTGRES_USER", "nashol"),
        "password": os.getenv("POSTGRES_PASSWORD", "nashol"),
        "host": os.getenv("POSTGRES_HOST", "127.0.0.1"),
        "port": int(os.getenv("POSTGRES_PORT", "5433")),
        "superuser": os.getenv("POSTGRES_SUPERUSER", "postgres"),
        "superpassword": os.getenv("POSTGRES_SUPERUSER_PASSWORD", "postgres"),
        "pgdata": Path(os.getenv("PGDATA_DIR") or default_pgdata()).expanduser().resolve(),
    }


PGDATA: Path = Path(os.getenv("PGDATA_DIR") or default_pgdata()).expanduser().resolve()
LOGFILE: Path = PGDATA.parent / "postgres.log"


def run(cmd, **kwargs):
    return subprocess.run(cmd, check=True, **kwargs)


def is_running() -> bool:
    if not (PGDATA / "PG_VERSION").exists():
        return False
    result = subprocess.run([str(PG_CTL), "status", "-D", str(PGDATA)], capture_output=True, text=True)
    return result.returncode == 0


def init_cluster(cfg: dict) -> None:
    if (PGDATA / "PG_VERSION").exists():
        return
    print(f"Инициализация кластера PostgreSQL в {PGDATA} ...")
    PGDATA.parent.mkdir(parents=True, exist_ok=True)
    PGDATA.mkdir(parents=True, exist_ok=True)
    pwfile = PGDATA.parent / ".pgpass-init"
    pwfile.write_text(cfg["superpassword"], encoding="utf-8")
    try:
        run(
            [
                str(INITDB),
                "-D", str(PGDATA),
                "-U", cfg["superuser"],
                "--encoding=UTF8",
                "--locale=C",
                "--auth-local=trust",
                "--auth-host=scram-sha-256",
                f"--pwfile={pwfile}",
            ],
            capture_output=True,
            text=True,
        )
    finally:
        pwfile.unlink(missing_ok=True)

    conf = PGDATA / "postgresql.conf"
    with conf.open("a", encoding="utf-8") as fh:
        fh.write(
            "\n# --- добавлено pg_dev.py ---\n"
            f"listen_addresses = '{cfg['host']}'\n"
            f"port = {cfg['port']}\n"
        )
    print("Кластер создан.")


def start_server(cfg: dict) -> None:
    init_cluster(cfg)
    if is_running():
        print("PostgreSQL уже запущен.")
        return
    print("Запуск PostgreSQL ...")
    result = subprocess.run(
        [
            str(PG_CTL), "start",
            "-D", str(PGDATA),
            "-l", str(LOGFILE),
            "-w", "-t", "30",
        ],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if result.returncode != 0:
        if LOGFILE.exists():
            print(LOGFILE.read_text(encoding="utf-8", errors="replace")[-1500:])
        raise SystemExit(f"Не удалось запустить PostgreSQL (см. {LOGFILE})")

    # Дождаться готовности
    for _ in range(30):
        ready = subprocess.run(
            [str(PSQL), "-h", cfg["host"], "-p", str(cfg["port"]), "-U", cfg["superuser"],
             "-d", "postgres", "-tAc", "SELECT 1"],
            env={**os.environ, "PGPASSWORD": cfg["superpassword"]},
            capture_output=True, text=True,
        )
        if ready.returncode == 0:
            break
        time.sleep(0.5)
    else:
        raise SystemExit(f"PostgreSQL не ответил на запрос (см. {LOGFILE})")

    ensure_role_and_db(cfg)
    print(
        f"PostgreSQL запущен: {cfg['host']}:{cfg['port']}, "
        f"БД «{cfg['db']}», пользователь «{cfg['user']}»."
    )


def ensure_role_and_db(cfg: dict) -> None:
    env = {**os.environ, "PGPASSWORD": cfg["superpassword"]}
    base = [str(PSQL), "-h", cfg["host"], "-p", str(cfg["port"]), "-U", cfg["superuser"], "-d", "postgres", "-v", "ON_ERROR_STOP=1"]

    role_exists = subprocess.run(
        base + ["-tAc", f"SELECT 1 FROM pg_roles WHERE rolname = '{cfg['user'].replace(chr(39), chr(39) * 2)}'"],
        env=env, capture_output=True, text=True,
    ).stdout.strip() == "1"
    if not role_exists:
        run(
            base + ["-c", f"CREATE ROLE \"{cfg['user']}\" LOGIN PASSWORD '{cfg['password']}' CREATEDB"],
            env=env,
        )
        print(f"Создана роль «{cfg['user']}».")
    else:
        # Пароль мог измениться в .env — синхронизируем
        run(
            base + ["-c", f"ALTER ROLE \"{cfg['user']}\" WITH PASSWORD '{cfg['password']}' CREATEDB"],
            env=env,
        )

    db_exists = subprocess.run(
        base + ["-tAc", f"SELECT 1 FROM pg_database WHERE datname = '{cfg['db']}'"],
        env=env, capture_output=True, text=True,
    ).stdout.strip() == "1"
    if not db_exists:
        run(
            base + ["-c", f"CREATE DATABASE \"{cfg['db']}\" OWNER \"{cfg['user']}\" ENCODING 'UTF8'"],
            env=env,
        )
        print(f"Создана база данных «{cfg['db']}».")


def stop_server(cfg: dict) -> None:
    if not (PGDATA / "PG_VERSION").exists():
        print("Кластер ещё не инициализирован.")
        return
    result = subprocess.run(
        [str(PG_CTL), "stop", "-D", str(PGDATA), "-m", "fast", "-w"],
        capture_output=True, text=True,
    )
    if result.returncode == 0:
        print("PostgreSQL остановлен.")
    else:
        print(result.stdout or result.stderr)


def main() -> None:
    global PGDATA, LOGFILE
    cfg = load_config()
    PGDATA = cfg["pgdata"]
    LOGFILE = PGDATA.parent / "postgres.log"
    command = sys.argv[1] if len(sys.argv) > 1 else "status"

    if command == "start":
        start_server(cfg)
    elif command == "stop":
        stop_server(cfg)
    elif command == "status":
        if is_running():
            print(
                f"PostgreSQL запущен: {cfg['host']}:{cfg['port']}, "
                f"БД «{cfg['db']}», пользователь «{cfg['user']}»."
            )
        else:
            print("PostgreSQL не запущен.")
    elif command == "psql":
        if not is_running():
            raise SystemExit("PostgreSQL не запущен. Сначала выполните: python scripts/pg_dev.py start")
        os.environ["PGPASSWORD"] = cfg["password"]
        os.execv(str(PSQL), [str(PSQL), "-h", cfg["host"], "-p", str(cfg["port"]), "-U", cfg["user"], "-d", cfg["db"]])
    else:
        print("Команды: start | stop | status | psql")


if __name__ == "__main__":
    main()
