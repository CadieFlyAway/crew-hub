import { describe, expect, it } from "vitest";
import { EMPTY_PRIVATE, type Private } from "../desktop/src/private";
import { addNotes, type Desk, deleteNote, EMPTY, setDone, tidy, updateNote } from "../desktop/src/state";
import { begin, bothPages, buildDesk, buildPrivate, flattenDesk, flattenPrivate, mergeDesk, mergePrivate, rebase, type Snapshot, stampDesk, stampPrivate } from "../desktop/src/sync";

let now = 1000;
const snap = (d: Desk): Snapshot => JSON.parse(JSON.stringify({ flat: flattenDesk(d), meta: d.sync }));
const snapP = (p: Private): Snapshot => JSON.parse(JSON.stringify({ flat: flattenPrivate(p), meta: p.sync }));
const tracked = (d: Desk, me: string, t = ++now): Desk => ({ ...d, sync: begin(flattenDesk(d), me, t) });
const edit = (d: Desk, f: (d: Desk) => Desk, at = ++now) => stampDesk(d, f(d), at);
const get = (d: Desk, ...others: Desk[]) => mergeDesk(d, others.map(snap));
/** Everything but this computer's own name and order. */
const view = (d: Desk) => Object.fromEntries(Object.entries(flattenDesk(d)).sort(([a], [b]) => a.localeCompare(b)));

const base = addNotes(EMPTY, ["gloves", "keys"], () => `n${++now}`);
const [id1, id2] = base.notes.map((n) => n.id);
const pair = () => { const a = tracked(base, "A"); return [a, get(tracked(EMPTY, "B", 0), a)] as const; };

describe("Syncing", () => {
  it("copies everything to a new computer, look included", () => {
    const a = tracked({ ...base, groceries: ["milk", "milk", "eggs"], look: { ...EMPTY.look, world: "dark" } }, "A");
    const b = get(tracked(EMPTY, "B", 0), a);
    expect(view(b)).toEqual(view(a));
    expect(b.groceries).toEqual(["milk", "milk", "eggs"]);
    expect(buildDesk(flattenDesk(a), a, a.sync!)).toEqual(a);
  });
  it("settles: once both have seen it, nothing more changes", () => {
    const [first, b] = pair();
    const a = get(first, b); // Learns that B has joined.
    expect(view(a)).toEqual(view(first));
    expect(get(b, a)).toBe(b);
    expect(get(a, b)).toBe(a);
  });
  it("puts together different changes made offline", () => {
    let [a, b] = pair();
    a = edit(a, (d) => setDone(d, id1, "2027-01-01"));
    b = edit(b, (d) => addNotes(updateNote(d, id2, { text: "spare keys" }), ["new"], () => "n9"));
    const [x, y] = [get(a, b), get(b, a)];
    expect(view(x)).toEqual(view(y));
    expect(x.notes.map((n) => [n.text, !!n.doneOn])).toEqual([["gloves", true], ["spare keys", false], ["new", false]]);
  });
  it("carries deletes, and a stale copy can't bring them back", () => {
    let [a, b] = pair();
    const old = b;
    a = edit(a, (d) => deleteNote(d, id1));
    b = get(b, a);
    expect(b.notes.map((n) => n.id)).toEqual([id2]);
    expect(get(b, old, a).notes).toHaveLength(1);
    expect(get(a, old).notes).toHaveLength(1);
  });
  it("carries a finished task that was tidied away between saves", () => {
    let [a, b] = pair();
    a = edit(a, (d) => setDone(d, id1, "2027-01-01"));
    a = tidy(a, "2027-01-02"); // As when the app starts: tidied, not yet saved.
    a = edit(a, (d) => ({ ...d, groceries: ["x"] }));
    expect(get(b, a).notes.map((n) => n.id)).toEqual([id2]);
  });
  it("keeps an edit over a delete made without seeing it", () => {
    let [a, b] = pair();
    a = edit(a, (d) => updateNote(d, id1, { text: "blue gloves" }), 5000);
    b = edit(b, (d) => deleteNote(d, id1), 9000);
    expect(get(a, b).notes.find((n) => n.id === id1)?.text).toBe("blue gloves");
    expect(view(get(a, b))).toEqual(view(get(b, a)));
  });
  it("lets an edit made after seeing another win, even with a slow clock", () => {
    let [a, b] = pair();
    a = edit(a, (d) => updateNote(d, id1, { text: "from A" }), 900_000);
    b = edit(get(b, a), (d) => updateNote(d, id1, { text: "from B, later" }), 5);
    expect(get(a, b).notes.find((n) => n.id === id1)?.text).toBe("from B, later");
  });
  it("ends the same whatever the order, with three computers", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let round = 0; round < 60; round++) {
      const first = tracked(base, "A");
      let all = [first, get(tracked(EMPTY, "B", 0), first), get(tracked(EMPTY, "C", 0), first)];
      for (let step = 0; step < 14; step++) {
        const i = rnd(3);
        const d = all[i];
        const n = d.notes[rnd(Math.max(1, d.notes.length))];
        const act = [
          (x: Desk) => (n ? updateNote(x, n.id, { text: `t${rnd(99)}` }) : x), (x: Desk) => (n ? deleteNote(x, n.id) : x),
          (x: Desk) => addNotes(x, ["z"], () => `z${++now}`), (x: Desk) => ({ ...x, groceries: rnd(2) ? [...x.groceries, "milk"] : x.groceries.slice(1) }),
          (x: Desk) => ({ ...x, journal: { ...x.journal, d: `${x.journal.d ?? ""}\nline ${rnd(99)}` } }),
          (x: Desk) => ({ ...x, energy: rnd(2) ? null : { level: "low" as const, on: "d" } }),
        ][rnd(6)];
        all = all.map((x, j) => (j === i ? edit(x, act, rnd(2000)) : x));
        if (rnd(3) === 0) { const j = rnd(3); if (j !== i) all = all.map((x, k) => (k === j ? get(x, all[i]) : x)); }
      }
      for (let k = 0; k < 3; k++) all = all.map((x, i) => get(x, ...all.filter((_, j) => j !== i)));
      expect(view(all[1])).toEqual(view(all[0]));
      expect(view(all[2])).toEqual(view(all[0]));
      expect(get(all[0], all[1], all[2])).toBe(all[0]);
    }
  });
});

