/**
 * The Athenaeum's window, saved files and connection to Crew Hub.
 * The page never sees the Crew Hub key; it only gets what Crew Hub sent back.
 */
const { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, net, powerMonitor, safeStorage, shell, Tray, nativeImage } = require("electron");
const { createHash, randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vault = require("./vault.cjs");
const folder = require("./folder.cjs");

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
  fs.writeFileSync(to + ".tmp", JSON.stringify(value, null, 2), { mode: 0o600, flush: true });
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

/* ---------- Private rooms ---------- */

/** The encrypted file, and its key while unlocked. The key never leaves this process. */
let box = null;
let boxState = "none"; // none, locked, open or damaged
let boxKey = null;
let byCode = false; // Unlocked with the recovery code, so the old passcode isn't needed to change it.
let lastCode = null;
let lockAfter = 15;
let lastActive = 0;
let misses = 0;
let tryAt = 0;

const seal = (s) => safeStorage.encryptString(s).toString("base64");
const unseal = (s) => safeStorage.decryptString(Buffer.from(s, "base64"));

function loadBox() {
  let raw;
  try {
    raw = fs.readFileSync(file("vault.json"), "utf8");
  } catch (e) {
    // Anything but "not there" must never look like an empty vault.
    boxState = e.code === "ENOENT" ? "none" : "damaged";
    return;
  }
  try {
    box = JSON.parse(raw);
  } catch {
    box = null;
  }
  boxState = vault.looksRight(box) ? "locked" : "damaged";
}

function lockBox() {
  boxKey?.fill(0);
  boxKey = null;
  lastCode = null;
  byCode = false;
  if (boxState !== "open") return;
  boxState = "locked";
  win?.webContents.send("vault:locked");
}

function opened(key, data, code) {
  boxKey = key;
  boxState = "open";
  byCode = code;
  misses = 0;
  lastActive = Date.now();
  if (data?.lockAfter > 0) lockAfter = data.lockAfter;
}

function saveBox(change) {
  const next = { ...box, ...change };
  save("vault.json", next);
  box = next;
}

const no = (text) => ({ ok: false, problem: text });
const TOO_SHORT = `Use at least ${vault.MIN} characters.`;

async function tryOpen(secret, kind) {
  const wait = Math.ceil((tryAt - Date.now()) / 1000);
  if (wait > 0) return no(`Too many tries. Wait ${wait} seconds, then try again.`);
  const r = await vault.open(box, secret, kind, unseal);
  if (r.key) return r;
  if (r.why === "wrong") {
    if (++misses >= 5) tryAt = Date.now() + Math.min(300, 30 * 2 ** (misses - 5)) * 1000;
    return no(kind === "code" ? "That isn’t the recovery code. Check it and try again." : "That isn’t the passcode. Try again.");
  }
  if (r.why === "computer") return no("This computer can’t use the passcode anymore. Your recovery code will still open it.");
  return no("The passcode is right, but the private file is damaged. Nothing was changed.");
}

/** One at a time, so a double press can't create two vaults or dodge the wait. */
let boxLine = Promise.resolve();
const inLine = (f) => (_e, ...args) => (boxLine = boxLine.then(() => f(...args), () => f(...args)));

function serveBox() {
  // Only asked as the page starts, when it can't be holding anything yet.
  ipcMain.handle("vault:start", inLine(() => {
    lockBox();
    return boxState;
  }));
  ipcMain.handle("vault:create", inLine(async (passcode, data) => {
    if (boxState !== "none") return no("There’s already a lock.");
    if (!vault.goodPasscode(passcode)) return no(TOO_SHORT);
    if (!safeStorage.isEncryptionAvailable()) return no("This computer can’t store the lock safely, so the rooms stay closed.");
    const made = await vault.create(passcode, data, seal);
    save("vault.json", made.file);
    box = made.file;
    opened(made.key, data, false);
    lastCode = made.code;
    return { ok: true, code: made.code };
  }));
  ipcMain.handle("vault:unlock", inLine(async (secret, kind) => {
    if (boxState !== "locked") return no("There’s nothing to unlock.");
    const r = await tryOpen(secret, kind);
    if (!r.key) return r;
    opened(r.key, r.data, kind === "code");
    return { ok: true, data: r.data };
  }));
  ipcMain.handle("vault:save", inLine((data) => {
    if (boxState !== "open") throw new Error("locked");
    saveBox({ data: vault.writeData(boxKey, data) });
    if (data.lockAfter > 0) lockAfter = data.lockAfter;
  }));
  ipcMain.handle("vault:lock", inLine(lockBox));
  // Someone who finds it unlocked still can't change how it opens.
  const mayChange = async (current) => (byCode ? null : (await tryOpen(current, "passcode")).problem);
  ipcMain.handle("vault:passcode", inLine(async (current, next) => {
    if (boxState !== "open") return no("Unlock it first.");
    if (!vault.goodPasscode(next)) return no(TOO_SHORT);
    const bad = await mayChange(current);
    if (bad) return no(bad);
    saveBox({ passcode: await vault.wrapPasscode(boxKey, next, seal) });
    byCode = false;
    misses = 0;
    return { ok: true };
  }));
  ipcMain.handle("vault:code", inLine(async (current) => {
    if (boxState !== "open") return no("Unlock it first.");
    const bad = await mayChange(current);
    if (bad) return no(bad);
    const { code, wrap } = await vault.wrapCode(boxKey);
    saveBox({ recovery: wrap, recoveryAt: Date.now() });
    if (sync?.on) win?.webContents.send("sync:changed"); // The folder needs the new code too.
    misses = 0;
    lastCode = code;
    return { ok: true, code };
  }));
  ipcMain.handle("vault:copy", () => lastCode && clipboard.writeText(lastCode));
  // Keeps the old file, in case the passcode or code turns up later.
  ipcMain.handle("vault:reset", inLine(() => {
    if (boxState !== "locked" && boxState !== "damaged") return boxState;
    fs.renameSync(file("vault.json"), file(`vault-old-${Date.now()}.json`));
    box = null;
    misses = tryAt = 0;
    // The folder is locked with the old key, so this computer can't be part of it anymore.
    dropSync();
    return (boxState = "none");
  }));
  ipcMain.on("vault:active", () => (lastActive = Date.now()));
  setInterval(() => boxState === "open" && Date.now() - lastActive > lockAfter * 60_000 && lockBox(), 2000);
  // A moment's grace, so the last words typed in the journal get saved.
  for (const e of ["lock-screen", "suspend"]) powerMonitor.on(e, () => setTimeout(lockBox, 1000));
}

/* ---------- Sync ---------- */

/** { on, folder, me, key (encrypted), links } in sync.json. The key opens tasks and calendars, not the private rooms. */
let sync = null;
let syncProblem = null;
let syncAt = null;
let computers = [];
let seen = "";
/** The folder just picked. The page can't name one itself. */
let picked = null;

const loadSync = () => (sync = load("sync.json"));
const keepSync = (change) => save("sync.json", (sync = { ...sync, ...change }));
function dropSync() {
  sync = null;
  syncProblem = null;
  computers = [];
  fs.rmSync(file("sync.json"), { force: true });
}
const syncKeyNow = () => Buffer.from(unseal(sync.key), "base64");
const syncStatus = () => ({ on: !!sync?.on, me: sync?.me ?? null, folder: sync?.on ? sync.folder : null, problem: sync?.on ? syncProblem : null, at: sync?.on ? syncAt : null, computers: sync?.on ? computers : [] });

/** Everyone's files, with the parts this computer can open. */
function readSync() {
  const key = syncKeyNow();
  const { files, bad } = folder.read(sync.folder);
  const out = { desk: [], private: [], resend: false };
  let stuck = bad;
  let newer = 0;
  computers = [];
  for (const f of files) {
    if (f.v > 1) { newer++; continue; }
    try {
      const d = JSON.parse(vault.unshut(key, f.desk, `desk ${f.id}`).toString());
      // Its own file too, in case this computer was restored from an older backup.
      out.desk.push(d.data);
      if (f.id !== sync.me && !computers.some((c) => c.id === f.id)) computers.push({ id: f.id, name: d.name, at: d.at });
      mergeLinks(d.links ?? []);
      // A recovery code changed on another computer works here too.
      if (d.recovery && box && (d.recoveryAt ?? 0) > (box.recoveryAt ?? 0)) saveBox({ recovery: d.recovery, recoveryAt: d.recoveryAt });
      if (boxKey && f.private) out.private.push(JSON.parse(vault.unshut(boxKey, f.private, `private ${f.id}`).toString()));
    } catch {
      stuck++;
    }
  }
  // This computer's file is missing, or still opens with an old recovery code.
  out.resend = !files.some((f) => f.id === sync.me && f.recovery?.salt === box?.recovery.salt);
  syncProblem = newer ? "Another computer has a newer version of The Athenaeum. Update this one to keep syncing."
    : stuck ? "One of the files in the sync folder can’t be read right now. It may still be downloading. Trying again soon." : null;
  return { ...out, ready: !newer };
}

function writeSync(data) {
  const key = syncKeyNow();
  // While the rooms are locked, what was last sent stays as it was.
  const last = folder.one(sync.folder, sync.me)?.private ?? null;
  const at = Date.now();
  folder.write(sync.folder, sync.me, {
    v: 1, id: sync.me, recovery: box.recovery,
    desk: vault.shut(key, Buffer.from(JSON.stringify({ name: os.hostname(), at, data: data.desk, links: linksOut(), recovery: box.recovery, recoveryAt: box.recoveryAt ?? 0 })), `desk ${sync.me}`),
    private: data.private && boxKey ? vault.shut(boxKey, Buffer.from(JSON.stringify(data.private)), `private ${sync.me}`) : last,
  });
  syncAt = at;
}

/** Why syncing failed, in words, without stopping the app. */
function syncTry(f) {
  try {
    return f();
  } catch (e) {
    syncProblem = e.code === "ENOENT" ? "Can’t find your sync folder. Is your cloud app running and signed in?" : "Couldn’t sync just now. Trying again soon.";
    return null;
  }
}

function serveSync() {
  ipcMain.handle("sync:status", syncStatus);
  ipcMain.handle("sync:pick", inLine(async () => {
    const chosen = TEST ? process.env.ATHENAEUM_FOLDER : (await dialog.showOpenDialog(win, { title: "Pick a folder inside your cloud drive", buttonLabel: "Use this folder", properties: ["openDirectory", "createDirectory"] })).filePaths[0];
    if (!chosen) return null;
    try {
      picked = folder.home(chosen);
      const { files, bad } = folder.read(picked);
      const mine = files.some((f) => boxKey && opens(f, vault.syncKey(boxKey)));
      return { folder: picked, found: mine ? "mine" : files.length || bad ? "others" : "empty" };
    } catch {
      return { folder: chosen, found: "unreadable" };
    }
  }));
  // The first computer, or one coming back with the same lock.
  ipcMain.handle("sync:start", inLine(() => {
    if (!picked || boxState !== "open") return no("Unlock first.");
    if (!safeStorage.isEncryptionAvailable()) return no("This computer can’t store the sync key safely.");
    const key = vault.syncKey(boxKey);
    const { files, bad } = folder.read(picked);
    if (bad || files.some((f) => !opens(f, key))) return no("That folder already has files from a different lock.");
    turnOn(key);
    return { ok: true, me: sync.me };
  }));
  ipcMain.handle("sync:join", inLine(async (code, passcode, data) => {
    if (!picked || (boxState !== "none" && boxState !== "open")) return no("Unlock first.");
    if (!vault.goodPasscode(passcode)) return no(TOO_SHORT);
    if (!safeStorage.isEncryptionAvailable()) return no("This computer can’t store the lock safely.");
    const wait = Math.ceil((tryAt - Date.now()) / 1000);
    if (wait > 0) return no(`Too many tries. Wait ${wait} seconds, then try again.`);
    const { files } = folder.read(picked);
    if (!files.length) return no("The files in that folder can’t be read yet. They may still be downloading. Try again in a minute.");
    for (const recovery of new Map(files.map((f) => [f.recovery?.salt, f.recovery])).values()) {
      const key = recovery && (await vault.keyFromCode(recovery, code));
      if (!key || !files.some((f) => opens(f, vault.syncKey(key)))) continue;
      const next = { v: 1, passcode: await vault.wrapPasscode(key, passcode, seal), recovery, recoveryAt: 0, data: vault.writeData(key, data) };
      save("vault.json", next);
      box = next;
      opened(key, data, false);
      turnOn(vault.syncKey(key));
      return { ok: true, me: sync.me };
    }
    if (++misses >= 5) tryAt = Date.now() + Math.min(300, 30 * 2 ** (misses - 5)) * 1000;
    return no("That code doesn’t open this folder. Use the recovery code from your other computer.");
  }));
  ipcMain.handle("sync:read", inLine(() => (sync?.on ? syncTry(readSync) : null)));
  ipcMain.handle("sync:write", inLine((data) => {
    if (sync?.on && box) return syncTry(() => { writeSync(data); return true; }) ?? false;
    return false;
  }));
  ipcMain.handle("sync:off", inLine(() => {
    if (sync) keepSync({ on: false });
    return syncStatus();
  }));
  // Cloud apps change files quietly, so look for changes rather than wait to be told.
  setInterval(() => {
    if (!sync?.on) return;
    const look = syncTry(() => folder.look(sync.folder, sync.me));
    // Tells the page about anything new, about losing the folder, and to retry after trouble.
    if (look !== seen || (look !== null && syncProblem)) {
      seen = look;
      win?.webContents.send("sync:changed");
    }
  }, TEST ? 1000 : 15_000);
}

const opens = (f, key) => {
  try {
    return !!vault.unshut(key, f.desk, `desk ${f.id}`);
  } catch {
    return false;
  }
};

/** Keeps the same name for this computer if it's the same lock as before. */
function turnOn(key) {
  const text = key.toString("base64");
  const again = (() => { try { return sync && unseal(sync.key) === text; } catch { return false; } })();
  fs.mkdirSync(picked, { recursive: true });
  keepSync({ on: true, folder: picked, me: again ? sync.me : randomBytes(8).toString("hex"), key: seal(text) });
  syncProblem = null;
  seen = "";
}

/* ---------- Calendar links ---------- */

/** Anyone with a private calendar link can read the calendar, so links are kept encrypted: { id, url, at, gone }. */
let links = [];
let pending = null;

function loadLinks() {
  links = (load("links.json") ?? []).flatMap((l) => { try { return [{ ...l, url: l.url && unseal(l.url) }]; } catch { return []; } });
}
const keepLinks = () => save("links.json", links.map((l) => ({ ...l, url: l.url && seal(l.url) })));
const linksOut = () => links;
function mergeLinks(theirs) {
  let changed = false;
  for (const l of theirs) {
    const had = links.find((x) => x.id === l.id);
    if (had && had.at >= l.at) continue;
    links = [...links.filter((x) => x.id !== l.id), l];
    changed = true;
  }
  if (changed) keepLinks();
}

const MAX_CALENDAR = 25 * 1024 * 1024;
async function fetchCalendar(url) {
  try {
    const r = await net.fetch(url, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (r.status === 401 || r.status === 403 || r.status === 404) return no("That link doesn’t open. It may have been reset or turned off.");
    if (!r.ok) return no("The calendar’s website had a problem. Try again in a bit.");
    const parts = [];
    let size = 0;
    for await (const part of r.body) {
      if ((size += part.length) > MAX_CALENDAR) return no("That calendar is too big.");
      parts.push(part);
    }
    const text = Buffer.concat(parts).toString("utf8").replace(/^\uFEFF/, "");
    return /^\s*BEGIN:VCALENDAR/i.test(text) ? { ok: true, text } : no("That’s a web page, not a calendar link. Look for one that ends in .ics.");
  } catch {
    return no("Couldn’t reach that calendar. Check the link and your internet.");
  }
}

function calendarUrl(input) {
  try {
    const u = new URL(String(input).trim().replace(/^webcals?:/i, "https:"));
    const local = TEST && u.hostname === "localhost";
    return (u.protocol === "https:" || local) && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

function serveLinks() {
  ipcMain.handle("links:try", async (_e, input) => {
    const url = calendarUrl(input);
    if (!url) return no("That doesn’t look like a calendar link. It should start with https:// or webcal://");
    const r = await fetchCalendar(url);
    if (!r.ok) return r;
    pending = { id: links.find((l) => l.url === url && !l.gone)?.id ?? randomBytes(8).toString("hex"), url };
    return { ...r, id: pending.id };
  });
  ipcMain.handle("links:keep", (_e, id) => {
    if (pending?.id !== id) return false;
    if (!safeStorage.isEncryptionAvailable()) return false;
    links = [...links.filter((l) => l.id !== id), { id, url: pending.url, at: Date.now() }];
    keepLinks();
    return true;
  });
  ipcMain.handle("links:get", (_e, id) => {
    const l = links.find((x) => x.id === id && !x.gone);
    return l ? fetchCalendar(l.url) : null;
  });
  ipcMain.handle("links:remove", (_e, id) => {
    links = links.map((l) => (l.id === id ? { id, url: null, at: Math.max(Date.now(), l.at + 1), gone: true } : l));
    keepLinks();
  });
}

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
    width: 1300, height: 860, minWidth: 380, minHeight: 480,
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
    loadBox();
    serveBox();
    loadSync();
    loadLinks();
    serveSync();
    serveLinks();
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
