import re
import networkx as nx

from backend.graph_engine import get_neighbors

_STOPWORDS = {
    "what", "where", "when", "which", "who", "how", "does", "do", "is", "are",
    "the", "a", "an", "in", "on", "of", "to", "for", "with", "this", "that",
    "explain", "show", "tell", "me", "about", "code", "file", "function", "class",
}


def _extract_keywords(question: str) -> list[str]:
    tokens = re.findall(r"[A-Za-z0-9_./-]+", question.lower())
    return [t for t in tokens if len(t) >= 2 and t not in _STOPWORDS]


def retrieve_graph_context(
    graph: nx.MultiDiGraph,
    question: str,
    *,
    focus_file: str | None = None,
    max_nodes: int = 12,
) -> dict:
    """Retrieve relevant symbol nodes and relationship facts from the graph for a question."""
    keywords = _extract_keywords(question)
    scored: list[tuple[int, dict]] = []

    for _, data in graph.nodes(data=True):
        name = data.get("name", "").lower()
        qname = data.get("qualified_name", "").lower()
        file_path = data.get("file", "").lower()

        score = 0
        if focus_file and data.get("file") == focus_file:
            score += 3

        for kw in keywords:
            if kw == name:
                score += 10
            elif kw in name:
                score += 5
            elif kw in qname or kw in file_path:
                score += 3

        if score > 0:
            scored.append((score, dict(data)))

    scored.sort(key=lambda item: (-item[0], item[1]["id"]))
    matched_nodes = [node for _, node in scored[:max_nodes]]

    if not matched_nodes:
        # Fall back to top module nodes so the prompt always has structural context
        matched_nodes = [
            dict(data)
            for _, data in sorted(graph.nodes(data=True), key=lambda x: x[0])
            if data.get("type") == "module"
        ][:max_nodes]

    seen_facts: set[tuple[str, str, str]] = set()
    facts: list[dict] = []

    for node in matched_nodes:
        for edge in get_neighbors(graph, node["id"], direction="both"):
            target_node = edge["node"]
            if edge["direction"] == "out":
                src_label = node["qualified_name"]
                tgt_label = target_node["qualified_name"]
            else:
                src_label = target_node["qualified_name"]
                tgt_label = node["qualified_name"]

            rel_type = edge["type"]
            key = (src_label, rel_type, tgt_label)
            if key in seen_facts:
                continue
            seen_facts.add(key)
            facts.append(
                {
                    "source": src_label,
                    "type": rel_type,
                    "target": tgt_label,
                    "file": node["file"],
                    "line": edge.get("line"),
                }
            )

    return {
        "matched_nodes": matched_nodes,
        "facts": facts[:40],
    }


def retrieve_module_context(graph: nx.MultiDiGraph, files: list[str]) -> dict:
    """Collect facts originating in the requested module's files."""
    selected = set(files)
    nodes = [dict(data) for _, data in graph.nodes(data=True) if data.get("file") in selected]
    facts = []
    seen = set()
    for node in nodes:
        for edge in get_neighbors(graph, node["id"], direction="out"):
            target = edge["node"]
            key = (node["qualified_name"], edge["type"], target["qualified_name"])
            if key in seen:
                continue
            seen.add(key)
            facts.append({
                "source": key[0], "type": key[1], "target": key[2],
                "file": node["file"], "target_file": target["file"],
            })
    return {"matched_nodes": nodes, "facts": facts}
