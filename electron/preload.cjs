// Preload script – runs in isolated context before the renderer.
// Expose safe, whitelisted APIs here via contextBridge if needed in future.
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,
});
