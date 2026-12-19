const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { autoUpdater } = require("electron-updater");

const isDev = process.env.NODE_ENV === "development";
const DEFAULT_LOCAL_UPDATE_DIR = app.isPackaged
  ? "c:\\Users\\L O Q\\Desktop\\DevMap Codebase Explorer\\dist-electron"
  : path.join(__dirname, "../dist-electron");

let mainWindow;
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

async function callAnalyser(endpoint, body, method = "POST") {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:8000/${endpoint}`, {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The local analyser is not running. Start it with: python -m uvicorn backend.app:app --reload");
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

app.whenReady().then(() => {
  mainWindow = createWindow();
  if (app.isPackaged) {
    watchLocalBuilds(DEFAULT_LOCAL_UPDATE_DIR);
    mainWindow.webContents.once("did-finish-load", () => {
      configureFeedAndCheck(DEFAULT_LOCAL_UPDATE_DIR).catch(() => {});
    });
  }
});

app.on("window-all-closed", () => {
  if (watchedYmlPath) {
    fs.unwatchFile(watchedYmlPath);
  }
  if (localServer) {
    localServer.close();
  }
  app.quit();
});
