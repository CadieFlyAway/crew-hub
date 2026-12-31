import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const need = createRequire(import.meta.url);
const folder = need("../desktop/electron/folder.cjs");
const vault = need("../desktop/electron/vault.cjs");
const drive = () => fs.mkdtempSync(path.join(os.tmpdir(), "drive-"));
const file = (id: string, more = {}) => ({ v: 1, id, desk: "x", ...more });

describe("The sync folder", () => {
  it("makes its own folder inside, and finds it again either way", () => {
    const d = drive();
    const home = folder.home(d);
    expect(home).toBe(path.join(d, "The Athenaeum"));
    expect(folder.read(home)).toEqual({ files: [], bad: 0 });
    fs.mkdirSync(home);
    folder.write(home, "a", file("a"));
    expect(folder.home(home)).toBe(home);
    expect(folder.home(d)).toBe(home);
    expect(folder.one(home, "a")).toEqual(file("a"));
    expect(folder.one(home, "b")).toBeNull();
  });
  it("leaves no half-written files, and counts ones it can't read", () => {
    const d = drive();
    folder.write(d, "a", file("a"));
    folder.write(d, "a", file("a", { n: 2 }));
    expect(fs.readdirSync(d)).toEqual(["a.athenaeum"]);
    fs.writeFileSync(path.join(d, "b.athenaeum"), '{"v":1,');
    expect(folder.read(d)).toMatchObject({ files: [{ n: 2 }], bad: 1 });
    expect(() => folder.one(d, "b")).toThrow();
  });
  it("says so when the drive is gone, rather than making an empty one", () => {
    const gone = path.join(drive(), "missing", "The Athenaeum");
    expect(() => folder.read(gone)).toThrow();
    expect(() => folder.write(gone, "a", file("a"))).toThrow();
    expect(fs.existsSync(gone)).toBe(false);
  });
  it("notices other computers' changes, not its own", () => {
    const d = drive();
    folder.write(d, "a", file("a"));
    const before = folder.look(d, "a");
    folder.write(d, "a", file("a", { n: 2 }));
    expect(folder.look(d, "a")).toBe(before);
    folder.write(d, "b", file("b"));
    expect(folder.look(d, "a")).not.toBe(before);
  });
  it("uses a key for tasks that can't open the private rooms", async () => {
    const { key, code, file: box } = await vault.create("open sesame", {}, (s: string) => s);
    const k = vault.syncKey(key);
    expect(k.equals(key)).toBe(false);
    expect(() => vault.unshut(k, vault.shut(key, Buffer.from("x"), "private a"), "private a")).toThrow();
    expect((await vault.keyFromCode(box.recovery, code)).equals(key)).toBe(true);
    expect(await vault.keyFromCode(box.recovery, "nope")).toBeNull();
  });
});
