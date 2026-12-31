/**
 * Merging the same data from several computers. Pure functions.
 *
 * Everything is flattened into small named pieces, such as "notes/<id>". Each
 * piece remembers how many times each computer has changed it. If one side has
 * seen all of the other's changes, it wins. If both changed it without seeing
 * each other, the later one wins, except that nothing written is lost to a
 * delete and journal pages keep both.
 *
 * Merging in any order, any number of times, ends in the same place.
 */
import { type Private, withPrivateDefaults } from "./private";
import { type Desk, withDefaults } from "./state";

type Flat = Record<string, unknown>;
interface Mark {
  /** Changes by each computer. */
  v: Record<string, number>;
  /** When it last changed, pushed forward if needed so a slow clock can't undo newer work. */
  t: number;
  gone?: 1;
}
export interface Meta { me: string; clock: number; marks: Record<string, Mark> }
export interface Snapshot { flat: Flat; meta: Meta }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const has = (o: object, k: string) => Object.hasOwn(o, k);

/** Starts keeping track. A computer joining others starts at 0, so its leftovers lose to what's there. */
export function begin(flat: Flat, me: string, t: number): Meta {
  return { me, clock: t, marks: Object.fromEntries(Object.keys(flat).map((k) => [k, { v: { [me]: 1 }, t }])) };
}

/** Marks what changed between two versions on this computer. */
export function stamp(meta: Meta, before: Flat, after: Flat, now: number): Meta {
  const t = Math.max(now, meta.clock + 1);
  const marks = { ...meta.marks };
  let changed = false;
  const bump = (k: string, gone: boolean) => {
    const v = marks[k]?.v ?? {};
    marks[k] = { v: { ...v, [meta.me]: (v[meta.me] ?? 0) + 1 }, t, ...(gone && { gone: 1 as const }) };
    changed = true;
  };
  for (const k of Object.keys(after)) if (!marks[k] || marks[k].gone || !has(before, k) || !same(before[k], after[k])) bump(k, false);
  for (const k of Object.keys(marks)) if (!marks[k].gone && !has(after, k)) bump(k, true);
  return changed ? { ...meta, clock: t, marks } : meta;
}

const sees = (a: Mark, b: Mark) => Object.entries(b.v).every(([d, n]) => (a.v[d] ?? 0) >= n);
const union = (a: Mark, b: Mark) => {
  const v = { ...a.v };
  for (const [d, n] of Object.entries(b.v)) v[d] = Math.max(v[d] ?? 0, n);
  return v;
};

/** Two versions of one day's page. The same answer whichever way round they come. */
export function bothPages(a: string, b: string): string {
  if (a.includes(b)) return a;
  if (b.includes(a)) return b;
  // Shares its opening words? Keep those once.
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const cut = a.lastIndexOf("\n", i - 1) + 1;
  return `${a.slice(0, cut)}${a.slice(cut).trimEnd()}\n\n${b.slice(cut)}`;
}

/** Puts another computer's version into this one's. `changed` is false if there was nothing new. */
export function merge(mine: Snapshot, theirs: Snapshot): Snapshot & { changed: boolean } {
  const flat = { ...mine.flat };
  const marks = { ...mine.meta.marks };
  let changed = false;
  for (const [k, b] of Object.entries(theirs.meta.marks)) {
    const a = marks[k];
    const theirValue = theirs.flat[k];
    const take = () => { if (b.gone) delete flat[k]; else flat[k] = theirValue; };
    if (!b.gone && !has(theirs.flat, k)) continue; // Incomplete. Leave it alone.
    if (!a) {
      marks[k] = b;
      take();
      changed = true;
      continue;
    }
    const aSees = sees(a, b), bSees = sees(b, a);
    if (aSees && bSees && !!a.gone === !!b.gone && (a.gone || same(flat[k], theirValue))) continue;
    if (aSees && !bSees) continue;
    changed = true;
    if (bSees && !aSees) {
      marks[k] = b;
      take();
      continue;
    }
    // Both changed it without seeing each other.
    const joined: Mark = { v: union(a, b), t: Math.max(a.t, b.t) };
    if (a.gone && b.gone) marks[k] = { ...joined, gone: 1 };
    else {
      marks[k] = joined;
      if (a.gone) take();
      else if (!b.gone) {
        const x = flat[k], y = theirValue;
        const mineFirst = a.t !== b.t ? a.t < b.t : JSON.stringify(x) < JSON.stringify(y);
        const [older, newer] = mineFirst ? [x, y] : [y, x];
        flat[k] = k.startsWith("journal/") ? bothPages(String(older), String(newer)) : newer;
      }
    }
  }
  return { flat, meta: { me: mine.meta.me, clock: Math.max(mine.meta.clock, theirs.meta.clock), marks }, changed };
}

/* ---------- Into pieces and back ---------- */

const each = (o: Record<string, unknown>, name: string): [string, unknown][] => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [`${name}/${k}`, v]);
const byId = <T extends { id: string }>(xs: T[], name: string): [string, unknown][] => xs.map((x) => [`${name}/${x.id}`, x]);

/** What's under a name, without the name. */
const under = <T,>(flat: Flat, name: string) => Object.entries(flat).filter(([k]) => k.startsWith(`${name}/`)).map(([k, v]) => [k.slice(name.length + 1), v as T] as const);

