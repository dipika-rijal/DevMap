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


def parse_python(source_text: str) -> dict:
    source = source_text.encode("utf-8")
    tree = Parser(PYTHON_LANGUAGE).parse(source)
    imports = []
    classes = []
    functions = []
    calls = []
    has_main_block = False

    def visit(node):
        nonlocal has_main_block

        if node.type == "import_statement":
            imports.append(
                {
                    "module": None,
                    "level": 0,
                    "names": [_imported_name(child, source) for child in node.named_children],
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
                }
            )
        elif node.type == "class_definition":
            name = node.child_by_field_name("name")
            if name:
                classes.append(_text(source, name))
        elif node.type == "function_definition":
            name = node.child_by_field_name("name")
            if name:
                functions.append(_text(source, name))
        elif node.type == "call":
            function = node.child_by_field_name("function")
            if function:
                calls.append(_text(source, function))
        elif node.type == "if_statement":
            condition = _text(source, node).split(":", 1)[0]
            if re.search(r"__name__\s*==\s*(['\"])__main__\1", condition):
                has_main_block = True

        for child in node.named_children:
            visit(child)

    visit(tree.root_node)
    return {
        "imports": imports,
        "classes": classes,
        "functions": functions,
        "calls": calls,
        "has_main_block": has_main_block,
    }