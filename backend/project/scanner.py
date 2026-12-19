import hashlib
import os
from pathlib import Path

import pathspec

from .loader import validate_project_folder


SKIPPED_DIRECTORIES = {
    ".git",
    "node_modules",
    "dist",
    "build",
    "__pycache__",
    ".venv",
    "venv",
    ".mypy_cache",
    ".pytest_cache",
}


def _raise_walk_error(error: OSError) -> None:
    raise error


def _is_secret(path: Path) -> bool:
    return any(part == ".env" or part.startswith(".env.") for part in path.parts)


def _is_gitignored(path: Path, root: Path, ignore_files: dict[Path, list]) -> bool:
    relative_path = path.relative_to(root)
    ignore_bases = [root / parent for parent in reversed(relative_path.parents)]
    ignored = False

    for base in ignore_bases:
        if base not in ignore_files:
            gitignore = base / ".gitignore"
            if gitignore.is_file():
                patterns = gitignore.read_text(encoding="utf-8", errors="ignore").splitlines()
                ignore_files[base] = pathspec.PathSpec.from_lines("gitwildmatch", patterns).patterns
            else:
                ignore_files[base] = []

        relative_to_base = path.relative_to(base).as_posix()
        for pattern in ignore_files[base]:
            match = pattern.match_file(relative_to_base)
            if match is not None:
                ignored = match

    return ignored


def scan_project_files(root: Path) -> dict[str, dict[str, str]]:
    """Scan a validated project folder and return readable source files."""
    ignore_files: dict[Path, list] = {}
    results: dict[str, dict[str, str]] = {}

    for current, directories, filenames in os.walk(
        root, followlinks=False, onerror=_raise_walk_error
    ):
        current_path = Path(current)
        kept_directories = []

        for name in directories:
            directory = current_path / name
            resolved = directory.resolve()
            if not resolved.is_relative_to(root):
                raise ValueError(f"Path resolves outside the selected folder: {directory}")
            if name not in SKIPPED_DIRECTORIES and not directory.is_symlink():
                kept_directories.append(name)

        directories[:] = kept_directories

        for name in filenames:
            file_path = current_path / name
            resolved = file_path.resolve()
            if not resolved.is_relative_to(root):
                raise ValueError(f"Path resolves outside the selected folder: {file_path}")

            relative_path = file_path.relative_to(root).as_posix()
            if _is_secret(file_path.relative_to(root)) or _is_gitignored(
                file_path, root, ignore_files
            ):
                continue

            try:
                content = file_path.read_bytes()
                text = content.decode("utf-8")
            except (OSError, UnicodeDecodeError):
                continue

            if b"\0" in content:
                continue

            results[relative_path] = {
                "sha256": hashlib.sha256(content).hexdigest(),
                "content": text,
            }

    return results


def _contains_python_files(directory: Path) -> bool:
    for current, directories, filenames in os.walk(directory, followlinks=False):
        directories[:] = [
            name
            for name in directories
            if name not in SKIPPED_DIRECTORIES
            and not name.startswith(".")
            and not (Path(current) / name).is_symlink()
        ]
        if any(name.endswith(".py") for name in filenames):
            return True
    return False


def unwrap_project_folder(root: Path, max_depth: int = 5) -> Path:
    """Descend through single-child wrapper folders that hold no root Python files."""
    current = root
    for _ in range(max_depth):
        entries = list(current.iterdir())
        if any(entry.is_file() and entry.suffix == ".py" for entry in entries):
            break

        subdirs = [
            entry
            for entry in entries
            if entry.is_dir()
            and not entry.is_symlink()
            and entry.name not in SKIPPED_DIRECTORIES
            and not entry.name.startswith(".")
        ]
        if len(subdirs) != 1 or not _contains_python_files(subdirs[0]):
            break
        current = subdirs[0]

    return current


def scan_single_file(file_path: Path) -> dict[str, dict[str, str]]:
    """Read a single local file into the same shape as scan_project_files."""
    if _is_secret(Path(file_path.name)):
        return {}

    try:
        content = file_path.read_bytes()
        text = content.decode("utf-8")
    except (OSError, UnicodeDecodeError):
        return {}

    if b"\0" in content:
        return {}

    return {
        file_path.name: {
            "sha256": hashlib.sha256(content).hexdigest(),
            "content": text,
        }
    }


def read_project_files(folder: str) -> dict[str, dict[str, str]]:
    """Validate a local project folder and scan its readable files."""
    root = validate_project_folder(folder)
    return scan_project_files(root)
