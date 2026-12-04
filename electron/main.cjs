const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const path = require("path");

const isDev = process.env.NODE_ENV === "development";
let mainWindow;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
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

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  return win;
}

async function callAnalyser(endpoint, body) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:8000/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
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

app.whenReady().then(() => {
  mainWindow = createWindow();
});
app.on("window-all-closed", () => app.quit());
