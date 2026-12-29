const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desk", {
  load: () => ipcRenderer.invoke("load"),
  save: (d) => ipcRenderer.invoke("save", d),
  shortcut: () => ipcRenderer.invoke("shortcut"),
  hub: () => ipcRenderer.invoke("hub:status"),
  refresh: () => ipcRenderer.invoke("hub:refresh"),
  connect: (url) => ipcRenderer.invoke("hub:connect", url),
  disconnect: () => ipcRenderer.invoke("hub:disconnect"),
  open: (to) => ipcRenderer.invoke("hub:open", to),
  onHub: (f) => void ipcRenderer.on("hub", (_e, s) => f(s)),
  onDump: (f) => void ipcRenderer.on("dump", () => f()),
});
