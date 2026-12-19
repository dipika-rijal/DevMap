from pathlib import PurePosixPath

from .treesitter_parser import parse_source


def _module_label(file_path: str) -> str:
    parts = list(PurePosixPath(file_path).with_suffix("").parts)
    if parts and parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts) or PurePosixPath(file_path).stem


def _next_id(counter: int) -> str:
    return f"{counter:03d}"


def extract_symbols(parsed_files: dict[str, dict]) -> list[dict]:
    """Convert parsed AST records from multiple files into normalized symbol records."""
    symbols: list[dict] = []
    counter = 1

    for file_path in sorted(parsed_files):
        parsed = parsed_files[file_path]
        max_line = max(
            [1]
            + [c["end_line"] for c in parsed.get("classes", [])]
            + [f["end_line"] for f in parsed.get("functions", [])]
            + [i["end_line"] for i in parsed.get("imports", [])]
        )

        file_symbol_id = _next_id(counter)
        counter += 1
        symbols.append(
            {
                "id": file_symbol_id,
                "name": _module_label(file_path),
                "qualified_name": file_path,
                "type": "module",
                "file": file_path,
                "parent_id": None,
                "start_line": 1,
                "end_line": max_line,
            }
        )

        class_ids: dict[str, str] = {}
        for cls in parsed.get("classes", []):
            class_id = _next_id(counter)
            counter += 1
            class_ids[cls["name"]] = class_id
            symbols.append(
                {
                    "id": class_id,
                    "name": cls["name"],
                    "qualified_name": f"{file_path}::{cls['name']}",
                    "type": "class",
                    "file": file_path,
                    "parent_id": file_symbol_id,
                    "bases": cls.get("bases", []),
                    "start_line": cls["start_line"],
                    "end_line": cls["end_line"],
                }
            )

        for fn in parsed.get("functions", []):
            fn_id = _next_id(counter)
            counter += 1
            parent_class = fn.get("parent_class")
            if parent_class and parent_class in class_ids:
                parent_id = class_ids[parent_class]
                sym_type = "method"
                qualified_name = f"{file_path}::{parent_class}.{fn['name']}"
            else:
                parent_id = file_symbol_id
                sym_type = "function"
                qualified_name = f"{file_path}::{fn['name']}"

            symbols.append(
                {
                    "id": fn_id,
                    "name": fn["name"],
                    "qualified_name": qualified_name,
                    "type": sym_type,
                    "file": file_path,
                    "parent_id": parent_id,
                    "start_line": fn["start_line"],
                    "end_line": fn["end_line"],
                }
            )

    return symbols


def extract_project_symbols(
    files: dict[str, dict[str, str]],
) -> tuple[list[dict], dict[str, dict]]:
    """Parse Python files in a scanned project and extract normalized symbol records."""
    parsed_files = {
        file_path: parse_source(file_info["content"], file_path)
        for file_path, file_info in sorted(files.items())
        if file_path.endswith(".py")
    }
    return extract_symbols(parsed_files), parsed_files
