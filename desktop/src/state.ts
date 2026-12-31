/** Everything The Athenaeum saves on this computer, and the changes to it. Pure functions. */
import type { DeskItem, DeskNote } from "../../app/lib/desk";
import { addDays } from "../../app/lib/hours";
import type { Meta } from "./sync";
import { type RoomId, WORLDS, type WorldId } from "./worlds/worlds";

export type Part = "morning" | "afternoon" | "evening";
export type Energy = "any" | "five" | "low" | "deep";

/** A note, plus where it lives and how long it takes. The extras are missing on notes from older versions. */
export interface Task extends DeskNote {
  room?: RoomId | null;
  min?: number;
  part?: Part | null;
  /** The day it was finished. It stays crossed off until the day is over. */
  doneOn?: string | null;
}

export interface Goal {
  id: string;
  name: string;
  done: number;
  total: number;
  /** The smallest next step. */
  next: string;
}

/** An event from an imported calendar file. */
export interface CalEvent {
  id: string;
  name: string;
  starts: string;
  ends: string;
  /** "14:00", or null for all day. */
  time: string | null;
  place?: string;
}

/** Bringing in a calendar with the same name replaces it, so updating never doubles anything. */
export interface Calendar {
  name: string;
  /** The day it was brought in, and the last day it covers. */
  on: string;
  until: string;
  /** Set if it updates itself from a web link. The link itself is kept encrypted elsewhere. */
  link?: string;
  events: CalEvent[];
}

export interface Look {
  world: WorldId;
  time: "clock" | "0" | "1" | "2" | "3";
  weather: "clear" | "rain" | "snow" | "fog" | "storm";
  mode: "own" | "light" | "dark";
  calm: boolean;
  lights: boolean;
  sound: boolean;
  card: boolean;
  reversals: boolean;
  /** Game Day's school colors. */
  main: string;
  accent: string;
  /** Rooms left out of the menu. */
  hidden: RoomId[];
}

export interface Desk {
  notes: Task[];
  /** Crew Hub items set aside until a date. */
  snoozes: { key: string; until: string }[];
  focus: { key: string; note: string; at: number } | null;
  goals: Goal[];
  groceries: string[];
  calendars: Calendar[];
  /** One entry and one card per day, by date. Pages move into the vault once there's a lock. */
  journal: Record<string, string>;
  cards: Record<string, { n: number; reversed: boolean }>;
  /** The next day something private is due, so a locked room can still say so. Never says what. */
  privateDue: string | null;
  /** Only counts on the day it was picked, so a hard day doesn't follow you. */
  energy: { level: Energy; on: string } | null;
  look: Look;
  /** Only on computers that sync. */
  sync?: Meta;
}

export const EMPTY: Desk = {
  notes: [], snoozes: [], focus: null, goals: [], groceries: [], calendars: [], journal: {}, cards: {}, privateDue: null, energy: null,
  look: {
    world: "astra", time: "clock", weather: "clear", mode: "own", calm: false, lights: false, sound: false,
    card: true, reversals: true, main: "#14284f", accent: "#f2b632", hidden: [],
  },
};

/** Fills in whatever a file from an older version doesn't have. */
export function withDefaults(saved: Partial<Desk> | null): Desk {
  const look = { ...EMPTY.look, ...saved?.look };
  return { ...EMPTY, ...saved, look: { ...look, world: look.world in WORLDS ? look.world : EMPTY.look.world } };
}

/** Clears yesterday's finished tasks. */
export const tidy = (d: Desk, today: string): Desk =>
  d.notes.some((n) => n.doneOn && n.doneOn < today) ? { ...d, notes: d.notes.filter((n) => !n.doneOn || n.doneOn >= today) } : d;

export const open = (d: Desk) => d.notes.filter((n) => !n.doneOn);
export const energyOn = (d: Desk, today: string): Energy => (d.energy?.on === today ? d.energy.level : "any");

export const addNotes = (d: Desk, lines: string[], id: () => string): Desk => ({
  ...d,
  notes: [...d.notes, ...lines.map((text) => ({ id: id(), text, personId: null, unitId: null, status: "inbox" as const, remindOn: null }))],
});

export const updateNote = (d: Desk, id: string, change: Partial<Task>): Desk => ({
  ...d,
  notes: d.notes.map((n) => (n.id === id ? { ...n, ...change } : n)),
});

/** Saves a task from the form, new or changed. */
export const saveTask = (d: Desk, t: Task): Desk => (d.notes.some((n) => n.id === t.id) ? updateNote(d, t.id, t) : { ...d, notes: [...d.notes, t] });

