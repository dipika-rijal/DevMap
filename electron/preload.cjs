const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("devmap", {
  chooseFolder: () => ipcRenderer.invoke("folder:choose"),
  analyseFolder: (folderPath) => ipcRenderer.invoke("analysis:run", folderPath),
  getSource: (request) => ipcRenderer.invoke("source:read", request),
});
