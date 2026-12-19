from pathlib import Path

from backend.parser import (
    extract_project_symbols,
    extract_relationships,
    extract_symbols,
    parse_source,
)
from backend.project import read_project_files

SHOPFLOW_ROOT = Path(__file__).resolve().parents[2] / "sample-project" / "shopflow"


def test_extracts_contains_imports_inherits_calls_instantiates_and_unresolved():
    parsed_files = {
        "auth/service.py": parse_source(
            """\
class BaseService:
    def verify(self):
        return True

class AuthService(BaseService):
    def authenticate(self, email):
        return self.verify()
""",
            "auth/service.py",
        ),
        "controllers/user.py": parse_source(
            """\
import os
from auth import service as auth_service
from auth.service import AuthService

class UserController:
    def login(self, email):
        svc = AuthService()
        print(os.name)
        return auth_service.BaseService()
""",
            "controllers/user.py",
        ),
    }

    symbols = extract_symbols(parsed_files)
    rels = extract_relationships(symbols, parsed_files)
    by_id = {s["id"]: s for s in symbols}

    # Containment
    assert any(
        r["type"] == "contains"
        and r["resolved"] is True
        and by_id[r["source"]]["name"] == "AuthService"
        and by_id[r["target"]]["name"] == "authenticate"
        for r in rels
    )

    # Inheritance (resolved)
    assert any(
        r["type"] == "inherits"
        and r["resolved"] is True
        and by_id[r["source"]]["name"] == "AuthService"
        and by_id[r["target"]]["name"] == "BaseService"
        for r in rels
    )

    # Imports (resolved internal + unresolved stdlib)
    assert any(
        r["type"] == "imports"
        and r["resolved"] is True
        and r["file"] == "controllers/user.py"
        and by_id[r["target"]]["name"] == "AuthService"
        for r in rels
    )
    assert any(
        r["type"] == "imports"
        and r["resolved"] is False
        and r["target"] is None
        and r["target_name"] == "os"
        for r in rels
    )

    # Method call via self
    assert any(
        r["type"] == "calls"
        and r["resolved"] is True
        and by_id[r["source"]]["name"] == "authenticate"
        and by_id[r["target"]]["name"] == "verify"
        for r in rels
    )

    # Class instantiation (UserController.login -> AuthService)
    assert any(
        r["type"] == "instantiates"
        and r["resolved"] is True
        and by_id[r["source"]]["name"] == "login"
        and by_id[r["target"]]["name"] == "AuthService"
        for r in rels
    )

    # Unresolved call (print) marked unresolved instead of guessing
    assert any(
        r["type"] == "calls"
        and r["resolved"] is False
        and r["target"] is None
        and r["target_name"] == "print"
        for r in rels
    )


def test_extracts_shopflow_relationships():
    files = read_project_files(str(SHOPFLOW_ROOT))
    symbols, parsed_files = extract_project_symbols(files)
    rels = extract_relationships(symbols, parsed_files)
    by_id = {s["id"]: s for s in symbols}

    # orders/service.py::create_order instantiates Order and calls users_store.get & pricing.total_cents
    assert any(
        r["type"] == "instantiates"
        and r["resolved"] is True
        and by_id[r["source"]]["qualified_name"] == "orders/service.py::create_order"
        and by_id[r["target"]]["qualified_name"] == "orders/models.py::Order"
        for r in rels
    )
    assert any(
        r["type"] == "calls"
        and r["resolved"] is True
        and by_id[r["source"]]["qualified_name"] == "orders/service.py::create_order"
        and by_id[r["target"]]["qualified_name"] == "users/store.py::get"
        for r in rels
    )
    assert any(
        r["type"] == "calls"
        and r["resolved"] is True
        and by_id[r["source"]]["qualified_name"] == "orders/service.py::create_order"
        and by_id[r["target"]]["qualified_name"] == "orders/pricing.py::total_cents"
        for r in rels
    )
