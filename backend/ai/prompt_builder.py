def build_explanation_prompt(
    question: str,
    context: dict,
    project_name: str = "project",
) -> tuple[str, str]:
    """Build a structured system and user prompt grounded in retrieved graph facts."""
    system_prompt = (
        "You are DevMap, a codebase architecture assistant. "
        "Answer using ONLY the verified symbols and relationships provided below. "
        "Do not invent files, classes, functions, or calls that are not in the facts. "
        "When describing relationships, state them clearly as '<Source> <type> <Target>' "
        "(for example: 'orders/service.py::create_order calls users/store.py::get')."
    )

    nodes = context.get("matched_nodes", [])
    facts = context.get("facts", [])

    node_lines = [
        f"- {n['qualified_name']} ({n['type']}, {n['file']}:{n['start_line']}-{n['end_line']})"
        for n in nodes
    ] or ["- No specific symbols matched."]

    fact_lines = [
        f"- {f['source']} {f['type']} {f['target']}"
        + (f" (line {f['line']})" if f.get("line") else "")
        for f in facts
    ] or ["- No direct relationships found."]

    user_prompt = (
        f"Project: {project_name}\n\n"
        f"Relevant symbols:\n" + "\n".join(node_lines) + "\n\n"
        f"Verified graph relationships:\n" + "\n".join(fact_lines) + "\n\n"
        f"Question: {question}"
    )

    return system_prompt, user_prompt


def build_ungrounded_prompt(
    question: str,
    project_name: str = "project",
) -> tuple[str, str]:
    """Build a prompt without any graph context for grounding comparison."""
    system_prompt = (
        "You are DevMap, a codebase architecture assistant. "
        "Answer the question about the project below. "
        "When describing relationships, state them clearly as '<Source> <type> <Target>' "
        "(for example: 'orders/service.py::create_order calls users/store.py::get')."
    )
    user_prompt = f"Project: {project_name}\n\nQuestion: {question}"
    return system_prompt, user_prompt


def build_grounded_fallback(question: str, context: dict) -> str:
    """Generate a plain-English graph-grounded explanation when Ollama is unavailable."""
    nodes = context.get("matched_nodes", [])
    facts = context.get("facts", [])

    if not nodes and not facts:
        return f"No matching symbols or relationships were found in the graph for: {question}"

    by_file: dict[str, list[str]] = {}
    for node in nodes:
        file_path = node["file"]
        by_file.setdefault(file_path, [])
        if node["type"] != "module":
            by_file[file_path].append(f"{node['name']} ({node['type']})")

    imports_by_file: dict[str, list[str]] = {}
    calls_list: list[str] = []
    for fact in facts:
        if fact["type"] == "imports":
            imports_by_file.setdefault(fact["source"], []).append(fact["target"])
        elif fact["type"] == "calls":
            calls_list.append(f"`{fact['source']}` calls `{fact['target']}`")

    lines: list[str] = ["1. Per file:"]
    for file_path, symbols in list(by_file.items())[:8]:
        parts: list[str] = []
        if symbols:
            parts.append(f"defines {', '.join(symbols[:6])}")
        else:
            parts.append("package/module entry file")
        imps = imports_by_file.get(file_path, [])
        if imps:
            parts.append(f"and uses {', '.join(imps[:5])}")
        lines.append(f"- `{file_path}`: {' '.join(parts)}.")

    lines.append("")
    lines.append("2. Flow:")
    if calls_list:
        lines.append(f"Execution flows through these connections: {'; '.join(calls_list[:5])}.")
    elif imports_by_file:
        flow_parts = [f"`{src}` depends on {', '.join(f'`{t}`' for t in tgts[:3])}" for src, tgts in list(imports_by_file.items())[:4]]
        lines.append(f"The files coordinate by importing: {'; '.join(flow_parts)}.")
    else:
        lines.append("These files are self-contained with no outgoing module dependencies detected.")

    return "\n".join(lines)


def build_module_summary(context: dict, files: list[str]) -> str:
    """Format a concise summary using only the selected files and their links."""
    nodes = context.get("matched_nodes", [])
    facts = context.get("facts", [])
    lines = ["Files"]
    for path in files:
        symbols = [n for n in nodes if n["file"] == path and n["type"] in {"function", "class"}]
        symbols.sort(key=lambda n: n["start_line"])
        doc = context.get("file_descriptions", {}).get(path)
        if doc:
            description = doc
        elif path.endswith("/__init__.py") and not symbols:
            description = "Initializes the Python package."
        elif symbols:
            names = [n["name"] for n in symbols]
            readable = ", ".join(names[:6])
            remaining = f" and {len(names) - 6} more" if len(names) > 6 else ""
            description = f"Defines {readable}{remaining}."
        else:
            description = "No functions or classes are defined."
        lines.append(f"• {path} — {description}")

    lines.extend(["", "Connections"])
    calls = [f for f in facts if f["type"] == "calls" and f["file"] != f["target_file"]]
    if calls:
        grouped: dict[str, list[str]] = {}
        for fact in calls:
            target = f"{fact['target'].split('::')[-1]} ({fact['target_file']})"
            targets = grouped.setdefault(fact["source"], [])
            if target not in targets:
                targets.append(target)
        for source, targets in list(grouped.items())[:6]:
            target_text = ", ".join(targets[:-1]) + " and " + targets[-1] if len(targets) > 1 else targets[0]
            lines.append(f"• {source.split('::')[-1]} calls {target_text}.")
        if len(grouped) > 6:
            lines.append(f"• {len(grouped) - 6} additional callers are in the map.")
    else:
        imports = [f for f in facts if f["type"] == "imports" and f["file"] != f["target_file"]]
        if imports:
            for fact in imports[:6]:
                lines.append(f"• {fact['file']} imports {fact['target_file']}.")
        else:
            lines.append("No cross-file calls or imports were resolved in the map.")
    return "\n".join(lines)
