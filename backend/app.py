from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .analyser import read_project_files
from .graph import build_graph

app = FastAPI(title="DevMap Analyser")
analysed_root: Path | None = None
analysed_files: set[str] = set()


@app.get("/health")
def health():
    return {"status": "ok"}


class AnalyseRequest(BaseModel):
    path: str


class SourceRequest(BaseModel):
    path: str
    start_line: int = 1
    end_line: int = 100


@app.post("/analyse")
def analyse(request: AnalyseRequest):
    global analysed_root, analysed_files

    try:
        root = Path(request.path).expanduser().resolve(strict=True)
        files = read_project_files(str(root))
        result = build_graph(files)
    except (OSError, RuntimeError, ValueError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    analysed_root = root
    analysed_files = set(files)
    return result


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
