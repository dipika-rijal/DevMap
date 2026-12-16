from pathlib import Path

from backend.parser import extract_project_symbols, extract_symbols, parse_source
from backend.project import read_project_files

SHOPFLOW_ROOT = Path(__file__).resolve().parents[2] / "sample-project" / "shopflow"


def test_assigns_unique_ids_parent_child_links_and_locations():
    parsed = {
        "app/user_controller.py": parse_source(
            """\
class UserController:
    def login(self):
        return True

def health():
    return "ok"
""",
            "app/user_controller.py",
        )
    }

    symbols = extract_symbols(parsed)
    assert [s["id"] for s in symbols] == ["001", "002", "003", "004"]

    mod, cls, method, fn = symbols
    assert mod["type"] == "module"
    assert mod["parent_id"] is None

    assert cls["name"] == "UserController"
    assert cls["type"] == "class"
    assert cls["parent_id"] == mod["id"]
    assert cls["file"] == "app/user_controller.py"
    assert cls["start_line"] == 1
    assert cls["end_line"] == 3

    assert method["name"] == "login"
    assert method["type"] == "method"
    assert method["parent_id"] == cls["id"]
    assert method["qualified_name"] == "app/user_controller.py::UserController.login"

    assert fn["name"] == "health"
    assert fn["type"] == "function"
    assert fn["parent_id"] == mod["id"]


def test_handles_duplicate_symbol_names_across_files():
    parsed = {
        "a/service.py": parse_source("def run():\n    return 1\n", "a/service.py"),
        "b/service.py": parse_source("def run():\n    return 2\n", "b/service.py"),
    }

    symbols = extract_symbols(parsed)
    runs = [s for s in symbols if s["name"] == "run"]

    assert len(runs) == 2
    assert runs[0]["id"] != runs[1]["id"]
    assert runs[0]["file"] == "a/service.py"
    assert runs[1]["file"] == "b/service.py"
    assert runs[0]["qualified_name"] == "a/service.py::run"
    assert runs[1]["qualified_name"] == "b/service.py::run"


def test_extracts_symbols_from_shopflow_project():
    files = read_project_files(str(SHOPFLOW_ROOT))
    symbols, parsed_files = extract_project_symbols(files)

    assert len(parsed_files) > 0
    assert len({s["id"] for s in symbols}) == len(symbols)
    assert any(s["type"] == "class" and s["name"] == "Order" and s["file"] == "orders/models.py" for s in symbols)
    assert any(s["type"] == "class" and s["name"] == "User" and s["file"] == "users/models.py" for s in symbols)
