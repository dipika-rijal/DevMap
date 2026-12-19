from pathlib import Path

from backend.parser import parse_file, parse_source

SHOPFLOW_ROOT = Path(__file__).resolve().parents[2] / "sample-project" / "shopflow"
SAMPLE_PROJECT = Path(__file__).parent / "sample_project"


def test_extracts_classes_methods_functions_imports_calls_and_line_numbers():
    code = """\
import os
from auth.service import sign_in as login_user

class BaseController:
    pass

class UserController(BaseController):
    def login(self, email):
        return login_user(email)

def helper():
    return os.getcwd()
"""
    parsed = parse_source(code, "controllers/user.py")

    assert parsed["file"] == "controllers/user.py"
    assert parsed["language"] == "python"
    assert parsed["has_errors"] is False
    assert parsed["errors"] == []

    assert parsed["imports"] == [
        {"module": None, "level": 0, "names": ["os"], "aliases": {}, "start_line": 1, "end_line": 1},
        {
            "module": "auth.service",
            "level": 0,
            "names": ["sign_in"],
            "aliases": {"sign_in": "login_user"},
            "start_line": 2,
            "end_line": 2,
        },
    ]

    assert parsed["classes"] == [
        {"name": "BaseController", "bases": [], "start_line": 4, "end_line": 5},
        {"name": "UserController", "bases": ["BaseController"], "start_line": 7, "end_line": 9},
    ]

    assert parsed["functions"] == [
        {
            "name": "login",
            "type": "method",
            "parent_class": "UserController",
            "start_line": 8,
            "end_line": 9,
        },
        {
            "name": "helper",
            "type": "function",
            "parent_class": None,
            "start_line": 11,
            "end_line": 12,
        },
    ]

    assert parsed["calls"] == [
        {"name": "login_user", "start_line": 9, "end_line": 9},
        {"name": "os.getcwd", "start_line": 12, "end_line": 12},
    ]


def test_handles_syntax_errors_gracefully_while_returning_partial_ast():
    broken_code = """\
def valid_func():
    return 1

def broken_func(
    x = 1
"""
    parsed = parse_source(broken_code, "broken.py")

    assert parsed["has_errors"] is True
    assert len(parsed["errors"]) >= 1
    assert any(f["name"] == "valid_func" for f in parsed["functions"])


def test_parses_sample_project_and_shopflow_files():
    main_parsed = parse_file(SAMPLE_PROJECT / "main.py")
    assert main_parsed["has_errors"] is False
    assert main_parsed["has_main_block"] is True

    orders_service = parse_file(SHOPFLOW_ROOT / "orders" / "service.py")
    assert orders_service["has_errors"] is False
    assert [f["name"] for f in orders_service["functions"]] == [
        "create_order",
        "mark_paid",
        "for_user",
    ]
    assert all(f["start_line"] >= 1 and f["end_line"] >= f["start_line"] for f in orders_service["functions"])
