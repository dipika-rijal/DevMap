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


def build_grounded_fallback(question: str, context: dict) -> str:
    """Generate a deterministic graph-grounded explanation when Ollama is unavailable."""
    nodes = context.get("matched_nodes", [])
    facts = context.get("facts", [])

    if not nodes and not facts:
        return f"No matching symbols or relationships were found in the graph for: {question}"

    lines = ["Based on the analysed architecture graph:"]
    for node in nodes[:5]:
        lines.append(
            f"- `{node['qualified_name']}` ({node['type']}) is defined in `{node['file']}` "
            f"(lines {node['start_line']}-{node['end_line']})."
        )
    for fact in facts[:8]:
        lines.append(f"- `{fact['source']}` {fact['type']} `{fact['target']}`.")
    return "\n".join(lines)
