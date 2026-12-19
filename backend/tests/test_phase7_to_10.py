from pathlib import Path
import time

from fastapi import HTTPException
import pytest

from backend import app as backend_app
from backend.ai import (
    build_explanation_prompt,
    extract_claims,
    generate_response,
    retrieve_graph_context,
)
from backend.graph_engine import build_symbol_graph
from backend.parser import extract_project_symbols, extract_relationships
from backend.project import read_project_files
from backend.validation import validate_claims

SHOPFLOW_ROOT = Path(__file__).resolve().parents[2] / "sample-project" / "shopflow"


@pytest.fixture
def isolated_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_devmap.db"
    monkeypatch.setenv("DEVMAP_DB_PATH", str(db_file))
    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None
    yield db_file
    if backend_app._db_conn is not None:
        backend_app._db_conn.close()
        backend_app._db_conn = None


def test_phase7_api_endpoints_and_persistence(isolated_db):
    analysed = backend_app.analyse(backend_app.AnalyseRequest(path=str(SHOPFLOW_ROOT)))
    project_id = analysed["project"]["id"]

    assert analysed["project"]["name"] == "shopflow"
    assert len(analysed["symbol_graph"]["nodes"]) > 0

    listed = backend_app.projects_list()
    assert len(listed["projects"]) == 1
    assert listed["projects"][0]["id"] == project_id

    detail = backend_app.project_detail(project_id)
    assert detail["name"] == "shopflow"
    assert detail["latest_run"]["total_symbols"] == len(analysed["symbol_graph"]["nodes"])

    graph_json = backend_app.project_graph(project_id)
    assert len(graph_json["nodes"]) == len(analysed["symbol_graph"]["nodes"])
    assert len(graph_json["edges"]) == len(analysed["symbol_graph"]["edges"])

    src = backend_app.source(backend_app.SourceRequest(path="main.py", start_line=1, end_line=5))
    assert src["path"] == "main.py"
    assert len(src["lines"]) >= 1

    with pytest.raises(HTTPException) as exc:
        backend_app.project_detail("missing_id")
    assert exc.value.status_code == 404


def test_phase8_context_prompt_and_ollama_error_handling():
    files = read_project_files(str(SHOPFLOW_ROOT))
    symbols, parsed_files = extract_project_symbols(files)
    rels = extract_relationships(symbols, parsed_files)
    graph = build_symbol_graph(symbols, rels)

    context = retrieve_graph_context(graph, "How does create_order work?")
    assert any(n["name"] == "create_order" for n in context["matched_nodes"])
    assert len(context["facts"]) > 0

    system_prompt, user_prompt = build_explanation_prompt(
        "How does create_order work?",
        context,
        project_name="shopflow",
    )
    assert "ONLY the verified symbols" in system_prompt
    assert "orders/service.py::create_order" in user_prompt

    # Unreachable local port must fail gracefully instead of raising
    res = generate_response("hello", base_url="http://127.0.0.1:1", timeout=0.5)
    assert res["ok"] is False
    assert res["error"]


def test_phase9_claim_extraction_and_graph_validation():
    files = read_project_files(str(SHOPFLOW_ROOT))
    symbols, parsed_files = extract_project_symbols(files)
    rels = extract_relationships(symbols, parsed_files)
    graph = build_symbol_graph(symbols, rels)

    ai_text = (
        "`orders/service.py::create_order` instantiates `Order`. "
        "`orders/service.py::create_order` calls `users/store.py::get`. "
        "`orders/models.py::Order` is defined in `users/models.py`. "
        "`orders/service.py::create_order` calls `users/store.py::create`. "
        "`GhostService` calls `NonExistent.run`."
    )
    claims = extract_claims(ai_text)
    assert len(claims) == 5

    result = validate_claims(graph, claims)
    statuses = [c["status"] for c in result["claims"]]
    assert statuses == ["supported", "supported", "contradicted", "unknown", "unknown"]
    assert result["summary"]["supported"] == 2
    assert result["summary"]["contradicted"] == 1
    assert result["summary"]["unknown"] == 2
    assert result["summary"]["status"] == "contradicted"


def test_phase8_and_9_chat_endpoint_with_mocked_and_fallback_ollama(isolated_db, monkeypatch):
    analysed = backend_app.analyse(backend_app.AnalyseRequest(path=str(SHOPFLOW_ROOT)))
    project_id = analysed["project"]["id"]

    # 1. Mocked Ollama returning a valid claim
    monkeypatch.setattr(
        backend_app,
        "generate_response",
        lambda prompt, **kwargs: {
            "ok": True,
            "model": "qwen2.5-coder:7b",
            "response": "orders/service.py::create_order instantiates orders/models.py::Order.",
            "error": None,
        },
    )
    chat_res = backend_app.chat(
        backend_app.ChatRequest(question="What does create_order instantiate?", project_id=project_id)
    )
    assert chat_res["fallback_used"] is False
    assert chat_res["validation"]["summary"]["status"] == "verified"
    assert chat_res["validation"]["summary"]["supported"] == 1

    # 2. Offline Ollama falls back to grounded graph summary and still validates
    monkeypatch.setattr(
        backend_app,
        "generate_response",
        lambda prompt, **kwargs: {
            "ok": False,
            "model": "qwen2.5-coder:7b",
            "response": "",
            "error": "connection refused",
        },
    )
    fallback_res = backend_app.chat(
        backend_app.ChatRequest(question="Explain create_order", project_id=project_id)
    )
    assert fallback_res["fallback_used"] is True
    assert "orders/service.py::create_order" in fallback_res["answer"]
    assert fallback_res["validation"]["summary"]["contradicted"] == 0


def test_phase10_shopflow_analysis_performance(isolated_db):
    start = time.perf_counter()
    res = backend_app.analyse(backend_app.AnalyseRequest(path=str(SHOPFLOW_ROOT)))
    elapsed = time.perf_counter() - start

    assert elapsed < 2.0
    assert res["project"]["python_files"] >= 20
    assert len(res["symbol_graph"]["nodes"]) > 50
    assert len(res["symbol_graph"]["edges"]) > 50
