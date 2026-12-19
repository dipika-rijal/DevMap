from pathlib import PurePosixPath


def _module_name(file_path: str) -> str:
    parts = list(PurePosixPath(file_path).with_suffix("").parts)
    if parts and parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts)


def _resolve_import_targets(
    import_info: dict,
    current_module: str,
    is_package: bool,
    module_files: dict[str, str],
) -> list[tuple[str, str, str | None]]:
    """Return list of (imported_name, local_alias, target_file_or_None) for an import."""
    module = import_info.get("module") or ""
    level = import_info.get("level", 0)
    names = import_info.get("names", [])
    aliases = import_info.get("aliases", {})

    if level:
        package_parts = (
            current_module.split(".")
            if is_package and current_module
            else current_module.split(".")[:-1]
        )
        package_parts = package_parts[: max(0, len(package_parts) - level + 1)]
        base_module = ".".join(package_parts + ([module] if module else []))
    else:
        base_module = module

    resolved: list[tuple[str, str, str | None]] = []
    if not level and not module:
        for name in names:
            local_alias = aliases.get(name, name.split(".")[0])
            resolved.append((name, local_alias, module_files.get(name)))
        return resolved

    for name in names:
        if name == "*":
            resolved.append(("*", "*", module_files.get(base_module)))
            continue
        sub_module = f"{base_module}.{name}" if base_module else name
        target_file = module_files.get(sub_module) or module_files.get(base_module)
        local_alias = aliases.get(name, name)
        resolved.append((name, local_alias, target_file))

    if not names and base_module:
        fallback = base_module.split(".")[-1]
        resolved.append((fallback, fallback, module_files.get(base_module)))

    return resolved


def _enclosing_symbol(file_symbols: list[dict], line: int, fallback_id: str) -> str:
    """Find the innermost symbol in a file containing the given 1-based line."""
    candidates = [
        sym
        for sym in file_symbols
        if sym["type"] in {"method", "function", "class"}
        and sym["start_line"] <= line <= sym["end_line"]
    ]
    if not candidates:
        return fallback_id
    # Prefer deepest (smallest span, then method > function > class)
    candidates.sort(key=lambda s: (s["end_line"] - s["start_line"], s["start_line"]))
    return candidates[0]["id"]


