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
  vault: {
    start: () => ipcRenderer.invoke("vault:start"),
    create: (passcode, data) => ipcRenderer.invoke("vault:create", passcode, data),
    unlock: (secret, kind) => ipcRenderer.invoke("vault:unlock", secret, kind),
    save: (data) => ipcRenderer.invoke("vault:save", data),
    lock: () => ipcRenderer.invoke("vault:lock"),
    passcode: (current, next) => ipcRenderer.invoke("vault:passcode", current, next),
    code: (current) => ipcRenderer.invoke("vault:code", current),
    copy: () => ipcRenderer.invoke("vault:copy"),
    reset: () => ipcRenderer.invoke("vault:reset"),
    active: () => ipcRenderer.send("vault:active"),
    onLocked: (f) => void ipcRenderer.on("vault:locked", () => f()),
  },
  onHub: (f) => void ipcRenderer.on("hub", (_e, s) => f(s)),
  onDump: (f) => void ipcRenderer.on("dump", () => f()),
});
