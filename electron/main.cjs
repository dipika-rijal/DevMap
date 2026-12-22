const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { execFile, spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const { autoUpdater } = require("electron-updater");

const isDev = process.env.NODE_ENV === "development";
const BACKEND_HOST = "127.0.0.1";
const BACKEND_PORT = 8000;
const BACKEND_URL = `http://${BACKEND_HOST}:${BACKEND_PORT}`;
const HEALTH_TIMEOUT_MS = 15000;
const HEALTH_POLL_MS = 250;

const DEFAULT_LOCAL_UPDATE_DIR = app.isPackaged
  ? "c:\\Users\\L O Q\\Desktop\\DevMap Codebase Explorer\\dist-electron"
  : path.join(__dirname, "../dist-electron");

let mainWindow;
let backendProcess = null;
let backendError = null;
let lastUpdaterStatus = { state: "idle" };
let localServer = null;
let localServerDir = null;
let localServerUrl = null;
let watchedYmlPath = null;

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.disableWebInstaller = true;

function sendUpdaterStatus(payload) {
  lastUpdaterStatus = payload;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("updater:status", payload);
  }
}

autoUpdater.on("checking-for-update", () => {
  sendUpdaterStatus({ state: "checking" });
});

autoUpdater.on("update-available", (info) => {
  sendUpdaterStatus({ state: "available", version: info.version });
});

autoUpdater.on("update-not-available", (info) => {
  sendUpdaterStatus({ state: "not-available", version: info.version });
});

autoUpdater.on("download-progress", (progress) => {
  sendUpdaterStatus({ state: "downloading", percent: Math.round(progress.percent) });
});

autoUpdater.on("update-downloaded", (info) => {
  sendUpdaterStatus({ state: "downloaded", version: info.version });
});

autoUpdater.on("error", (err) => {
  sendUpdaterStatus({ state: "error", message: err?.message || "Update check failed." });
});

function isHttpUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value.trim());
}

function ensureLocalUpdateServer(dir) {
  const resolvedDir = path.resolve(dir);
  if (localServer && localServerDir === resolvedDir && localServerUrl) {
    return Promise.resolve(localServerUrl);
  }

  return new Promise((resolve, reject) => {
    if (localServer) {
      localServer.close();
      localServer = null;
      localServerUrl = null;
    }

    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      const safeName = path.basename(urlPath);
      if (!safeName || safeName === "." || safeName === "..") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const filePath = path.join(resolvedDir, safeName);
      if (!filePath.startsWith(resolvedDir) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const contentType = safeName.endsWith(".yml")
        ? "text/yaml; charset=utf-8"
        : "application/octet-stream";
      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": stat.size,
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      localServer = server;
      localServerDir = resolvedDir;
      localServerUrl = `http://127.0.0.1:${addr.port}`;
      resolve(localServerUrl);
    });
  });
}

async function configureFeedAndCheck(source) {
  if (!app.isPackaged) {
    sendUpdaterStatus({
      state: "error",
      message: "Auto-update checks only run in the packaged app, not in dev mode.",
    });
    return;
  }

  const trimmed = typeof source === "string" ? source.trim() : "";
  if (isHttpUrl(trimmed)) {
    autoUpdater.setFeedURL({ provider: "generic", url: trimmed });
  } else {
    const targetDir = trimmed || DEFAULT_LOCAL_UPDATE_DIR;
    if (!fs.existsSync(path.join(targetDir, "latest.yml"))) {
      sendUpdaterStatus({
        state: "error",
        message: `No build found in ${targetDir}. Run "pnpm run electron:build" first.`,
      });
      return;
    }
    const feedUrl = await ensureLocalUpdateServer(targetDir);
    autoUpdater.setFeedURL({ provider: "generic", url: feedUrl });
  }

  await autoUpdater.checkForUpdates();
}

