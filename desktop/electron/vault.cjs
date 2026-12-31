/**
 * The private vault: money, health and the journal, encrypted with AES-256-GCM.
 *
 * A random data key encrypts the contents. That key is stored twice:
 * - wrapped by the passcode (scrypt), then sealed by the computer, so a copied
 *   file can't be attacked by guessing passcodes somewhere else;
 * - wrapped by a 120-bit recovery code, which works on any computer.
 * Nothing here can open a vault without one of the two.
 */
const { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scrypt } = require("node:crypto");

const MIN = 6;
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // No I, L, O or U, which get misread.

/** 128 MB and a good fraction of a second per guess. */
const stretch = (secret, salt) =>
  new Promise((yes, no) => scrypt(secret, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 }, (e, k) => (e ? no(e) : yes(k))));

/** Encrypts, marked with what it's for so one part can't stand in for another. */
function shut(key, plain, label) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(label));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** Throws if the key is wrong or anything was changed. */
function unshut(key, box, label) {
  const b = Buffer.from(box, "base64");
  if (b.length < 28) throw new Error("too short");
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(label)).setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

const goodPasscode = (p) => typeof p === "string" && p.length >= MIN && p.length <= 200;
const cleanCode = (c) => String(c).toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");

/** `seal` takes and gives base64 text. */
async function wrapPasscode(key, passcode, seal) {
  const salt = randomBytes(16);
  return { salt: salt.toString("base64"), key: seal(shut(await stretch(passcode.normalize("NFKC"), salt), key, "passcode")) };
}

/** A new recovery code, and the data key wrapped by it. */
async function wrapCode(key) {
  const raw = [...randomBytes(24)].map((b) => ALPHABET[b % 32]).join("");
  const salt = randomBytes(16);
  return { code: raw.match(/.{4}/g).join("-"), wrap: { salt: salt.toString("base64"), key: shut(await stretch(raw, salt), key, "recovery") } };
}

const writeData = (key, data) => shut(key, Buffer.from(JSON.stringify(data)), "data");

async function create(passcode, data, seal) {
  const key = randomBytes(32);
  const { code, wrap } = await wrapCode(key);
  return { key, code, file: { v: 1, passcode: await wrapPasscode(key, passcode, seal), recovery: wrap, data: writeData(key, data) } };
}

/**
 * The key and contents, or why not: "wrong" secret, a "computer" that can no
 * longer unseal the passcode's copy, or "damaged" contents.
 */
async function open(file, secret, kind, unseal) {
  let box;
  const w = kind === "code" ? file.recovery : file.passcode;
  if (kind === "code") box = w.key;
  else
    try {
      box = unseal(w.key);
    } catch {
      return { why: "computer" };
    }
  let key;
  try {
    key = unshut(await stretch(kind === "code" ? cleanCode(secret) : String(secret).normalize("NFKC"), Buffer.from(w.salt, "base64")), box, kind === "code" ? "recovery" : "passcode");
  } catch {
    return { why: "wrong" };
  }
  try {
    return { key, data: JSON.parse(unshut(key, file.data, "data").toString()) };
  } catch {
    return { why: "damaged" };
  }
}

/** The data key inside a recovery wrap, or null if the code is wrong. */
async function keyFromCode(wrap, code) {
  try {
    return unshut(await stretch(cleanCode(code), Buffer.from(wrap.salt, "base64")), wrap.key, "recovery");
  } catch {
    return null;
  }
}

/** Opens only what syncs while the vault is locked, never the vault itself. */
const syncKey = (key) => Buffer.from(hkdfSync("sha256", key, "", "athenaeum sync", 32));

const looksRight = (f) => f?.v === 1 && [f.passcode?.salt, f.passcode?.key, f.recovery?.salt, f.recovery?.key, f.data].every((x) => typeof x === "string");

module.exports = { shut, unshut, keyFromCode, syncKey, create, open, writeData, wrapPasscode, wrapCode, goodPasscode, looksRight, MIN };
