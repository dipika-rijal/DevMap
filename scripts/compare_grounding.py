import argparse
import csv
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.ai import (
    DEFAULT_MODEL,
    build_explanation_prompt,
    build_ungrounded_prompt,
    extract_claims,
    generate_response,
    retrieve_graph_context,
)
from backend.database import get_project, init_db, reconstruct_graph
from backend.graph_engine import build_symbol_graph
from backend.parser import extract_project_symbols, extract_relationships
from backend.project import create_project_metadata, scan_project_files, unwrap_project_folder, validate_project_folder
from backend.validation import validate_claims

RUNS_PER_MODE = 3
FIXED_TEMPERATURE = 0.2
RUN_SEEDS = (42, 43, 44)
CSV_COLUMNS = [
    "question",
    "mode",
    "run",
    "seed",
    "model",
    "answer",
    "total_claims",
    "supported",
    "contradicted",
    "unknown",
    "seconds",
]


def load_questions(questions_path: Path) -> list[str]:
    """Read non-empty, non-comment questions from a text file."""
    lines = questions_path.read_text(encoding="utf-8").splitlines()
    return [line.strip() for line in lines if line.strip() and not line.strip().startswith("#")]


def load_project_graph(project_path: str | None, project_id: str | None):
    """Build or load the symbol graph and project name for comparison."""
    if project_id:
        conn = init_db()
        info = get_project(conn, project_id)
        graph = reconstruct_graph(conn, project_id)
        if info is None or graph is None:
            raise ValueError(f"Project '{project_id}' was not found in the database.")
        return info["name"], graph

    if not project_path:
        raise ValueError("Provide either --project or --project-id.")

    root = unwrap_project_folder(validate_project_folder(project_path))
    files = scan_project_files(root)
    project = create_project_metadata(root, files)
    symbols, parsed_files = extract_project_symbols(files)
    relationships = extract_relationships(symbols, parsed_files)
    graph = build_symbol_graph(symbols, relationships)
    return project["name"], graph


def run_comparison(
    questions: list[str],
    project_name: str,
    graph,
    model: str | None = None,
    runs: int = RUNS_PER_MODE,
    temperature: float = FIXED_TEMPERATURE,
    seeds: tuple[int, ...] = RUN_SEEDS,
) -> list[dict]:
    """Run every question in both modes and validate each AI answer."""
    rows: list[dict] = []
    selected_model = (model or DEFAULT_MODEL).strip() or DEFAULT_MODEL

    for question in questions:
        for mode in ("with_graph", "without_graph"):
            for run_index in range(1, runs + 1):
                seed = seeds[run_index - 1] if run_index - 1 < len(seeds) else seeds[-1] + run_index - len(seeds)
                if mode == "with_graph":
                    context = retrieve_graph_context(graph, question)
                    system_prompt, user_prompt = build_explanation_prompt(
                        question,
                        context,
                        project_name=project_name,
                    )
                else:
                    system_prompt, user_prompt = build_ungrounded_prompt(
                        question,
                        project_name=project_name,
                    )

                started = time.perf_counter()
                llm_result = generate_response(
                    user_prompt,
                    system=system_prompt,
                    model=selected_model,
                    temperature=temperature,
                    seed=seed,
                )
                elapsed = round(time.perf_counter() - started, 3)

                if not llm_result["ok"] or not llm_result["response"]:
                    error_msg = llm_result["error"] or "Empty response from Ollama."
                    rows.append(
                        {
                            "question": question,
                            "mode": mode,
                            "run": run_index,
                            "seed": seed,
                            "model": llm_result["model"],
                            "answer": f"FAILED: {error_msg}",
                            "total_claims": "",
                            "supported": "",
                            "contradicted": "",
                            "unknown": "",
                            "seconds": elapsed,
                        }
                    )
                    continue

                answer = llm_result["response"]
                claims = extract_claims(answer)
                summary = validate_claims(graph, claims)["summary"]
                rows.append(
                    {
                        "question": question,
                        "mode": mode,
                        "run": run_index,
                        "seed": seed,
                        "model": llm_result["model"],
                        "answer": answer,
                        "total_claims": summary["total"],
                        "supported": summary["supported"],
                        "contradicted": summary["contradicted"],
                        "unknown": summary["unknown"],
                        "seconds": elapsed,
                    }
                )

    return rows


def write_csv(rows: list[dict], output_path: Path) -> None:
    """Write comparison rows to a CSV file."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)


def main() -> int:
    parser = argparse.ArgumentParser(description="Compare Ollama answers with and without graph context.")
    parser.add_argument("--questions", required=True, help="Path to a text file with one question per line.")
    parser.add_argument("--project", help="Path to the Python project folder to analyse.")
    parser.add_argument("--project-id", help="Saved project ID in DevMap's database.")
    parser.add_argument("--model", default=DEFAULT_MODEL, help=f"Ollama model name (default: {DEFAULT_MODEL}).")
    parser.add_argument("--output", default="grounding_comparison.csv", help="Output CSV file path.")
    args = parser.parse_args()

    questions = load_questions(Path(args.questions))
    if not questions:
        print("No questions found in file.", file=sys.stderr)
        return 1

    project_name, graph = load_project_graph(args.project, args.project_id)
    rows = run_comparison(questions, project_name, graph, model=args.model)
    write_csv(rows, Path(args.output))
    print(f"Wrote {len(rows)} rows to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
