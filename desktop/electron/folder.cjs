/**
 * The sync folder: one file per computer, each written only by its own
 * computer, so a cloud drive never has two versions of a file to argue over.
 */
const fs = require("node:fs");
const path = require("node:path");

const END = ".athenaeum";
const NAME = "The Athenaeum";
const mine = (n) => n.endsWith(END) && !n.startsWith(".");

/** The folder picked if it already holds files, otherwise its own folder inside. */
function home(chosen) {
  return path.basename(chosen) === NAME || fs.readdirSync(chosen).some(mine) ? chosen : path.join(chosen, NAME);
}

function parse(text) {
  const f = JSON.parse(text);
  // A newer version may look different; only its number matters.
  if (f?.v > 1) return f;
  if (f?.v !== 1 || typeof f.id !== "string" || typeof f.desk !== "string") throw new Error("not ours");
  return f;
}

/** Every file that can be read, and how many couldn't. A folder not made yet is empty; a missing drive is an error. */
function read(dir) {
  let names;
  try {
    names = fs.readdirSync(dir).filter(mine);
  } catch (e) {
    if (e.code === "ENOENT" && fs.existsSync(path.dirname(dir)) && path.basename(dir) === NAME) return { files: [], bad: 0 };
    throw e;
  }
  const files = [];
  let bad = 0;
  for (const n of names) {
    try {
      files.push(parse(fs.readFileSync(path.join(dir, n), "utf8")));
    } catch {
      bad++;
    }
  }
  return { files, bad };
}

function one(dir, id) {
  const at = path.join(dir, id + END);
  // Only a missing file is nothing. One that can't be read right now must not be written over.
  return fs.existsSync(at) ? parse(fs.readFileSync(at, "utf8")) : null;
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Never makes the folder again if it has gone missing: that would hide a signed-out cloud drive. */
function write(dir, id, value) {
  if (!fs.existsSync(dir)) throw Object.assign(new Error("gone"), { code: "ENOENT" });
  const to = path.join(dir, id + END);
  const tmp = path.join(dir, `.${id}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(value), { flush: true });
  for (let n = 0; ; n++) {
    try {
      return fs.renameSync(tmp, to);
    } catch (e) {
      // On Windows the cloud app may be holding the old file for a moment.
      if (n >= 5 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      pause(60);
    }
  }
}

/** Changes whenever another computer's file does. */
const look = (dir, id) => fs.readdirSync(dir).filter((n) => mine(n) && n !== id + END).sort().map((n) => { const s = fs.statSync(path.join(dir, n)); return `${n} ${s.size} ${s.mtimeMs}`; }).join("\n");

module.exports = { home, read, one, write, look };
