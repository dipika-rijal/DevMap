import sqlite3
import networkx as nx

from backend.graph_engine import build_symbol_graph


def save_analysis(
    conn: sqlite3.Connection,
    project: dict,
    files: dict[str, dict[str, str]],
    symbols: list[dict],
    relationships: list[dict],
) -> int:
    """Persist project metadata, files, symbols, relationships, and an analysis run."""
    project_id = project["id"]
    with conn:
        conn.execute(
            """
            INSERT INTO projects (id, name, root_path, total_files, python_files, total_lines, analysed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                root_path = excluded.root_path,
                total_files = excluded.total_files,
                python_files = excluded.python_files,
                total_lines = excluded.total_lines,
                analysed_at = excluded.analysed_at
            """,
            (
                project_id,
                project["name"],
                project["root_path"],
                project["total_files"],
                project["python_files"],
                project["total_lines"],
                project["analysed_at"],
            ),
        )

        conn.execute("DELETE FROM files WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM symbols WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM relationships WHERE project_id = ?", (project_id,))

        conn.executemany(
            """
            INSERT INTO files (project_id, path, sha256, line_count)
            VALUES (?, ?, ?, ?)
            """,
            [
                (
                    project_id,
                    rel_path,
                    info["sha256"],
                    len(info["content"].splitlines()),
                )
                for rel_path, info in sorted(files.items())
            ],
        )

        conn.executemany(
            """
            INSERT INTO symbols (
                id, project_id, name, qualified_name, type, file, parent_id, start_line, end_line
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    sym["id"],
                    project_id,
                    sym["name"],
                    sym["qualified_name"],
                    sym["type"],
                    sym["file"],
                    sym.get("parent_id"),
                    sym["start_line"],
                    sym["end_line"],
                )
                for sym in symbols
            ],
        )

        conn.executemany(
            """
            INSERT INTO relationships (
                project_id, source_id, target_id, target_name, type, resolved, file, line
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    project_id,
                    rel["source"],
                    rel.get("target"),
                    rel.get("target_name"),
                    rel["type"],
                    1 if rel.get("resolved") else 0,
                    rel["file"],
                    rel["line"],
                )
                for rel in relationships
            ],
        )

        cursor = conn.execute(
            """
            INSERT INTO analysis_runs (
                project_id, analysed_at, total_files, total_symbols, total_relationships
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                project_id,
                project["analysed_at"],
                project["total_files"],
                len(symbols),
                len(relationships),
            ),
        )
        return int(cursor.lastrowid)


def list_projects(conn: sqlite3.Connection) -> list[dict]:
    """Return all analysed projects ordered by most recently analysed."""
    rows = conn.execute(
        """
        SELECT id, name, root_path, total_files, python_files, total_lines, analysed_at
        FROM projects
        ORDER BY analysed_at DESC
        """
    ).fetchall()
    return [dict(row) for row in rows]


def get_project(conn: sqlite3.Connection, project_id: str) -> dict | None:
    """Return a single project record with its latest analysis run summary."""
    row = conn.execute(
        """
        SELECT id, name, root_path, total_files, python_files, total_lines, analysed_at
        FROM projects
        WHERE id = ?
        """,
        (project_id,),
    ).fetchone()
    if row is None:
        return None

    project = dict(row)
    run_row = conn.execute(
        """
        SELECT id, analysed_at, total_files, total_symbols, total_relationships
        FROM analysis_runs
        WHERE project_id = ?
        ORDER BY id DESC
        LIMIT 1
        """,
        (project_id,),
    ).fetchone()
    project["latest_run"] = dict(run_row) if run_row else None
    return project


def load_project_files(conn: sqlite3.Connection, project_id: str) -> list[dict]:
    """Return stored file records for a project."""
    rows = conn.execute(
        """
        SELECT path, sha256, line_count
        FROM files
        WHERE project_id = ?
        ORDER BY path
        """,
        (project_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def load_project_symbols(conn: sqlite3.Connection, project_id: str) -> list[dict]:
    """Return stored symbol records for a project."""
    rows = conn.execute(
        """
        SELECT id, name, qualified_name, type, file, parent_id, start_line, end_line
        FROM symbols
        WHERE project_id = ?
        ORDER BY id
        """,
        (project_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def load_project_relationships(conn: sqlite3.Connection, project_id: str) -> list[dict]:
    """Return stored relationship records for a project."""
    rows = conn.execute(
        """
        SELECT source_id AS source, target_id AS target, target_name, type, resolved, file, line
        FROM relationships
        WHERE project_id = ?
        ORDER BY id
        """,
        (project_id,),
    ).fetchall()
    result = []
    for row in rows:
        item = dict(row)
        item["resolved"] = bool(item["resolved"])
        result.append(item)
    return result


def reconstruct_graph(conn: sqlite3.Connection, project_id: str) -> nx.MultiDiGraph | None:
    """Reconstruct a NetworkX MultiDiGraph from persisted SQLite data."""
    if get_project(conn, project_id) is None:
        return None
    symbols = load_project_symbols(conn, project_id)
    relationships = load_project_relationships(conn, project_id)
    return build_symbol_graph(symbols, relationships)
