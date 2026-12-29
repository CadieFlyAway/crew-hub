/** Everything My Desk saves on this computer, and the changes to it. Pure functions. */
import type { DeskItem, DeskNote } from "../../app/lib/desk";
import { addDays } from "../../app/lib/hours";

export interface Desk {
  notes: DeskNote[];
  /** Crew Hub items set aside until a date. */
  snoozes: { key: string; until: string }[];
  focus: { key: string; note: string; at: number } | null;
}

export const EMPTY: Desk = { notes: [], snoozes: [], focus: null };

export const addNotes = (d: Desk, lines: string[], id: () => string): Desk => ({
  ...d,
  notes: [...d.notes, ...lines.map((text) => ({ id: id(), text, personId: null, unitId: null, status: "inbox" as const, remindOn: null }))],
});

export const updateNote = (d: Desk, id: string, change: Partial<DeskNote>): Desk => ({
  ...d,
  notes: d.notes.map((n) => (n.id === id ? { ...n, ...change } : n)),
});

export const deleteNote = (d: Desk, id: string): Desk => ({ ...d, notes: d.notes.filter((n) => n.id !== id) });

export const start = (d: Desk, key: string, now: number): Desk => ({ ...d, focus: { key, note: "", at: now } });

export const bookmark = (d: Desk, note: string, now: number): Desk => (d.focus ? { ...d, focus: { ...d.focus, note, at: now } } : d);

/** Puts an item away until a date, or for good when there's no date. */
export function putAway(d: Desk, item: DeskItem, until: string | null, today: string): Desk {
  const focus = d.focus?.key === item.key ? null : d.focus;
  if (item.key.startsWith("note:")) {
    const id = item.key.slice(5);
    return { ...(until ? updateNote(d, id, { remindOn: until }) : deleteNote(d, id)), focus };
  }
  const snoozes = d.snoozes.filter((s) => s.key !== item.key && s.until > today);
  return { ...d, focus, snoozes: until ? [...snoozes, { key: item.key, until }] : snoozes };
}

export const notToday = (d: Desk, item: DeskItem, today: string) => putAway(d, item, addDays(today, 1), today);
