const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("svlynna", {
  keyStatus: () => ipcRenderer.invoke("key:status"),
  saveKey: (key) => ipcRenderer.invoke("key:save", key),
  clearKey: () => ipcRenderer.invoke("key:clear"),
  qualify: (payload) => ipcRenderer.invoke("ai:qualify", payload),
});
