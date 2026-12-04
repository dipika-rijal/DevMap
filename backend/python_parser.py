import re

import tree_sitter_python
from tree_sitter import Language, Parser


PYTHON_LANGUAGE = Language(tree_sitter_python.language())


def _text(source: bytes, node) -> str:
    return source[node.start_byte : node.end_byte].decode("utf-8")


def _imported_name(node, source: bytes) -> str:
    if node.type == "aliased_import" and node.named_children:
        return _text(source, node.named_children[0])
    return _text(source, node)


def _enclosing_caller(scope: tuple | None) -> str | None:
    curr = scope
    while curr is not None:
        if curr[0] == "function":
            return curr[1]
        curr = curr[2]
    return None


def parse_python(source_text: str) -> dict:
    source = source_text.encode("utf-8")
    tree = Parser(PYTHON_LANGUAGE).parse(source)
    imports = []
    classes = []
    functions = []
    calls = []
    symbols = []
    call_sites = []
    has_main_block = False

    stack: list[tuple[object, tuple | None]] = [(tree.root_node, None)]

    while stack:
        node, scope = stack.pop()
        child_scope = scope

        if node.type == "import_statement":
            imports.append(
                {
                    "module": None,
                    "level": 0,
                    "names": [_imported_name(child, source) for child in node.named_children],
                    "line": node.start_point[0] + 1,
                }
            )
        elif node.type == "import_from_statement":
            module_node = node.child_by_field_name("module_name")
            module_text = _text(source, module_node) if module_node else ""
            level = len(module_text) - len(module_text.lstrip("."))
            imports.append(
                {
                    "module": module_text[level:],
                    "level": level,
                    "names": [
                        _imported_name(child, source)
                        for child in node.named_children
                        if child.type in {"dotted_name", "aliased_import", "wildcard_import"}
                        and child != module_node
                    ],
                    "line": node.start_point[0] + 1,
                }
            )
        elif node.type == "class_definition":
            name_node = node.child_by_field_name("name")
            if name_node:
                name = _text(source, name_node)
                classes.append(name)
                symbols.append(
                    {
                        "name": name,
                        "kind": "class",
                        "start_line": node.start_point[0] + 1,
                        "end_line": node.end_point[0] + 1,
                        "parent": scope[1] if scope else None,
                    }
                )
                child_scope = ("class", name, scope)
        elif node.type == "function_definition":
            name_node = node.child_by_field_name("name")
            if name_node:
                name = _text(source, name_node)
                functions.append(name)
                parent_kind = scope[0] if scope else None
                parent_name = scope[1] if scope else None
                symbols.append(
                    {
                        "name": name,
                        "kind": "method" if parent_kind == "class" else "function",
                        "start_line": node.start_point[0] + 1,
                        "end_line": node.end_point[0] + 1,
                        "parent": parent_name,
                    }
                )
                child_scope = ("function", name, scope)
        elif node.type == "call":
            function = node.child_by_field_name("function")
            if function:
                call_name = _text(source, function)
                calls.append(call_name)
                call_sites.append(
                    {
                        "name": call_name,
                        "line": node.start_point[0] + 1,
                        "caller": _enclosing_caller(scope),
                    }
                )
        elif node.type == "if_statement":
            condition = _text(source, node).split(":", 1)[0]
            if re.search(r"__name__\s*==\s*(['\"])__main__\1", condition):
                has_main_block = True

        children = node.named_children
        for i in range(len(children) - 1, -1, -1):
            stack.append((children[i], child_scope))

    return {
        "imports": imports,
        "classes": classes,
        "functions": functions,
        "calls": calls,
        "symbols": symbols,
        "call_sites": call_sites,
        "has_main_block": has_main_block,
        "has_syntax_error": bool(tree.root_node.has_error),
    }
