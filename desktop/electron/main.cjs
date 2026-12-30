/**
 * The Athenaeum's window, saved files and connection to Crew Hub.
 * The page never sees the Crew Hub key; it only gets what Crew Hub sent back.
 */
const { app, BrowserWindow, globalShortcut, ipcMain, Menu, net, safeStorage, shell, Tray, nativeImage } = require("electron");
const { createHash, randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// For automated tests, never in the packaged app: a separate data folder, no
// real browser, and a stand-in for the system keychain on Linux test machines.
const TEST = !app.isPackaged && process.env.ATHENAEUM_TEST === "1";
if (TEST) app.setPath("userData", process.env.ATHENAEUM_DATA);

// This app used to be called My Desk. Keep using that folder if it's there, so
// notes and the Crew Hub connection carry over.
else {
  const old = path.join(app.getPath("appData"), "My Desk");
  if (fs.existsSync(path.join(old, "desk.json")) || fs.existsSync(path.join(old, "crew-hub.json"))) app.setPath("userData", old);
}

const SHORTCUT = "CommandOrControl+Shift+Space";
const file = (name) => path.join(app.getPath("userData"), name);
let win = null;
let tray = null;
let quitting = false;

/* ---------- Files ---------- */

/** Writes beside the old file, then swaps, so a crash never leaves half a file. */
function save(name, value) {
  const to = file(name);
  fs.writeFileSync(to + ".tmp", JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(to + ".tmp", to);
}

function load(name) {
  let raw;
  try {
    raw = fs.readFileSync(file(name), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Keep an unreadable file rather than overwrite it.
    fs.renameSync(file(name), file(`${name}.damaged-${Date.now()}`));
    return null;
  }
}

/* ---------- Crew Hub ---------- */

/** { url, key (encrypted), connected } */
let hub = null;
let key = null;
let last = { crew: null, at: null };
let problem = null;

function loadHub() {
  hub = load("crew-hub.json");
  if (!hub?.key) return;
  try {
    key = safeStorage.decryptString(Buffer.from(hub.key, "base64"));
    if (hub.connected) last = load("crew.json") ?? last;
  } catch {
    hub = { url: hub.url, connected: false };
  }
}

/** Crew Hub's address. Plain http only on this computer, for the local demo. */
function cleanUrl(input) {
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  if (u.username || u.password) return null;
  return u.protocol === "https:" || (u.protocol === "http:" && local) ? u.origin : null;
}

const hashOf = (k) => createHash("sha256").update(k).digest("hex");

const status = () => ({
  url: hub?.url ?? null,
  state: !key ? "off" : hub.connected ? "on" : "waiting",
  code: key && !hub.connected ? hashOf(key).slice(0, 8).replace(/^(.{4})/, "$1-").toUpperCase() : null,
  crew: hub?.connected ? last.crew : null,
  at: hub?.connected ? last.at : null,
  problem,
});

const tell = () => win?.webContents.send("hub", status());

async function refresh() {
  if (!key) return status();
  const used = key;
  try {
    const r = await net.fetch(`${hub.url}/api/desk`, {
      headers: { Authorization: `Bearer ${used}` },
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(15_000),
    });
    if (used !== key) return status(); // Disconnected while waiting.
    if (r.status === 401) {
      if (hub.connected) {
        forget();
        problem = "Crew Hub disconnected this computer. Connect again to see crew items.";
      }
    } else if (!r.ok) {
      problem = "Crew Hub had a problem. Trying again soon.";
    } else {
      const crew = await r.json();
      if (used !== key) return status();
      last = { crew, at: Date.now() };
      save("crew.json", last);
      if (!hub.connected) {
        hub.connected = true;
        save("crew-hub.json", hub);
        show();
      }
      problem = null;
    }
  } catch {
    if (used === key) problem = "Can’t reach Crew Hub. Your notes still work.";
  }
  tell();
  return status();
}

function connect(input) {
  const url = cleanUrl(String(input).trim());
  if (!url) {
    problem = "That address won’t work. It should look like https://crew-hub.example.com";
    return status();
  }
  if (!safeStorage.isEncryptionAvailable()) {
    problem = "This computer can’t store the connection safely, so The Athenaeum won’t connect.";
    return status();
  }
  problem = null;
  key = randomBytes(32).toString("base64url");
  hub = { url, key: safeStorage.encryptString(key).toString("base64"), connected: false };
  save("crew-hub.json", hub);
  openHub(`/desk?connect=${hashOf(key)}`);
  return status();
}

/** Drops the key and the saved crew info. Notes stay. */
function forget() {
  key = null;
  last = { crew: null, at: null };
  hub = { url: hub?.url, connected: false };
  save("crew-hub.json", hub);
  fs.rmSync(file("crew.json"), { force: true });
}

/** Opens a Crew Hub page in the normal browser. Nothing else can be opened. */
function openHub(to) {
  if (!hub?.url) return;
  const u = new URL(to, hub.url);
  if (u.origin === hub.url) (TEST ? console.log("OPEN", u.href) : shell.openExternal(u.href));
}

// Checks every 2 seconds while waiting for approval, otherwise every 5 minutes.
let sinceCheck = 0;
setInterval(() => {
  sinceCheck += 2;
  if (key && (!hub.connected || sinceCheck >= 300)) {
    sinceCheck = 0;
    refresh();
  }
}, 2000);

/* ---------- Window ---------- */

function show(focusDump = false) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (focusDump) win.webContents.send("dump");
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 860, minWidth: 380, minHeight: 480,
    title: "The Athenaeum",
    icon: path.join(__dirname, "../assets/icon.png"),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, "../dist/index.html"));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("focus", () => key && hub.connected && refresh());
  // Closing the window keeps the shortcut alive. Quit from the icon or menu.
  win.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => show());
  app.on("activate", () => show());
  app.on("before-quit", () => (quitting = true));
  app.whenReady().then(() => {
    if (TEST) safeStorage.setUsePlainTextEncryption?.(true);
    loadHub();
    ipcMain.handle("load", () => load("desk.json"));
    ipcMain.handle("save", (_e, desk) => save("desk.json", desk));
    ipcMain.handle("hub:status", status);
    ipcMain.handle("hub:refresh", refresh);
    ipcMain.handle("hub:connect", (_e, url) => connect(url));
    ipcMain.handle("hub:disconnect", () => {
      if (!key) return status();
      const wasOn = hub.connected;
      forget();
      problem = null;
      // Crew Hub's own list is where the computer is removed for good.
      if (wasOn) openHub("/desk");
      return status();
    });
    ipcMain.handle("hub:open", (_e, to) => openHub(String(to)));
    createWindow();
    const shortcutOk = globalShortcut.register(SHORTCUT, () => show(true));
    ipcMain.handle("shortcut", () => (shortcutOk ? (process.platform === "darwin" ? "⌘ Shift Space" : "Ctrl+Shift+Space") : null));
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "../assets/tray.png")).resize({ width: 18, height: 18 }));
    tray.setToolTip("The Athenaeum");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Open The Athenaeum", click: () => show() },
      { label: "Brain dump", click: () => show(true) },
      { type: "separator" },
      { label: "Quit", click: () => app.quit() },
    ]));
    tray.on("click", () => process.platform !== "darwin" && show());
    refresh();
  });
}