/** Keeps this computer's order, with new things at the end. */
function inOrder<T>(before: string[], now: (readonly [string, T])[]): T[] {
  const place = new Map(before.map((k, i) => [k, i]));
  return [...now].sort((a, b) => (place.get(a[0]) ?? 1e9) - (place.get(b[0]) ?? 1e9)).map(([, v]) => v);
}

/** Groceries are only words, so two of the same are told apart by count. */
const groceryKeys = (xs: string[]) => xs.map((x, i) => `${x}#${xs.slice(0, i).filter((y) => y === x).length}`);

export function flattenDesk(d: Desk): Flat {
  const keys = groceryKeys(d.groceries);
  return Object.fromEntries([
    ...byId(d.notes, "notes"), ...byId(d.goals, "goals"),
    ...d.groceries.map((g, i): [string, unknown] => [`groceries/${keys[i]}`, g]),
    ...d.snoozes.map((s): [string, unknown] => [`snoozes/${s.key}`, s.until]),
    ...d.calendars.map((c): [string, unknown] => [`calendars/${c.name}`, c]),
    ...each(d.journal, "journal"), ...each(d.cards, "cards"), ...each({ ...d.look }, "look"),
    ...(["focus", "energy", "privateDue"] as const).flatMap((k): [string, unknown][] => (d[k] === null ? [] : [[k, d[k]]])),
  ]);
}

export function buildDesk(flat: Flat, was: Desk, sync: Meta): Desk {
  return withDefaults({
    ...was, sync,
    notes: inOrder(was.notes.map((n) => n.id), under<Desk["notes"][0]>(flat, "notes")),
    goals: inOrder(was.goals.map((n) => n.id), under<Desk["goals"][0]>(flat, "goals")),
    groceries: inOrder(groceryKeys(was.groceries), under<string>(flat, "groceries")),
    snoozes: under<string>(flat, "snoozes").map(([key, until]) => ({ key, until })),
    calendars: inOrder(was.calendars.map((c) => c.name), under<Desk["calendars"][0]>(flat, "calendars")),
    journal: Object.fromEntries(under<string>(flat, "journal")),
    cards: Object.fromEntries(under<Desk["cards"][string]>(flat, "cards")),
    look: { ...was.look, ...Object.fromEntries(under(flat, "look")) },
    focus: (flat.focus as Desk["focus"]) ?? null,
    energy: (flat.energy as Desk["energy"]) ?? null,
    privateDue: (flat.privateDue as string) ?? null,
  });
}

export function flattenPrivate(p: Private): Flat {
  return Object.fromEntries([
    ...each(p.journal, "journal"), ...byId(p.dues, "dues"), ...byId(p.fun.spent, "spent"),
    ...Object.entries(p.days).flatMap(([day, c]) => each(c, `days/${day}`)),
    ["weekly", p.fun.weekly], ["lockAfter", p.lockAfter],
  ]);
}

export function buildPrivate(flat: Flat, was: Private, sync: Meta): Private {
  const days: Private["days"] = {};
  for (const [k, v] of under<number>(flat, "days")) {
    const [day, what] = k.split("/");
    days[day] = { ...days[day], [what]: v };
  }
  return withPrivateDefaults({
    ...was, sync, days,
    journal: Object.fromEntries(under<string>(flat, "journal")),
    dues: inOrder(was.dues.map((x) => x.id), under<Private["dues"][0]>(flat, "dues")),
    fun: { weekly: (flat.weekly as number) ?? was.fun.weekly, spent: inOrder(was.fun.spent.map((x) => x.id), under<Private["fun"]["spent"][0]>(flat, "spent")) },
    lockAfter: (flat.lockAfter as number) ?? was.lockAfter,
  });
}

/** Changes made here, marked if this computer syncs. */
export const stampDesk = (was: Desk, next: Desk, now: number): Desk => (was.sync ? { ...next, sync: stamp(was.sync, flattenDesk(was), flattenDesk(next), now) } : next);
export const stampPrivate = (was: Private, next: Private, now: number): Private => (was.sync ? { ...next, sync: stamp(was.sync, flattenPrivate(was), flattenPrivate(next), now) } : next);

/** All the other computers' versions into this one. The same object back if nothing was new. */
export function mergeDesk(d: Desk, others: Snapshot[]): Desk {
  if (!d.sync) return d;
  let mine: Snapshot = { flat: flattenDesk(d), meta: d.sync };
  let changed = false;
  for (const o of others) { const r = merge(mine, o); mine = r; changed ||= r.changed; }
  return changed ? buildDesk(mine.flat, d, mine.meta) : d;
}
export function mergePrivate(p: Private, others: Snapshot[]): Private {
  if (!p.sync) return p;
  let mine: Snapshot = { flat: flattenPrivate(p), meta: p.sync };
  let changed = false;
  for (const o of others) { const r = merge(mine, o); mine = r; changed ||= r.changed; }
  return changed ? buildPrivate(mine.flat, p, mine.meta) : p;
}

/** Words typed since `base`, put onto a page that changed underneath. */
export const rebase = (page: string, base: string, typed: string) => (page === base ? typed : typed === base ? page : typed.startsWith(base) ? page + typed.slice(base.length) : bothPages(page, typed));
