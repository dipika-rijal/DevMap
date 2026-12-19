from pathlib import Path
import re

import tree_sitter_python
from tree_sitter import Language, Parser

PYTHON_LANGUAGE = Language(tree_sitter_python.language())


def _text(source: bytes, node) -> str:
    return source[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def _line_span(node) -> tuple[int, int]:
    return node.start_point.row + 1, node.end_point.row + 1


def _imported_entry(node, source: bytes) -> tuple[str, str | None]:
    if node.type == "aliased_import" and len(node.named_children) >= 2:
        return _text(source, node.named_children[0]), _text(source, node.named_children[1])
    if node.type == "aliased_import" and node.named_children:
        return _text(source, node.named_children[0]), None
    return _text(source, node), None


def _class_bases(node, source: bytes) -> list[str]:
    superclasses = node.child_by_field_name("superclasses")
    if not superclasses:
        return []
    bases = []
    for child in superclasses.named_children:
        if child.type in {"identifier", "attribute"}:
            bases.append(_text(source, child))
    return bases


def parse_source(source_text: str, file_path: str = "<memory>") -> dict:
    """Parse Python source text with Tree-sitter and extract structured AST records."""
    source = source_text.encode("utf-8")
    tree = Parser(PYTHON_LANGUAGE).parse(source)

    imports: list[dict] = []
    classes: list[dict] = []
    functions: list[dict] = []
    calls: list[dict] = []
    errors: list[dict] = []
    has_main_block = False

    def visit(node, current_class: str | None = None):
        nonlocal has_main_block

        start_line, end_line = _line_span(node)

        if node.type == "ERROR" or node.is_missing:
            errors.append(
                {
                    "type": "missing_token" if node.is_missing else "syntax_error",
                    "message": f"Syntax error near '{_text(source, node).strip()[:40]}'"
                    if not node.is_missing
                    else f"Missing expected token ({node.type})",
                    "start_line": start_line,
                    "end_line": end_line,
                }
            )

        if node.type == "import_statement":
            entries = [_imported_entry(child, source) for child in node.named_children]
            imports.append(
                {
                    "module": None,
                    "level": 0,
                    "names": [name for name, _ in entries],
                    "aliases": {name: alias for name, alias in entries if alias},
                    "start_line": start_line,
                    "end_line": end_line,
                }
            )
        elif node.type == "import_from_statement":
            module_node = node.child_by_field_name("module_name")
            module_text = _text(source, module_node) if module_node else ""
            level = len(module_text) - len(module_text.lstrip("."))
            entries = [
                _imported_entry(child, source)
                for child in node.named_children
                if child.type in {"dotted_name", "aliased_import", "wildcard_import"}
                and child != module_node
            ]
            imports.append(
                {
                    "module": module_text[level:],
                    "level": level,
                    "names": [name for name, _ in entries],
                    "aliases": {name: alias for name, alias in entries if alias},
                    "start_line": start_line,
                    "end_line": end_line,
                }
            )
        elif node.type == "class_definition":
            name_node = node.child_by_field_name("name")
            if name_node:
                class_name = _text(source, name_node)
                classes.append(
                    {
                        "name": class_name,
                        "bases": _class_bases(node, source),
                        "start_line": start_line,
                        "end_line": end_line,
                    }
                )
                for child in node.named_children:
                    visit(child, current_class=class_name)
                return
        elif node.type == "function_definition":
            name_node = node.child_by_field_name("name")
            if name_node:
                functions.append(
                    {
                        "name": _text(source, name_node),
                        "type": "method" if current_class else "function",
                        "parent_class": current_class,
                        "start_line": start_line,
                        "end_line": end_line,
                    }
                )
        elif node.type == "call":
            function = node.child_by_field_name("function")
            if function:
                calls.append(
                    {
                        "name": _text(source, function),
                        "start_line": start_line,
                        "end_line": end_line,
                    }
                )
        elif node.type == "if_statement":
            condition = _text(source, node).split(":", 1)[0]
            if re.search(r"__name__\s*==\s*(['\"])__main__\1", condition):
                has_main_block = True

        for child in node.named_children:
            visit(child, current_class=current_class)

    visit(tree.root_node)
    return {
        "file": file_path,
        "language": "python",
        "imports": imports,
        "classes": classes,
        "functions": functions,
        "calls": calls,
        "has_main_block": has_main_block,
        "has_errors": bool(tree.root_node.has_error or errors),
        "errors": errors,
    }


def parse_file(file_path: str | Path) -> dict:
    """Read a Python source file from disk and parse it with Tree-sitter."""
    path = Path(file_path)
    content = path.read_text(encoding="utf-8")
    return parse_source(content, str(path))
