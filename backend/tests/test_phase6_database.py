from pathlib import Path

from backend.database import (
    get_default_db_path,
    get_project,
    init_db,
    list_projects,
    load_project_files,
    load_project_relationships,
    load_project_symbols,
    reconstruct_graph,
    save_analysis,
)
from backend.graph_engine import build_symbol_graph, graph_to_json
from backend.parser import extract_project_symbols, extract_relationships
from backend.project import (
    create_project_metadata,
    scan_project_files,
    validate_project_folder,
)

SHOPFLOW_ROOT = Path(__file__).resolve().parents[2] / "sample-project" / "shopflow"


def test_default_db_path_lives_in_appdata_not_project(monkeypatch):
    monkeypatch.delenv("DEVMAP_DB_PATH", raising=False)
    monkeypatch.setenv("APPDATA", r"C:\Users\Test\AppData\Roaming")
    db_path = get_default_db_path()
    assert "DevMap Codebase Explorer" in str(db_path)
    assert db_path.name == "devmap.db"


def test_persists_and_reconstructs_shopflow_graph(tmp_path):
    db_path = tmp_path / "devmap.db"
    conn = init_db(db_path)

    root = validate_project_folder(str(SHOPFLOW_ROOT))
    files = scan_project_files(root)
    project = create_project_metadata(root, files)
    symbols, parsed_files = extract_project_symbols(files)
    relationships = extract_relationships(symbols, parsed_files)

    run_id_1 = save_analysis(conn, project, files, symbols, relationships)
    run_id_2 = save_analysis(conn, project, files, symbols, relationships)
    assert run_id_2 > run_id_1

    projects = list_projects(conn)
    assert len(projects) == 1
    assert projects[0]["id"] == project["id"]

    loaded_project = get_project(conn, project["id"])
    assert loaded_project is not None
    assert loaded_project["latest_run"]["id"] == run_id_2
    assert loaded_project["latest_run"]["total_symbols"] == len(symbols)

    assert len(load_project_files(conn, project["id"])) == len(files)
    assert len(load_project_symbols(conn, project["id"])) == len(symbols)
    assert len(load_project_relationships(conn, project["id"])) == len(relationships)

    original_json = graph_to_json(build_symbol_graph(symbols, relationships))
    reconstructed = reconstruct_graph(conn, project["id"])
    assert reconstructed is not None
    reconstructed_json = graph_to_json(reconstructed)

    assert len(reconstructed_json["nodes"]) == len(original_json["nodes"])
    assert len(reconstructed_json["edges"]) == len(original_json["edges"])
    assert reconstruct_graph(conn, "nonexistent") is None
    conn.close()
