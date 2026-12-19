from collections import deque
import networkx as nx


def get_node(graph: nx.MultiDiGraph, node_id: str) -> dict | None:
    """Return node attributes for a given symbol ID, or None if not found."""
    if node_id not in graph:
        return None
    return dict(graph.nodes[node_id])


def find_nodes(
    graph: nx.MultiDiGraph,
    *,
    name: str | None = None,
    symbol_type: str | None = None,
    file: str | None = None,
) -> list[dict]:
    """Filter graph nodes by name, symbol type, and/or file path."""
    results: list[dict] = []
    for _, data in sorted(graph.nodes(data=True), key=lambda item: item[0]):
        if name is not None and data.get("name") != name:
            continue
        if symbol_type is not None and data.get("type") != symbol_type:
            continue
        if file is not None and data.get("file") != file:
            continue
        results.append(dict(data))
    return results


def get_neighbors(
    graph: nx.MultiDiGraph,
    node_id: str,
    *,
    direction: str = "out",
    rel_type: str | None = None,
) -> list[dict]:
    """Return neighbor records connected to node_id with edge metadata."""
    if node_id not in graph:
        return []

    neighbors: list[dict] = []
    if direction in {"out", "both"}:
        for _, target, data in graph.out_edges(node_id, data=True):
            if rel_type is not None and data.get("type") != rel_type:
                continue
            neighbors.append(
                {
                    "direction": "out",
                    "type": data.get("type"),
                    "line": data.get("line"),
                    "node": dict(graph.nodes[target]),
                }
            )

    if direction in {"in", "both"}:
        for source, _, data in graph.in_edges(node_id, data=True):
            if rel_type is not None and data.get("type") != rel_type:
                continue
            neighbors.append(
                {
                    "direction": "in",
                    "type": data.get("type"),
                    "line": data.get("line"),
                    "node": dict(graph.nodes[source]),
                }
            )

    return neighbors


def traverse_bfs(
    graph: nx.MultiDiGraph,
    start_id: str,
    *,
    max_depth: int = 3,
    rel_types: set[str] | None = None,
) -> list[dict]:
    """Breadth-first traversal from start_id up to max_depth hops."""
    if start_id not in graph:
        return []

    visited: set[str] = {start_id}
    queue: deque[tuple[str, int, list[str]]] = deque([(start_id, 0, [start_id])])
    results: list[dict] = []

    while queue:
        current, depth, path = queue.popleft()
        if depth >= max_depth:
            continue
        for _, target, data in graph.out_edges(current, data=True):
            if rel_types is not None and data.get("type") not in rel_types:
                continue
            if target in visited:
                continue
            visited.add(target)
            next_path = [*path, target]
            results.append(
                {
                    "depth": depth + 1,
                    "path": next_path,
                    "via_type": data.get("type"),
                    "node": dict(graph.nodes[target]),
                }
            )
            queue.append((target, depth + 1, next_path))

    return results


def shortest_path(
    graph: nx.MultiDiGraph,
    source_id: str,
    target_id: str,
) -> list[str] | None:
    """Return the shortest directed path of symbol IDs, or None if unreachable."""
    if source_id not in graph or target_id not in graph:
        return None
    try:
        return nx.shortest_path(graph, source=source_id, target=target_id)
    except nx.NetworkXNoPath:
        return None
