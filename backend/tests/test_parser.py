from backend.python_parser import parse_python


def test_method_vs_function_and_nested_function():
    source = (
        "def top_func():\n"
        "    def inner_func():\n"
        "        helper()\n"
        "    inner_func()\n"
        "\n"
        "class Greeter:\n"
        "    def greet(self):\n"
        "        def nested_in_method():\n"
        "            pass\n"
        "        self.format()\n"
        "\n"
        "top_func()\n"
    )
    result = parse_python(source)

    assert result["has_syntax_error"] is False
    assert result["classes"] == ["Greeter"]
    assert result["functions"] == ["top_func", "inner_func", "greet", "nested_in_method"]
    assert result["calls"] == ["helper", "inner_func", "self.format", "top_func"]

    assert result["symbols"] == [
        {"name": "top_func", "kind": "function", "start_line": 1, "end_line": 4, "parent": None},
        {"name": "inner_func", "kind": "function", "start_line": 2, "end_line": 3, "parent": "top_func"},
        {"name": "Greeter", "kind": "class", "start_line": 6, "end_line": 10, "parent": None},
        {"name": "greet", "kind": "method", "start_line": 7, "end_line": 10, "parent": "Greeter"},
        {"name": "nested_in_method", "kind": "function", "start_line": 8, "end_line": 9, "parent": "greet"},
    ]

    assert result["call_sites"] == [
        {"name": "helper", "line": 3, "caller": "inner_func"},
        {"name": "inner_func", "line": 4, "caller": "top_func"},
        {"name": "self.format", "line": 10, "caller": "greet"},
        {"name": "top_func", "line": 12, "caller": None},
    ]


def test_imports_aliased_relative_and_wildcard():
    source = (
        "import os, sys as system\n"
        "from . import sibling\n"
        "from ..pkg.mod import thing as t\n"
        "from utils import *\n"
    )
    result = parse_python(source)

    assert result["has_syntax_error"] is False
    assert result["imports"] == [
        {"module": None, "level": 0, "names": ["os", "sys"], "line": 1},
        {"module": "", "level": 1, "names": ["sibling"], "line": 2},
        {"module": "pkg.mod", "level": 2, "names": ["thing"], "line": 3},
        {"module": "utils", "level": 0, "names": ["*"], "line": 4},
    ]


def test_syntax_error_file():
    source = (
        "def broken(:\n"
        "    x = 1\n"
        "    call_inside()\n"
    )
    result = parse_python(source)

    assert result["has_syntax_error"] is True
    assert isinstance(result["symbols"], list)
    assert isinstance(result["call_sites"], list)


def test_main_block():
    source = (
        "def run():\n"
        "    pass\n"
        "\n"
        "if __name__ == '__main__':\n"
        "    run()\n"
    )
    result = parse_python(source)

    assert result["has_syntax_error"] is False
    assert result["has_main_block"] is True
    assert result["call_sites"] == [{"name": "run", "line": 5, "caller": None}]


def test_deep_nesting_2000_levels():
    source = "(" * 2000 + "deep_call()" + ")" * 2000 + "\n"

    result = parse_python(source)

    assert result["has_syntax_error"] is False
    assert result["calls"] == ["deep_call"]
    assert result["call_sites"] == [{"name": "deep_call", "line": 1, "caller": None}]
