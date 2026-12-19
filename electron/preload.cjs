const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("devmap", {
  chooseFolder: () => ipcRenderer.invoke("folder:choose"),
  analyseFolder: (folderPath) => ipcRenderer.invoke("analysis:run", folderPath),
  getSource: (request) => ipcRenderer.invoke("source:read", request),
  listProjects: () => ipcRenderer.invoke("projects:list"),
  getProject: (projectId) => ipcRenderer.invoke("projects:get", projectId),
  getProjectGraph: (projectId) => ipcRenderer.invoke("projects:graph", projectId),
  askChat: (request) => ipcRenderer.invoke("chat:ask", request),
  pathForFile: (file) => webUtils.getPathForFile(file),
  updater: {
    getVersion: () => ipcRenderer.invoke("app:version"),
    getStatus: () => ipcRenderer.invoke("updater:getStatus"),
    getDefaultSource: () => ipcRenderer.invoke("updater:defaultSource"),
    checkForUpdates: (feedUrl) => ipcRenderer.invoke("updater:check", feedUrl),
    downloadUpdate: () => ipcRenderer.invoke("updater:download"),
    installUpdate: () => ipcRenderer.invoke("updater:install"),
    onStatus: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on("updater:status", listener);
      return () => ipcRenderer.removeListener("updater:status", listener);
    },
  },
});
