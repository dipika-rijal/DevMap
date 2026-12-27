import networkx as nx

from backend.ai.context_retriever import retrieve_module_context
from backend.ai.prompt_builder import build_module_summary


def test_module_summary_keeps_external_files_out_of_file_list():
    graph = nx.MultiDiGraph()
    for node_id, path, name, kind in [
        ("a", "api/routes.py", "login", "function"),
        ("b", "auth/service.py", "sign_in", "function"),
        ("c", "utils/formatting.py", "short_id", "function"),
    ]:
        graph.add_node(node_id, id=node_id, file=path, name=name,
                       qualified_name=f"{path}::{name}", type=kind, start_line=1)
    graph.add_edge("a", "b", type="calls")
    graph.add_edge("b", "c", type="calls")
    context = retrieve_module_context(graph, ["api/routes.py"])
    context["file_descriptions"] = {"api/routes.py": "Handles request routing."}
    result = build_module_summary(context, ["api/routes.py"])
    assert "Handles request routing." in result
    assert "login calls sign_in (auth/service.py)" in result
    assert "short_id" not in result
    assert "utils/formatting.py" not in result
    assert result.count("• api/routes.py") == 1
