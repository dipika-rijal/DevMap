import hashlib
from pathlib import Path

import pytest

from backend.analyser import read_project_files
from backend.graph import build_graph


SAMPLE_PROJECT = Path(__file__).parent / "sample_project"


def test_finds_expected_python_nodes_and_import_edges():
    files = read_project_files(str(SAMPLE_PROJECT))
    result = build_graph(files)

    assert [node["path"] for node in result["nodes"]] == [
        "helpers.py",
        "main.py",
        "models.py",
        "unused.py",
    ]
    assert result["edges"] == [
        {"source": "helpers.py", "target": "models.py"},
        {"source": "main.py", "target": "helpers.py"},
        {"source": "main.py", "target": "models.py"},
    ]
    assert result["entry_points"] == ["main.py", "unused.py"]
    assert result["nodes"][0]["classes"] == []
    assert result["nodes"][2]["classes"] == ["Item"]


def test_hashes_readable_files_and_skips_secrets_and_ignored_folder():
    files = read_project_files(str(SAMPLE_PROJECT))
    result = build_graph(files)

    assert files["main.py"]["sha256"] == hashlib.sha256(
        (SAMPLE_PROJECT / "main.py").read_bytes()
    ).hexdigest()
    assert ".env" not in result["file_hashes"]
    assert "ignored/hidden.py" not in result["file_hashes"]
    assert ".env" not in files
    assert "ignored/hidden.py" not in files


def test_rejects_file_resolving_outside_selected_folder(tmp_path, monkeypatch):
    root = tmp_path / "project"
    root.mkdir()
    escape_file = root / "escape.py"
    escape_file.write_text("print('not executed')", encoding="utf-8")
    outside_file = tmp_path / "outside.py"
    outside_file.write_text("", encoding="utf-8")
    original_resolve = Path.resolve

    def resolve_with_escape(path, *args, **kwargs):
        if path == escape_file:
            return outside_file
        return original_resolve(path, *args, **kwargs)

    monkeypatch.setattr(Path, "resolve", resolve_with_escape)

    with pytest.raises(ValueError, match="outside the selected folder"):
        read_project_files(str(root))
