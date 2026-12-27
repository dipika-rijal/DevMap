# DevMap Codebase Explorer

DevMap is a desktop application that helps new developers understand an unfamiliar codebase quickly. It shows a project's modules and their dependencies as an interactive map, and gives a suggested reading order for each module. Every statement is tagged as **static** (measured from the code) or **AI generated** (written by a local model), so users can see what is fact and what is interpretation.

DevMap analyses Python projects locally. The desktop app starts and stops its Python backend automatically.

## How to open the program

### Option 1: Install the app (Windows)

1. Go to the **Releases** page of this repository.
2. Download `DevMap Codebase Explorer Setup 1.0.0.exe`.
3. Run the installer and follow the steps.
4. Open **DevMap Codebase Explorer** from the Start menu or the desktop shortcut.

### Option 2: Run from the source code

Requirements: [Node.js](https://nodejs.org/) 22, Python, and pnpm (`npm install -g pnpm`).

    git clone https://github.com/dipika-rijal/DevMap.git
    cd DevMap
    pnpm install
    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
    pnpm start

Use `pnpm start` or `pnpm dev` to launch the desktop window and frontend together. Electron starts the backend automatically and stops it when you close the app. Use `pnpm web:dev` only for a browser preview.
