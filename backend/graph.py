from pathlib import PurePosixPath

import networkx as nx

from .python_parser import parse_python


def _module_name(file_path: str) -> str:
    parts = list(PurePosixPath(file_path).with_suffix("").parts)
    if parts and parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts)


def _clean_import_name(name: str) -> str:
    return name.split(" as ", 1)[0].strip()


def _import_targets(
    import_info: dict,
    current_module: str,
    is_package: bool,
    module_files: dict[str, str],
) -> set[str]:
    module = import_info["module"] or ""
    level = import_info["level"]
    names = [_clean_import_name(name) for name in import_info["names"]]

    if level:
        package_parts = current_module.split(".") if is_package and current_module else current_module.split(".")[:-1]
        package_parts = package_parts[: max(0, len(package_parts) - level + 1)]
        base_module = ".".join(package_parts + ([module] if module else []))
    else:
        base_module = module

    if not level and not module:
        candidates = names
    else:
        candidates = [base_module] if base_module else []
        candidates.extend(
            f"{base_module}.{name}" if base_module else name
            for name in names
            if name != "*"
        )

    return {
        module_files[candidate]
        for candidate in candidates
        if candidate in module_files
    }


def build_graph(files: dict[str, dict[str, str]]) -> dict:
    module_files = {
        _module_name(file_path): file_path
        for file_path in files
        if file_path.endswith(".py")
    }
    graph = nx.DiGraph()
    node_details = {}

    for module, file_path in module_files.items():
        details = parse_python(files[file_path]["content"])
        node_details[file_path] = {
            "path": file_path,
            "module": module,
            "sha256": files[file_path]["sha256"],
            "line_count": len(files[file_path]["content"].splitlines()),
            "classes": details["classes"],
            "functions": details["functions"],
            "calls": details["calls"],
            "has_main_block": details["has_main_block"],
        }
        graph.add_node(file_path)

        is_package = PurePosixPath(file_path).name == "__init__.py"
        for import_info in details["imports"]:
            for target in _import_targets(import_info, module, is_package, module_files):
                graph.add_edge(file_path, target)

    nodes = [node_details[file_path] for file_path in sorted(node_details)]
    edges = [
        {"source": source, "target": target}
        for source, target in sorted(graph.edges())
    ]
    entry_points = sorted(
        file_path
        for file_path in graph.nodes
        if graph.in_degree(file_path) == 0 or node_details[file_path]["has_main_block"]
    )
    file_hashes = {
        file_path: files[file_path]["sha256"]
        for file_path in sorted(files)
    }

    return {
        "nodes": nodes,
        "edges": edges,
        "entry_points": entry_points,
        "file_hashes": file_hashes,
    }
