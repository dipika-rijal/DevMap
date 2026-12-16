import os
from pathlib import Path
import sqlite3


def get_default_db_path() -> Path:
    """Return DevMap's SQLite database path inside the app data directory."""
    override = os.getenv("DEVMAP_DB_PATH")
    if override:
        return Path(override).expanduser()

    appdata = os.getenv("APPDATA")
    if appdata:
        return Path(appdata) / "DevMap Codebase Explorer" / "devmap.db"

    return Path.home() / ".devmap" / "devmap.db"


def get_connection(db_path: str | Path | None = None) -> sqlite3.Connection:
    """Open a SQLite connection with foreign keys enabled."""
    target = Path(db_path) if db_path is not None else get_default_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: str | Path | None = None) -> sqlite3.Connection:
    """Create database tables if needed and return an open connection."""
    conn = get_connection(db_path)
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            root_path TEXT NOT NULL UNIQUE,
            total_files INTEGER NOT NULL,
            python_files INTEGER NOT NULL,
            total_lines INTEGER NOT NULL,
            analysed_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS analysis_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            analysed_at TEXT NOT NULL,
            total_files INTEGER NOT NULL,
            total_symbols INTEGER NOT NULL,
            total_relationships INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS files (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            path TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            line_count INTEGER NOT NULL,
            UNIQUE(project_id, path)
        );

        CREATE TABLE IF NOT EXISTS symbols (
            id TEXT NOT NULL,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            qualified_name TEXT NOT NULL,
            type TEXT NOT NULL,
            file TEXT NOT NULL,
            parent_id TEXT,
            start_line INTEGER NOT NULL,
            end_line INTEGER NOT NULL,
            PRIMARY KEY (project_id, id)
        );

        CREATE TABLE IF NOT EXISTS relationships (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_id TEXT NOT NULL,
            target_id TEXT,
            target_name TEXT,
            type TEXT NOT NULL,
            resolved INTEGER NOT NULL,
            file TEXT NOT NULL,
            line INTEGER NOT NULL
        );
        """
    )
    conn.commit()
    return conn
