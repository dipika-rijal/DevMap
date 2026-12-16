import networkx as nx


def build_symbol_graph(
    symbols: list[dict],
    relationships: list[dict],
) -> nx.MultiDiGraph:
    """Build a NetworkX MultiDiGraph from normalized symbols and relationships."""
    graph = nx.MultiDiGraph()
    unresolved: list[dict] = []

    for sym in symbols:
        graph.add_node(
            sym["id"],
            id=sym["id"],
            name=sym["name"],
            qualified_name=sym["qualified_name"],
            type=sym["type"],
            file=sym["file"],
            parent_id=sym.get("parent_id"),
            start_line=sym["start_line"],
            end_line=sym["end_line"],
        )

    for rel in relationships:
        source = rel.get("source")
        target = rel.get("target")
        if rel.get("resolved") and source in graph and target in graph:
            graph.add_edge(
                source,
                target,
                type=rel["type"],
                file=rel["file"],
                line=rel["line"],
                target_name=rel.get("target_name"),
            )
        else:
            unresolved.append(rel)

    graph.graph["unresolved_relationships"] = unresolved
    return graph


def graph_to_json(graph: nx.MultiDiGraph) -> dict:
    """Serialize a MultiDiGraph into JSON-friendly nodes, edges, and unresolved items."""
    nodes = [
        {
            "id": node_id,
            "name": data["name"],
            "qualified_name": data["qualified_name"],
            "type": data["type"],
            "file": data["file"],
            "parent_id": data.get("parent_id"),
            "start_line": data["start_line"],
            "end_line": data["end_line"],
        }
        for node_id, data in sorted(graph.nodes(data=True), key=lambda item: item[0])
    ]

    edges = [
        {
            "source": u,
            "target": v,
            "type": data["type"],
            "file": data["file"],
            "line": data["line"],
        }
        for u, v, data in sorted(
            graph.edges(data=True),
            key=lambda e: (e[0], e[1], e[2].get("type", ""), e[2].get("line", 0)),
        )
    ]

    return {
        "nodes": nodes,
        "edges": edges,
        "unresolved_relationships": list(graph.graph.get("unresolved_relationships", [])),
    }
