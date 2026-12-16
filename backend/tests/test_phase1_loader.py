from pathlib import Path

from fastapi import HTTPException
import pytest

from backend import app as backend_app
from backend.app import AnalyseRequest, SourceRequest, analyse, source
from backend.project import (
    create_project_metadata,
    scan_project_files,
    validate_project_folder,
)

SAMPLE_PROJECT = Path(__file__).parent / "sample_project"


def test_validate_project_folder_rejects_empty_and_non_dirs(tmp_path):
    with pytest.raises(ValueError, match="required"):
        validate_project_folder("   ")

    file_path = tmp_path / "single_file.py"
    file_path.write_text("x = 1", encoding="utf-8")
    with pytest.raises(ValueError, match="point to a folder"):
        validate_project_folder(str(file_path))

    with pytest.raises(FileNotFoundError):
        validate_project_folder(str(tmp_path / "does_not_exist"))


def test_create_project_metadata_counts_files_and_lines():
    root = validate_project_folder(str(SAMPLE_PROJECT))
    files = scan_project_files(root)
    metadata = create_project_metadata(root, files)

    assert len(metadata["id"]) == 12
    assert metadata["name"] == "sample_project"
    assert metadata["root_path"] == str(root)
    assert metadata["total_files"] == len(files)
    assert metadata["python_files"] == 4
    assert metadata["total_lines"] > 0
    assert "T" in metadata["analysed_at"]


def test_scanner_skips_venv_and_binary_files(tmp_path):
    (tmp_path / ".venv" / "lib").mkdir(parents=True)
    (tmp_path / ".venv" / "lib" / "ignored.py").write_text("x = 1", encoding="utf-8")
    (tmp_path / "binary.dat").write_bytes(b"\x00\x01\x02\x03")
    (tmp_path / "app.py").write_text("def run():\n    return 1\n", encoding="utf-8")

    files = scan_project_files(tmp_path)

    assert list(files.keys()) == ["app.py"]


def test_post_analyse_returns_project_metadata_and_graph(tmp_path, monkeypatch):
    monkeypatch.setenv("DEVMAP_DB_PATH", str(tmp_path / "phase1.db"))
    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None


def test_post_analyse_unwraps_wrapper_folder_and_supports_single_file(tmp_path, monkeypatch):
    monkeypatch.setenv("DEVMAP_DB_PATH", str(tmp_path / "phase1_unwrap.db"))
    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None

    wrapper = tmp_path / "wrapper"
    inner = wrapper / "shopflow"
    (inner / "pkg").mkdir(parents=True)
    (inner / "pkg" / "__init__.py").write_text("", encoding="utf-8")
    (inner / "pkg" / "helper.py").write_text("def greet():\n    return 'hi'\n", encoding="utf-8")
    (inner / "main.py").write_text("from pkg.helper import greet\n\ngreet()\n", encoding="utf-8")

    wrapped_body = analyse(AnalyseRequest(path=str(wrapper)))
    assert wrapped_body["project"]["name"] == "shopflow"
    assert wrapped_body["project"]["root_path"] == str(inner.resolve())
    assert len(wrapped_body["nodes"]) == 3
    assert {"source": "main.py", "target": "pkg/helper.py"} in wrapped_body["edges"]

    single_file = tmp_path / "standalone.py"
    single_file.write_text("def add(a, b):\n    return a + b\n", encoding="utf-8")
    single_body = analyse(AnalyseRequest(path=str(single_file)))
    assert single_body["project"]["name"] == "standalone.py"
    assert single_body["project"]["root_path"] == str(single_file.resolve())
    assert [n["path"] for n in single_body["nodes"]] == ["standalone.py"]

    src = source(SourceRequest(path="standalone.py", start_line=1, end_line=10))
    assert src["lines"] == ["def add(a, b):", "    return a + b"]

    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None

    body = analyse(AnalyseRequest(path=str(SAMPLE_PROJECT)))

    assert body["project"]["name"] == "sample_project"
    assert body["project"]["python_files"] == 4
    assert len(body["nodes"]) == 4

    with pytest.raises(HTTPException) as exc_info:
        analyse(AnalyseRequest(path=str(SAMPLE_PROJECT / "missing_dir")))
    assert exc_info.value.status_code == 400

    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None


def test_post_analyse_unwraps_wrapper_folder_and_supports_single_file(tmp_path, monkeypatch):
    monkeypatch.setenv("DEVMAP_DB_PATH", str(tmp_path / "phase1_unwrap.db"))
    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None

    wrapper = tmp_path / "wrapper"
    inner = wrapper / "shopflow"
    (inner / "pkg").mkdir(parents=True)
    (inner / "pkg" / "__init__.py").write_text("", encoding="utf-8")
    (inner / "pkg" / "helper.py").write_text("def greet():\n    return 'hi'\n", encoding="utf-8")
    (inner / "main.py").write_text("from pkg.helper import greet\n\ngreet()\n", encoding="utf-8")

    wrapped_body = analyse(AnalyseRequest(path=str(wrapper)))
    assert wrapped_body["project"]["name"] == "shopflow"
    assert wrapped_body["project"]["root_path"] == str(inner.resolve())
    assert len(wrapped_body["nodes"]) == 3
    assert {"source": "main.py", "target": "pkg/helper.py"} in wrapped_body["edges"]

    single_file = tmp_path / "standalone.py"
    single_file.write_text("def add(a, b):\n    return a + b\n", encoding="utf-8")
    single_body = analyse(AnalyseRequest(path=str(single_file)))
    assert single_body["project"]["name"] == "standalone.py"
    assert single_body["project"]["root_path"] == str(single_file.resolve())
    assert [n["path"] for n in single_body["nodes"]] == ["standalone.py"]

    src = source(SourceRequest(path="standalone.py", start_line=1, end_line=10))
    assert src["lines"] == ["def add(a, b):", "    return a + b"]

    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None
