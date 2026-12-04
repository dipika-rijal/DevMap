import hashlib
import os
from pathlib import Path

import pathspec


SKIPPED_DIRECTORIES = {".git", "node_modules", "dist", "build", "__pycache__"}


def _raise_walk_error(error: OSError) -> None:
    raise error


def _is_secret(path: Path) -> bool:
    return any(part == ".env" or part.startswith(".env.") for part in path.parts)


def _is_gitignored(path: Path, root: Path, ignore_files: dict[Path, list]) -> bool:
    relative_path = path.relative_to(root)
    ignore_bases = [root, *reversed(relative_path.parents)]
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


def read_project_files(folder: str) -> dict[str, dict[str, str]]:
    root = Path(folder).expanduser().resolve(strict=True)
    if not root.is_dir():
        raise ValueError("The path must point to a folder.")

    ignore_files = {}
    results = {}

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
