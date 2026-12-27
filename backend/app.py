from pathlib import Path
import ast

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .ai import (
    build_explanation_prompt,
    build_grounded_fallback,
    build_ungrounded_prompt,
    extract_claims,
    generate_response,
    retrieve_graph_context,
)
from .database import (
    get_project,
    init_db,
    list_projects,
    reconstruct_graph,
    save_analysis,
)
from .graph import build_graph
from .graph_engine import build_symbol_graph, graph_to_json
from .parser import extract_project_symbols, extract_relationships
from .project import (
    create_project_metadata,
    scan_project_files,
    scan_single_file,
    unwrap_project_folder,
    validate_project_folder,
)
from .validation import validate_claims
from .ai.context_retriever import retrieve_module_context
from .ai.prompt_builder import build_module_summary

app = FastAPI(title="DevMap Analyser")
analysed_root: Path | None = None
analysed_files: set[str] = set()
analysed_project: dict | None = None
analysed_symbol_graph = None
_db_conn = None


def _get_db():
    global _db_conn
    if _db_conn is None:
        _db_conn = init_db()
    return _db_conn


@app.get("/health")
def health():
    return {"status": "ok"}


class AnalyseRequest(BaseModel):
    path: str


class SourceRequest(BaseModel):
    path: str
    start_line: int = 1
    end_line: int = 100


class ChatRequest(BaseModel):
    question: str
    project_id: str | None = None
    focus_file: str | None = None
    summary_files: list[str] | None = None
    model: str | None = None
    use_graph_context: bool = True
    allow_fallback: bool = True
    temperature: float | None = None
    seed: int | None = None


