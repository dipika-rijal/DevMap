import csv
from pathlib import Path

from backend import app as app_module
from backend.ai import build_ungrounded_prompt
from backend.app import AnalyseRequest, ChatRequest, analyse, chat
from scripts.compare_grounding import CSV_COLUMNS, run_comparison, write_csv

SAMPLE_DIR = Path(__file__).resolve().parent / "sample_project"


def test_ungrounded_prompt_has_no_graph_facts_or_context_only_rule():
    system_prompt, user_prompt = build_ungrounded_prompt(
        "What does main.py call?",
        project_name="sample_project",
    )
    combined = f"{system_prompt}\n{user_prompt}".lower()
    assert "use only" not in combined
    assert "provided below" not in combined
    assert "relevant symbols" not in combined
    assert "verified graph relationships" not in combined
    assert "sample_project" in user_prompt
    assert "What does main.py call?" in user_prompt


def test_chat_without_graph_context_and_no_fallback_on_failure(monkeypatch, tmp_path):
    monkeypatch.setenv("DEVMAP_DB_PATH", str(tmp_path / "test.db"))
    app_module._db_conn = None

    analyse(AnalyseRequest(path=str(SAMPLE_DIR)))

    captured = {}

    def fake_generate(prompt, *, system="", model=None, temperature=None, seed=None):
        captured["prompt"] = prompt
        captured["system"] = system
        captured["temperature"] = temperature
        captured["seed"] = seed
        return {
            "ok": False,
            "model": model or "test-model",
            "response": "",
            "error": "Ollama unavailable",
        }

    monkeypatch.setattr(app_module, "generate_response", fake_generate)

    body = chat(
        ChatRequest(
            question="What does main.py call?",
            model="test-model",
            use_graph_context=False,
            allow_fallback=False,
            temperature=0.0,
            seed=42,
        )
    )
    assert body["ok"] is False
    assert body["fallback_used"] is False
    assert body["answer"] == ""
    assert body["context"]["facts_used"] == 0
    assert "Relevant symbols" not in captured["prompt"]
    assert captured["temperature"] == 0.0
    assert captured["seed"] == 42


def test_compare_grounding_runs_3_times_per_mode_and_records_failures(monkeypatch, tmp_path):
    from scripts import compare_grounding

    _, graph = compare_grounding.load_project_graph(str(SAMPLE_DIR), None)
    calls = []

    def fake_generate(prompt, *, system="", model=None, temperature=None, seed=None):
        calls.append({"prompt": prompt, "temperature": temperature, "seed": seed})
        if "Verified graph relationships:" not in prompt:
            return {
                "ok": False,
                "model": model,
                "response": "",
                "error": "Connection refused",
            }
        return {
            "ok": True,
            "model": model,
            "response": "main.py imports helpers.",
            "error": None,
        }

    monkeypatch.setattr(compare_grounding, "generate_response", fake_generate)

    rows = run_comparison(["What does run call?"], "sample_project", graph, model="qwen3.5:9b")
    assert len(rows) == 6
    assert all(c["temperature"] == 0.2 for c in calls)

    with_rows = [r for r in rows if r["mode"] == "with_graph"]
    without_rows = [r for r in rows if r["mode"] == "without_graph"]
    assert [r["run"] for r in with_rows] == [1, 2, 3]
    assert [r["run"] for r in without_rows] == [1, 2, 3]
    assert [r["seed"] for r in with_rows] == [42, 43, 44]
    assert [r["seed"] for r in without_rows] == [42, 43, 44]
    assert all(r["supported"] == 1 and r["total_claims"] == 1 for r in with_rows)
    assert all(r["answer"].startswith("FAILED:") and r["total_claims"] == "" for r in without_rows)

    csv_path = tmp_path / "out.csv"
    write_csv(rows, csv_path)
    with csv_path.open("r", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        assert reader.fieldnames == CSV_COLUMNS
        assert len(list(reader)) == 6