def extract_relationships(
    symbols: list[dict],
    parsed_files: dict[str, dict],
) -> list[dict]:
    """Extract containment, import, inheritance, call, and instantiation relationships."""
    relationships: list[dict] = []

    by_id: dict[str, dict] = {s["id"]: s for s in symbols}
    by_file: dict[str, list[dict]] = {}
    module_symbol_by_file: dict[str, dict] = {}
    symbols_by_file_and_name: dict[tuple[str, str], dict] = {}
    methods_by_class_id: dict[str, dict[str, dict]] = {}

    for sym in symbols:
        by_file.setdefault(sym["file"], []).append(sym)
        if sym["type"] == "module":
            module_symbol_by_file[sym["file"]] = sym
        elif sym["type"] in {"class", "function"}:
            symbols_by_file_and_name[(sym["file"], sym["name"])] = sym
        elif sym["type"] == "method" and sym["parent_id"]:
            methods_by_class_id.setdefault(sym["parent_id"], {})[sym["name"]] = sym

    module_files = {
        _module_name(file_path): file_path
        for file_path in parsed_files
        if file_path.endswith(".py")
    }

    # 1. Containment relationships (module -> class/function, class -> method)
    for sym in symbols:
        if sym["parent_id"] is not None and sym["parent_id"] in by_id:
            relationships.append(
                {
                    "source": sym["parent_id"],
                    "target": sym["id"],
                    "target_name": sym["name"],
                    "type": "contains",
                    "resolved": True,
                    "file": sym["file"],
                    "line": sym["start_line"],
                }
            )

    # Track per-file imported symbol/module bindings for resolving calls & inheritance
    # alias -> {"kind": "file", "file": str} | {"kind": "symbol", "symbol": dict}
    file_bindings: dict[str, dict[str, dict]] = {}

    # 2. Import relationships
    for file_path in sorted(parsed_files):
        parsed = parsed_files[file_path]
        mod_sym = module_symbol_by_file.get(file_path)
        if not mod_sym:
            continue

        current_module = _module_name(file_path)
        is_package = PurePosixPath(file_path).name == "__init__.py"
        bindings = file_bindings.setdefault(file_path, {})

        for imp in parsed.get("imports", []):
            targets = _resolve_import_targets(imp, current_module, is_package, module_files)
            for orig_name, local_alias, target_file in targets:
                if target_file and target_file in module_symbol_by_file:
                    target_sym = symbols_by_file_and_name.get((target_file, orig_name))
                    if target_sym:
                        bindings[local_alias] = {"kind": "symbol", "symbol": target_sym}
                        target_id = target_sym["id"]
                    else:
                        target_mod = module_symbol_by_file[target_file]
                        bindings[local_alias] = {"kind": "file", "file": target_file}
                        target_id = target_mod["id"]

                    relationships.append(
                        {
                            "source": mod_sym["id"],
                            "target": target_id,
                            "target_name": orig_name,
                            "type": "imports",
                            "resolved": True,
                            "file": file_path,
                            "line": imp["start_line"],
                        }
                    )
                else:
                    mod_prefix = imp.get("module")
                    unresolved_name = f"{mod_prefix}.{orig_name}" if mod_prefix else orig_name
                    relationships.append(
                        {
                            "source": mod_sym["id"],
                            "target": None,
                            "target_name": unresolved_name,
                            "type": "imports",
                            "resolved": False,
                            "file": file_path,
                            "line": imp["start_line"],
                        }
                    )

    # 3. Inheritance relationships
    all_classes_by_name: dict[str, list[dict]] = {}
    for sym in symbols:
        if sym["type"] == "class":
            all_classes_by_name.setdefault(sym["name"], []).append(sym)

    base_classes_by_id: dict[str, list[str]] = {}
    for sym in symbols:
        if sym["type"] != "class":
            continue
        bindings = file_bindings.get(sym["file"], {})
        for base_name in sym.get("bases", []):
            target_sym = None
            if "." in base_name:
                prefix, attr = base_name.split(".", 1)
                bound = bindings.get(prefix)
                if bound and bound["kind"] == "file":
                    target_sym = symbols_by_file_and_name.get((bound["file"], attr))
            else:
                local = symbols_by_file_and_name.get((sym["file"], base_name))
                if local and local["type"] == "class":
                    target_sym = local
                elif base_name in bindings and bindings[base_name]["kind"] == "symbol":
                    cand = bindings[base_name]["symbol"]
                    if cand["type"] == "class":
                        target_sym = cand
                elif len(all_classes_by_name.get(base_name, [])) == 1:
                    target_sym = all_classes_by_name[base_name][0]

            if target_sym:
                base_classes_by_id.setdefault(sym["id"], []).append(target_sym["id"])

            relationships.append(
                {
                    "source": sym["id"],
                    "target": target_sym["id"] if target_sym else None,
                    "target_name": base_name,
                    "type": "inherits",
                    "resolved": target_sym is not None,
                    "file": sym["file"],
                    "line": sym["start_line"],
                }
            )

    def resolve_method(class_id: str, method_name: str) -> dict | None:
        visited: set[str] = set()
        queue = [class_id]
        while queue:
            cid = queue.pop(0)
            if cid in visited:
                continue
            visited.add(cid)
            found = methods_by_class_id.get(cid, {}).get(method_name)
            if found:
                return found
            queue.extend(base_classes_by_id.get(cid, []))
        return None

    # 4. Calls & Class Instantiations
    for file_path in sorted(parsed_files):
        parsed = parsed_files[file_path]
        mod_sym = module_symbol_by_file.get(file_path)
        if not mod_sym:
            continue

        file_syms = by_file.get(file_path, [])
        bindings = file_bindings.get(file_path, {})

        for call in parsed.get("calls", []):
            call_name = call["name"]
            call_line = call["start_line"]
            source_id = _enclosing_symbol(file_syms, call_line, mod_sym["id"])
            source_sym = by_id[source_id]

            target_sym = None
            if "." not in call_name:
                target_sym = symbols_by_file_and_name.get((file_path, call_name))
                if target_sym is None and call_name in bindings:
                    bound = bindings[call_name]
                    if bound["kind"] == "symbol":
                        target_sym = bound["symbol"]
            else:
                parts = call_name.split(".")
                if len(parts) == 2:
                    prefix, attr = parts
                    if prefix in {"self", "cls"} and source_sym["type"] == "method" and source_sym["parent_id"]:
                        target_sym = resolve_method(source_sym["parent_id"], attr)
                    elif prefix in bindings:
                        bound = bindings[prefix]
                        if bound["kind"] == "file":
                            target_sym = symbols_by_file_and_name.get((bound["file"], attr))
                        elif bound["kind"] == "symbol" and bound["symbol"]["type"] == "class":
                            target_sym = resolve_method(bound["symbol"]["id"], attr)
                    else:
                        local_cls = symbols_by_file_and_name.get((file_path, prefix))
                        if local_cls and local_cls["type"] == "class":
                            target_sym = resolve_method(local_cls["id"], attr)

            rel_type = "instantiates" if target_sym and target_sym["type"] == "class" else "calls"
            relationships.append(
                {
                    "source": source_id,
                    "target": target_sym["id"] if target_sym else None,
                    "target_name": call_name,
                    "type": rel_type,
                    "resolved": target_sym is not None,
                    "file": file_path,
                    "line": call_line,
                }
            )

    return relationships
