from datetime import datetime, timezone
import hashlib
from pathlib import Path


def validate_project_folder(folder: str) -> Path:
    """Validate and resolve a local project folder path."""
    if not isinstance(folder, str) or not folder.strip():
        raise ValueError("Project folder path is required.")

    root = Path(folder).expanduser().resolve(strict=True)
    if not root.is_dir():
        raise ValueError("The path must point to a folder.")
    return root


def create_project_metadata(
    root: Path,
    files: dict[str, dict[str, str]],
    *,
    project_name: str | None = None,
    root_path: str | None = None,
) -> dict:
    """Build project metadata for an analysed local folder or file."""
    normalized_root = root_path if root_path is not None else str(root)
    project_id = hashlib.sha256(normalized_root.encode("utf-8")).hexdigest()[:12]
    python_files = sum(1 for rel_path in files if rel_path.endswith(".py"))
    total_lines = sum(
        len(file_info["content"].splitlines())
        for file_info in files.values()
    )

    return {
        "id": project_id,
        "name": project_name or root.name or normalized_root,
        "root_path": normalized_root,
        "total_files": len(files),
        "python_files": python_files,
        "total_lines": total_lines,
        "analysed_at": datetime.now(timezone.utc).isoformat(),
    }