function watchLocalBuilds(dir) {
  if (!app.isPackaged) return;
  const ymlPath = path.join(dir, "latest.yml");
  if (watchedYmlPath === ymlPath) return;
  if (watchedYmlPath) {
    fs.unwatchFile(watchedYmlPath);
  }
  watchedYmlPath = ymlPath;
  fs.watchFile(ymlPath, { interval: 3000 }, (curr, prev) => {
    if (curr.mtimeMs > 0 && curr.mtimeMs !== prev.mtimeMs) {
      configureFeedAndCheck(dir).catch(() => {});
    }
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1000,
    minHeight: 600,
    title: "DevMap Codebase Explorer",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    win.loadURL("http://localhost:8443");
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  win.webContents.on("did-finish-load", () => {
    win.webContents.setZoomFactor(1);
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (!(input.control || input.meta) || input.type !== "keyDown") return;
    if (input.key === "=" || input.key === "+") {
      event.preventDefault();
      const next = Math.min(2.0, win.webContents.getZoomFactor() + 0.1);
      win.webContents.setZoomFactor(next);
    } else if (input.key === "-") {
      event.preventDefault();
      const next = Math.max(0.5, win.webContents.getZoomFactor() - 0.1);
      win.webContents.setZoomFactor(next);
    } else if (input.key === "0") {
      event.preventDefault();
      win.webContents.setZoomFactor(1);
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  return win;
}

function getPythonCommand() {
  const projectRoot = path.join(__dirname, "..");
  const venvPython =
    process.platform === "win32"
      ? path.join(projectRoot, ".venv", "Scripts", "python.exe")
      : path.join(projectRoot, ".venv", "bin", "python");
  if (fs.existsSync(venvPython)) {
    return venvPython;
  }
  return "python";
}

function isPortInUse(port, host) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", (err) => {
      resolve(err.code === "EADDRINUSE");
    });
    tester.once("listening", () => {
      tester.close(() => resolve(false));
    });
    tester.listen(port, host);
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForBackendHealth(proc, getExitInfo) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const exitInfo = getExitInfo();
    if (exitInfo) {
      const detail = exitInfo.stderr ? `\n\n${exitInfo.stderr}` : "";
      throw new Error(
        `The Python backend exited unexpectedly (code ${exitInfo.code ?? "unknown"}).${detail}`,
      );
    }

    try {
      const response = await fetch(`${BACKEND_URL}/health`);
      if (response.ok) {
        const data = await response.json();
        if (data && data.status === "ok") {
          return;
        }
      }
    } catch {
      // Backend is still starting up
    }

    await delay(HEALTH_POLL_MS);
  }

  throw new Error(
    `The Python backend did not become ready on ${BACKEND_URL}/health within ${HEALTH_TIMEOUT_MS / 1000} seconds.`,
  );
}

async function startBackend() {
  backendError = null;

  const portBusy = await isPortInUse(BACKEND_PORT, BACKEND_HOST);
  if (portBusy) {
    throw new Error(
      `Port ${BACKEND_PORT} is already in use by another process. Close the other process and restart DevMap.`,
    );
  }

  const projectRoot = path.join(__dirname, "..");
  let command;
  let args;
  let cwd;

  if (app.isPackaged) {
    const backendDir = path.join(process.resourcesPath, "backend");
    command = path.join(backendDir, "devmap-backend.exe");
    args = [];
    cwd = backendDir;
    if (!fs.existsSync(command)) {
      throw new Error(`Packaged backend executable not found at ${command}.`);
    }
  } else {
    command = getPythonCommand();
    args = [
      "-m",
      "uvicorn",
      "backend.app:app",
      "--host",
      BACKEND_HOST,
      "--port",
      String(BACKEND_PORT),
    ];
    cwd = projectRoot;
  }

  let exitInfo = null;
  const stderrLines = [];

  const proc = spawn(command, args, {
    cwd,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  backendProcess = proc;

  proc.stderr.on("data", (chunk) => {
    const text = chunk.toString();
    for (const line of text.split(/\r?\n/)) {
      if (line.trim()) {
        stderrLines.push(line);
        if (stderrLines.length > 15) stderrLines.shift();
      }
    }
  });

  proc.on("error", (err) => {
    exitInfo = {
      code: null,
      stderr: `Failed to launch "${command}": ${err.message}`,
    };
  });

  proc.on("exit", (code) => {
    if (!exitInfo) {
      exitInfo = {
        code,
        stderr: stderrLines.join("\n"),
      };
    }
    if (backendProcess === proc) {
      backendProcess = null;
    }
  });

  try {
    await waitForBackendHealth(proc, () => exitInfo);
  } catch (err) {
    stopBackend();
    throw err;
  }
}

function stopBackend() {
  const proc = backendProcess;
  if (!proc) return;
  backendProcess = null;

  if (process.platform === "win32" && proc.pid) {
    // Kill the process tree so uvicorn child processes do not stay alive
    execFile("taskkill", ["/pid", String(proc.pid), "/T", "/F"], () => {});
  } else {
    proc.kill();
  }
}

async function callAnalyser(endpoint, body, method = "POST") {
  if (backendError) {
    throw new Error(backendError);
  }

  let response;
  try {
    response = await fetch(`${BACKEND_URL}/${endpoint}`, {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The local analyser backend is not running.");
  }

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.detail || "The local analyser could not complete the request.");
  }
  return result;
}

ipcMain.handle("folder:choose", async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"] });
  if (result.canceled || result.filePaths.length === 0) return null;
  const folderPath = result.filePaths[0];
  return { path: folderPath, name: path.basename(folderPath) };
});

ipcMain.handle("analysis:run", (_event, folderPath) =>
  callAnalyser("analyse", { path: folderPath }),
);

ipcMain.handle("source:read", (_event, request) => callAnalyser("source", request));

ipcMain.handle("projects:list", () => callAnalyser("projects", null, "GET"));

ipcMain.handle("projects:get", (_event, projectId) =>
  callAnalyser(`projects/${encodeURIComponent(projectId)}`, null, "GET"),
);

ipcMain.handle("projects:graph", (_event, projectId) =>
  callAnalyser(`projects/${encodeURIComponent(projectId)}/graph`, null, "GET"),
);

ipcMain.handle("chat:ask", (_event, request) => callAnalyser("chat", request));

ipcMain.handle("app:version", () => app.getVersion());

ipcMain.handle("updater:getStatus", () => lastUpdaterStatus);

ipcMain.handle("updater:defaultSource", () => DEFAULT_LOCAL_UPDATE_DIR);

ipcMain.handle("updater:check", async (_event, source) => {
  await configureFeedAndCheck(source);
});

ipcMain.handle("updater:download", async () => {
  await autoUpdater.downloadUpdate();
});

ipcMain.handle("updater:install", () => {
  autoUpdater.quitAndInstall(true, true);
});

app.whenReady().then(async () => {
  try {
    await startBackend();
  } catch (err) {
    backendError = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox("DevMap Backend Failed to Start", backendError);
  }

  mainWindow = createWindow();
  if (app.isPackaged) {
    watchLocalBuilds(DEFAULT_LOCAL_UPDATE_DIR);
    mainWindow.webContents.once("did-finish-load", () => {
      configureFeedAndCheck(DEFAULT_LOCAL_UPDATE_DIR).catch(() => {});
    });
  }
});

app.on("before-quit", () => {
  stopBackend();
});

app.on("window-all-closed", () => {
  stopBackend();
  if (watchedYmlPath) {
    fs.unwatchFile(watchedYmlPath);
  }
  if (localServer) {
    localServer.close();
  }
  app.quit();
});
