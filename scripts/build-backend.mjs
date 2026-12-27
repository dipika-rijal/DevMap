import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const venvPython =
  process.platform === "win32"
    ? path.join(root, ".venv", "Scripts", "python.exe")
    : path.join(root, ".venv", "bin", "python");
const pythonCmd = fs.existsSync(venvPython) ? venvPython : "python";

const args = [
  "-m",
  "PyInstaller",
  "--noconfirm",
  "--onedir",
  "--console",
  "--name",
  "devmap-backend",
  "--distpath",
  path.join(root, "dist-backend"),
  "--workpath",
  path.join(root, "build-backend"),
  "--specpath",
  path.join(root, "build-backend"),
  "--collect-all",
  "tree_sitter",
  "--collect-all",
  "tree_sitter_python",
  "--collect-submodules",
  "uvicorn",
  path.join(root, "backend", "server.py"),
];

console.log(`Building backend with ${pythonCmd}...`);
const result = spawnSync(pythonCmd, args, { stdio: "inherit", cwd: root });
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
