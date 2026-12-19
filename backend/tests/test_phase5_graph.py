from pathlib import Path

from backend.graph_engine import (
    build_symbol_graph,
    find_nodes,
    get_neighbors,
    get_node,
    graph_to_json,
    shortest_path,
    traverse_bfs,
)
from backend.parser import (
    extract_project_symbols,
    extract_relationships,
    extract_symbols,
    parse_source,
)
from backend.project import read_project_files

SHOPFLOW_ROOT = Path(__file__).resolve().parents[2] / "sample-project" / "shopflow"


def test_preserves_multiple_edge_types_and_serializes_json():
    parsed_files = {
        "app.py": parse_source(
            """\
class Service:
    pass

def run():
    s = Service()
    return s
""",
            "app.py",
        )
    }
    symbols = extract_symbols(parsed_files)
    rels = extract_relationships(symbols, parsed_files)
    # Add a second relationship between run -> Service to verify MultiDiGraph
    run_sym = next(s for s in symbols if s["name"] == "run")
    svc_sym = next(s for s in symbols if s["name"] == "Service")
    rels.append(
        {
            "source": run_sym["id"],
            "target": svc_sym["id"],
            "target_name": "Service",
            "type": "calls",
            "resolved": True,
            "file": "app.py",
            "line": 5,
        }
    )

    graph = build_symbol_graph(symbols, rels)
    payload = graph_to_json(graph)

    assert len(payload["nodes"]) == 3
    assert any(n["id"] == svc_sym["id"] and n["name"] == "Service" and n["type"] == "class" for n in payload["nodes"])

    run_to_svc_types = {
        e["type"]
        for e in payload["edges"]
        if e["source"] == run_sym["id"] and e["target"] == svc_sym["id"]
    }
    assert run_to_svc_types == {"instantiates", "calls"}


def test_graph_queries_and_traversal_on_shopflow():
    files = read_project_files(str(SHOPFLOW_ROOT))
    symbols, parsed_files = extract_project_symbols(files)
    rels = extract_relationships(symbols, parsed_files)
    graph = build_symbol_graph(symbols, rels)

    create_order = find_nodes(graph, name="create_order", file="orders/service.py")[0]
    order_cls = find_nodes(graph, name="Order", symbol_type="class")[0]

    assert get_node(graph, create_order["id"])["qualified_name"] == "orders/service.py::create_order"

    out_neighbors = get_neighbors(graph, create_order["id"], direction="out", rel_type="instantiates")
    assert any(item["node"]["id"] == order_cls["id"] for item in out_neighbors)

    reachable = traverse_bfs(graph, create_order["id"], max_depth=2)
    assert any(item["node"]["id"] == order_cls["id"] and item["depth"] == 1 for item in reachable)

    path = shortest_path(graph, create_order["id"], order_cls["id"])
    assert path == [create_order["id"], order_cls["id"]]