const letGo = (d: Desk, key: string) => (d.focus?.key === key ? null : d.focus);

export const deleteNote = (d: Desk, id: string): Desk => ({ ...d, focus: letGo(d, `note:${id}`), notes: d.notes.filter((n) => n.id !== id) });

/** Crosses a task off, or puts it back. */
export const setDone = (d: Desk, id: string, doneOn: string | null): Desk => ({ ...updateNote(d, id, { doneOn }), focus: doneOn ? letGo(d, `note:${id}`) : d.focus });

export const start = (d: Desk, key: string, now: number): Desk => ({ ...d, focus: { key, note: "", at: now } });

export const bookmark = (d: Desk, note: string, now: number): Desk => (d.focus ? { ...d, focus: { ...d.focus, note, at: now } } : d);

/** Puts an item away until a date, or crosses it off when there's no date. */
export function putAway(d: Desk, item: Pick<DeskItem, "key">, until: string | null, today: string): Desk {
  if (item.key.startsWith("note:")) {
    const id = item.key.slice(5);
    return until ? { ...updateNote(d, id, { remindOn: until }), focus: letGo(d, item.key) } : setDone(d, id, today);
  }
  const snoozes = d.snoozes.filter((s) => s.key !== item.key && s.until > today);
  return { ...d, focus: letGo(d, item.key), snoozes: until ? [...snoozes, { key: item.key, until }] : snoozes };
}

export const notToday = (d: Desk, item: Pick<DeskItem, "key">, today: string) => putAway(d, item, addDays(today, 1), today);

/** Moves a task one day on, counting from today if it's overdue. */
export const later = (d: Desk, t: Task, today: string) => putAway(d, { key: `note:${t.id}` }, addDays(t.remindOn && t.remindOn > today ? t.remindOn : today, 1), today);

/** Undo puts back tasks, goals and groceries, but never touches the journal or the look. */
export const undoTo = (now: Desk, before: Desk): Desk => ({ ...now, notes: before.notes, snoozes: before.snoozes, focus: before.focus, goals: before.goals, groceries: before.groceries, calendars: before.calendars });

export const setCalendar = (d: Desk, c: Calendar): Desk => ({ ...d, calendars: [...d.calendars.filter((x) => x.name !== c.name), c] });

/** One day of imported events: all-day first, then by the clock. */
export const eventsOn = (d: Desk, day: string): CalEvent[] =>
  d.calendars.flatMap((c) => c.events.filter((e) => e.starts <= day && e.ends >= day).map((e) => ({ ...e, id: `${c.name}/${e.id}`, time: e.starts === day ? e.time : null })))
    .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));

export const timeText = (t: string) => `${+t.slice(0, 2) % 12 || 12}:${t.slice(3)} ${+t.slice(0, 2) < 12 ? "am" : "pm"}`;

/** Rough minutes. Crew Hub items don't say, so these are guesses. */
export function minutesOf(d: Desk, item: DeskItem): number {
  if (item.key.startsWith("note:")) return d.notes.find((n) => `note:${n.id}` === item.key)?.min ?? 10;
  if (item.key.startsWith("private")) return 5;
  return item.key.startsWith("date:") || item.key.startsWith("lead:") ? 30 : 10;
}

export const fits = (level: Energy, min: number) => level === "any" || (level === "five" ? min <= 5 : level === "low" ? min <= 10 : min >= 30);

export const minutesText = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`);
/** A task's day in a list: overdue counts as today. */
export const dayOf = (t: Task, today: string) => (t.doneOn ? t.doneOn : t.status === "todo" && t.remindOn ? (t.remindOn < today ? today : t.remindOn) : null);

/** Every day of a month, with blanks so the first lands on its weekday (Sunday first). */
export function monthDays(month: string): (string | null)[] {
  const first = `${month}-01`;
  const days: (string | null)[] = Array(new Date(`${first}T12:00:00Z`).getUTCDay()).fill(null);
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
  return days;
}

export function moveMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** 0 is a new moon, 0.5 a full one. */
export function moonPhase(date: string): number {
  const c = (Date.parse(`${date}T17:00:00Z`) - Date.UTC(2000, 0, 6, 18, 14)) / (29.530588853 * 86_400_000);
  return ((c % 1) + 1) % 1;
}

/** A card that isn't the one you're holding. `random` gives 0 up to 1. */
export function drawTarot(held: number | undefined, reversals: boolean, random: () => number) {
  let n = Math.floor(random() * (held === undefined ? 22 : 21));
  if (held !== undefined && n >= held) n++;
  return { n, reversed: reversals && random() < 0.3 };
}
