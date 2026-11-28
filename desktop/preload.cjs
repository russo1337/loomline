const { contextBridge, ipcRenderer } = require("electron");
const api = {};
for (const name of [
  "ready",
  "recents",
  "remember",
  "readRecent",
  "forget",
  "close",
  "read",
  "adopt",
  "save",
  "draft",
  "recover",
  "resume",
  "print",
])
  api[name] = (...args) => ipcRenderer.invoke(name, ...args);
api.onAction = (fn) => {
  const cb = (_, action) => fn(action);
  ipcRenderer.on("action", cb);
  return () => ipcRenderer.removeListener("action", cb);
};
contextBridge.exposeInMainWorld("loom", api);
