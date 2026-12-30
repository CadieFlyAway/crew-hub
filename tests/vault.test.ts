import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  adoptJournal, type Due, EMPTY_PRIVATE, lockedItems, moneyText, nextPrivateDue, parseMoney, type Private, privateItems, saveDue, settle, sleepAverage, spentThisWeek, undoPrivate,
} from "../desktop/src/private";

const vault = createRequire(import.meta.url)("../desktop/electron/vault.cjs");
const seal = (s: string) => `sealed:${s}`;
const unseal = (s: string) => {
  if (!s.startsWith("sealed:")) throw new Error("not this computer");
  return s.slice(7);
};

describe("The vault", async () => {
  const secret = { journal: { "2027-09-15": "a very private thought" } };
  const { key, code, file } = await vault.create("open sesame", secret, seal);
  const text = JSON.stringify(file);

  it("shows nothing private in the file, not even the key or code", () => {
    for (const x of ["private thought", "journal", "open sesame", code, code.replaceAll("-", ""), key.toString("base64"), key.toString("hex")]) expect(text).not.toContain(x);
    expect(vault.looksRight(JSON.parse(text))).toBe(true);
    expect(vault.looksRight({ v: 1 })).toBe(false);
  });
  it("opens with the passcode and nothing close to it", async () => {
    expect((await vault.open(file, "open sesame", "passcode", unseal)).data).toEqual(secret);
    expect(await vault.open(file, "open sesame ", "passcode", unseal)).toEqual({ why: "wrong" });
  });
  it("opens with the recovery code, even misread or on another computer", async () => {
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
    const gone = () => { throw new Error(); };
    expect(await vault.open(file, "open sesame", "passcode", gone)).toEqual({ why: "computer" });
    const sloppy = code.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l");
    expect((await vault.open(file, sloppy, "code", gone)).data).toEqual(secret);
    expect(await vault.open(file, `${code.slice(0, -1)}${code.endsWith("Z") ? "Y" : "Z"}`, "code", gone)).toEqual({ why: "wrong" });
  });
  it("notices when the contents were changed", async () => {
    const b = Buffer.from(file.data, "base64");
    b[b.length - 1] ^= 1;
    expect(await vault.open({ ...file, data: b.toString("base64") }, "open sesame", "passcode", unseal)).toEqual({ why: "damaged" });
  });
  it("retires the old passcode and code when they change", async () => {
    const { code: fresh, wrap } = await vault.wrapCode(key);
    const next = { ...file, passcode: await vault.wrapPasscode(key, "new phrase", seal), recovery: wrap };
    expect((await vault.open(next, "new phrase", "passcode", unseal)).data).toEqual(secret);
    expect((await vault.open(next, "open sesame", "passcode", unseal)).why).toBe("wrong");
    expect((await vault.open(next, fresh, "code", unseal)).data).toEqual(secret);
    expect((await vault.open(next, code, "code", unseal)).why).toBe("wrong");
  });
  it("never encrypts the same way twice", () => expect(vault.writeData(key, secret)).not.toBe(vault.writeData(key, secret)));
});

describe("Private rooms", () => {
  const today = "2027-09-15"; // A Wednesday.
  const due = (c: Partial<Due>): Omit<Due, "day"> => ({ id: "x", room: "money", name: "Electric", amount: 8250, due: today, repeat: "month", trial: false, last: null, ...c });
  const add = (...ds: Partial<Due>[]) => ds.reduce<Private>((p, d) => saveDue(p, due(d)), EMPTY_PRIVATE);
  const after = (c: Partial<Due>) => settle(add(c), "x", today).dues[0]?.due;

  it("moves a paid bill to its next date", () => {
    expect(after({})).toBe("2027-10-15");
    expect(after({ repeat: "year", due: "2028-02-29" })).toBe("2029-02-28");
    expect(after({ repeat: "once" })).toBeUndefined();
    expect(after({ trial: true, repeat: "once" })).toBeUndefined();
    let p = add({ due: "2027-08-31" });
    p = settle(p, "x", today);
    expect(p.dues[0].due).toBe("2027-09-30");
    expect(settle(p, "x", today).dues[0].due).toBe("2027-10-31");
  });
  it("still owes missed bills, but skips missed pills", () => {
    expect(after({ due: "2027-07-15" })).toBe("2027-08-15");
    expect(after({ room: "health", repeat: "day", due: "2027-09-01" })).toBe("2027-09-16");
  });
  it("shows bills early, care on its day, and care first", () => {
    const p = add({ id: "a", due: "2027-09-18" }, { id: "b", due: "2027-09-19" }, { id: "c", room: "health", name: "Meds", amount: null }, { id: "d", room: "health", due: "2027-09-16" });
    expect(privateItems(p, [], today).map((i) => [i.key, i.title])).toEqual([["private:c", "Meds"], ["private:a", "Pay Electric"]]);
    expect(privateItems(p, [{ key: "private:c", until: "2027-09-16" }], today)).toHaveLength(1);
  });
  it("says only a date outside the lock", () => {
    const p = add({ due: "2027-09-20" });
    expect(nextPrivateDue(p, [])).toBe("2027-09-17");
    expect(nextPrivateDue(p, [{ key: "private:x", until: "2027-09-18" }])).toBe("2027-09-18");
    expect(nextPrivateDue(EMPTY_PRIVATE, [])).toBeNull();
    expect(JSON.stringify(lockedItems(today, [], today))).not.toMatch(/Electric|bill|health|money/i);
    expect(lockedItems(today, [{ key: "private", until: "2027-09-16" }], today)).toEqual([]);
    expect(lockedItems("2027-09-16", [], today)).toEqual([]);
  });
  it("moves journal pages in once, even if run twice", () => {
    const once = adoptJournal({ ...EMPTY_PRIVATE, journal: { a: "later words" } }, { a: "first words", b: "page" });
    expect(once.journal).toEqual({ a: "first words\n\nlater words", b: "page" });
    expect(adoptJournal(once, { a: "first words", b: "page" })).toEqual(once);
  });
  it("reads and writes money", () => {
    expect(["14.99", "$1,200", ".5", "", "abc", "-4", "1.234"].map(parseMoney)).toEqual([1499, 120000, 50, null, undefined, undefined, undefined]);
    expect([moneyText(1499), moneyText(120000), moneyText(50)]).toEqual(["$14.99", "$1,200", "$0.50"]);
  });
  it("counts fun money from Sunday and averages sleep", () => {
    const spent = [["2027-09-11", 500], ["2027-09-12", 700], [today, 300]].map(([on, amount], i) => ({ id: `${i}`, on: on as string, amount: amount as number, what: "" }));
    expect(spentThisWeek({ ...EMPTY_PRIVATE, fun: { weekly: 9000, spent } }, today)).toBe(1000);
    expect(sleepAverage({ ...EMPTY_PRIVATE, days: { [today]: { sleep: 6 }, "2027-09-14": { sleep: 7.5 }, "2027-09-01": { sleep: 1 } } }, today)).toBe(6.8);
    expect(sleepAverage(EMPTY_PRIVATE, today)).toBeNull();
  });
  it("undoes a payment but keeps journal pages written since", () => {
    const before = add({});
    const now = { ...settle(before, "x", today), journal: { [today]: "hi" } };
    expect(undoPrivate(now, before)).toEqual({ ...before, journal: { [today]: "hi" } });
  });
});