describe("Syncing private rooms", () => {
  const p: Private = { ...EMPTY_PRIVATE, journal: { d: "Morning." }, fun: { weekly: 9000, spent: [{ id: "s", on: "d", amount: 5, what: "x" }] }, days: { d: { water: 3 } }, dues: [{ id: "e", room: "money", name: "Electric", amount: 1, due: "2027-01-01", repeat: "month", trial: false, day: 1, last: null }] };
  const track = (x: Private, me: string, t: number): Private => ({ ...x, sync: begin(flattenPrivate(x), me, t) });
  const change = (x: Private, c: Partial<Private>) => stampPrivate(x, { ...x, ...c }, ++now);

  it("comes back whole", () => { const a = track(p, "A", 1); expect(buildPrivate(flattenPrivate(a), a, a.sync!)).toEqual(a); });
  it("keeps both journal versions, and separate check-ins from one day", () => {
    const a0 = track(p, "A", 1);
    const b0 = mergePrivate(track(EMPTY_PRIVATE, "B", 0), [snapP(a0)]);
    const a = change(a0, { journal: { d: "Morning.\nWon the game." }, days: { d: { water: 5 } } });
    const b = change(b0, { journal: { d: "Morning.\nCalled Mom." }, days: { d: { water: 3, mood: 1 } } });
    const x = mergePrivate(a, [snapP(b)]), y = mergePrivate(b, [snapP(a)]);
    expect(x.journal.d).toBe("Morning.\nWon the game.\n\nCalled Mom.");
    expect(flattenPrivate(x)).toEqual(expect.objectContaining(flattenPrivate(y)));
    expect(x.days.d).toEqual({ water: 5, mood: 1 });
  });
  it("joins a second computer's own pages rather than replacing them", () => {
    const b = mergePrivate(track({ ...EMPTY_PRIVATE, journal: { d: "Written here first" } }, "B", 0), [snapP(track(p, "A", 1))]);
    expect(b.journal.d).toContain("Written here first");
    expect(b.journal.d).toContain("Morning.");
    expect(b.fun.weekly).toBe(9000);
  });
});

describe("A page that changes while you type", () => {
  it("keeps both", () => {
    expect(rebase("Hi there. From B.", "Hi there.", "Hi there. More.")).toBe("Hi there. From B. More.");
    expect(rebase("Hi.", "Hi.", "Hi. More.")).toBe("Hi. More.");
    expect(rebase("New from B", "Hi.", "Hi.")).toBe("New from B");
    expect(bothPages("a\nb", "a\nb\nc")).toBe("a\nb\nc");
  });
});