@app.post("/analyse")
def analyse(request: AnalyseRequest):
    global analysed_root, analysed_files, analysed_project, analysed_symbol_graph

    try:
        if not isinstance(request.path, str) or not request.path.strip():
            raise ValueError("Project folder path is required.")
        candidate = Path(request.path).expanduser().resolve(strict=True)
        if candidate.is_file():
            root = candidate.parent
            files = scan_single_file(candidate)
            project = create_project_metadata(
                root,
                files,
                project_name=candidate.name,
                root_path=str(candidate),
            )
        else:
            root = unwrap_project_folder(validate_project_folder(request.path))
            files = scan_project_files(root)
            project = create_project_metadata(root, files)
        module_graph = build_graph(files)

        symbols, parsed_files = extract_project_symbols(files)
        relationships = extract_relationships(symbols, parsed_files)
        symbol_graph = build_symbol_graph(symbols, relationships)
        symbol_graph_json = graph_to_json(symbol_graph)

        save_analysis(_get_db(), project, files, symbols, relationships)
    except (OSError, RuntimeError, ValueError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    analysed_root = root
    analysed_files = set(files)
    analysed_project = project
    analysed_symbol_graph = symbol_graph
    return {
        "project": project,
        "symbol_graph": symbol_graph_json,
        **module_graph,
    }


@app.get("/projects")
def projects_list():
    return {"projects": list_projects(_get_db())}


@app.get("/projects/{project_id}")
def project_detail(project_id: str):
    project = get_project(_get_db(), project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


@app.get("/projects/{project_id}/graph")
def project_graph(project_id: str):
    graph = reconstruct_graph(_get_db(), project_id)
    if graph is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return graph_to_json(graph)


@app.post("/chat")
def chat(request: ChatRequest):
    if not request.question.strip():
        raise HTTPException(status_code=400, detail="Question is required.")

    graph = None
    project_name = "project"
    if request.project_id:
        project_info = get_project(_get_db(), request.project_id)
        if project_info is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        project_name = project_info["name"]
        graph = reconstruct_graph(_get_db(), request.project_id)
    elif analysed_symbol_graph is not None:
        graph = analysed_symbol_graph
        if analysed_project:
            project_name = analysed_project["name"]

    if graph is None:
        raise HTTPException(status_code=409, detail="Analyse a project before asking questions.")

    summary_files = request.summary_files if request.use_graph_context else None
    if request.use_graph_context:
        context = retrieve_module_context(graph, summary_files) if summary_files is not None else retrieve_graph_context(
            graph,
            request.question,
            focus_file=request.focus_file,
        )
        if summary_files is not None and analysed_project and analysed_root and (
            not request.project_id or request.project_id == analysed_project["id"]
        ):
            descriptions = {}
            for path in summary_files:
                if path not in analysed_files:
                    continue
                try:
                    tree = ast.parse((analysed_root / path).read_text(encoding="utf-8"))
                except (OSError, UnicodeError, SyntaxError):
                    continue
                doc = ast.get_docstring(tree)
                if doc:
                    descriptions[path] = " ".join(doc.split("\n\n")[0].split())
            context["file_descriptions"] = descriptions
        system_prompt, user_prompt = build_explanation_prompt(
            request.question,
            context,
            project_name=project_name,
        )
        if summary_files is not None:
            system_prompt += (
                " Summarize only the requested module. Use plain language. "
                "Return two sections headed Files and Connections. Give each file a short role, "
                "then explain how the files collaborate. Distinguish inferred roles from verified calls. "
                "Avoid listing every symbol or repeating paths outside the module as its own files."
            )
            user_prompt += f"\n\nModule files: {', '.join(summary_files)}"
            for path, description in context.get("file_descriptions", {}).items():
                user_prompt += f"\n{path}: {description}"
    else:
        context = {"matched_nodes": [], "facts": []}
        system_prompt, user_prompt = build_ungrounded_prompt(
            request.question,
            project_name=project_name,
        )

    llm_result = generate_response(
        user_prompt,
        system=system_prompt,
        model=request.model,
        temperature=request.temperature,
        seed=request.seed,
    )

    ai_ok = bool(llm_result["ok"] and llm_result["response"])
    if ai_ok:
        fallback_used = False
        answer = llm_result["response"]
    elif request.allow_fallback and request.use_graph_context:
        fallback_used = True
        answer = build_module_summary(context, summary_files) if summary_files is not None else build_grounded_fallback(request.question, context)
    else:
        fallback_used = False
        answer = ""

    claims = extract_claims(answer) if answer else []
    validation = validate_claims(graph, claims)

    return {
        "ok": ai_ok,
        "answer": answer,
        "model": llm_result["model"],
        "fallback_used": fallback_used,
        "error": llm_result["error"],
        "context": {
            "matched_nodes": len(context["matched_nodes"]),
            "facts_used": len(context["facts"]),
        },
        "validation": validation,
    }


@app.post("/source")
def source(request: SourceRequest):
    if analysed_root is None:
        raise HTTPException(status_code=409, detail="Analyse a folder before requesting source.")
    if request.start_line < 1 or request.end_line < request.start_line:
        raise HTTPException(status_code=400, detail="The source line range is invalid.")

    requested_path = Path(request.path)
    if requested_path.is_absolute():
        raise HTTPException(status_code=403, detail="Source paths must stay inside the analysed folder.")

    try:
        resolved = (analysed_root / requested_path).resolve(strict=True)
    except (OSError, RuntimeError, ValueError) as error:
        raise HTTPException(status_code=404, detail="The source file could not be read.") from error

    if not resolved.is_relative_to(analysed_root):
        raise HTTPException(status_code=403, detail="Source paths must stay inside the analysed folder.")

    relative_path = resolved.relative_to(analysed_root).as_posix()
    if relative_path not in analysed_files or not resolved.is_file():
        raise HTTPException(status_code=404, detail="The source file was not included in the analysis.")

    try:
        lines = resolved.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError) as error:
        raise HTTPException(status_code=400, detail="The source file is not readable as text.") from error

    return {
        "path": relative_path,
        "start_line": request.start_line,
        "end_line": min(request.end_line, len(lines)),
        "lines": lines[request.start_line - 1 : request.end_line],
    }
