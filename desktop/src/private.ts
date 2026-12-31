/** What the vault holds, and the changes to it. Pure functions. */
import type { DeskItem } from "../../app/lib/desk";
import { addDays, rangeText } from "../../app/lib/hours";
import type { Meta } from "./sync";

export type Repeat = "once" | "day" | "week" | "month" | "year";

/** Something with a due date in a private room: a bill, a trial, a pill, an appointment. */
export interface Due {
  id: string;
  room: "money" | "health";
  name: string;
  /** Cents. */
  amount: number | null;
  due: string;
  repeat: Repeat;
  /** A free trial: you cancel it rather than pay it. */
  trial: boolean;
  /** Day of the month it belongs on, so the 31st comes back after a short month. */
  day: number;
  last: string | null;
}

export interface Private {
  journal: Record<string, string>;
  dues: Due[];
  fun: { weekly: number; spent: { id: string; on: string; amount: number; what: string }[] };
  days: Record<string, { water?: number; mood?: number; sleep?: number }>;
  /** Minutes without a touch before it locks itself. */
  lockAfter: number;
  /** Only on computers that sync. */
  sync?: Meta;
}

export const EMPTY_PRIVATE: Private = { journal: {}, dues: [], fun: { weekly: 0, spent: [] }, days: {}, lockAfter: 15 };
export const withPrivateDefaults = (p: Partial<Private>): Private => ({ ...EMPTY_PRIVATE, ...p });

/** Moves plain journal pages in. Safe to run twice, in case the app stopped halfway. */
export function adoptJournal<T extends Pick<Private, "journal">>(p: T, pages: Record<string, string>): T {
  const journal = { ...p.journal };
  for (const [day, text] of Object.entries(pages)) {
    const had = journal[day];
    journal[day] = !had || had === text ? text : had.includes(text) ? had : `${text}\n\n${had}`;
  }
  return { ...p, journal };
}

/** "14.99", "$1,200" or "" (null). Undefined if it isn't an amount. */
export function parseMoney(input: string): number | null | undefined {
  const s = input.replace(/[$,\s]/g, "");
  if (!s) return null;
  return /^(\d{1,7}(\.\d{0,2})?|\.\d{1,2})$/.test(s) ? Math.round(Number(s) * 100) : undefined;
}
export const moneyText = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** The next time something comes around after `from`. */
export function nextDate(d: Pick<Due, "repeat" | "day">, from: string): string {
  if (d.repeat === "day") return addDays(from, 1);
  if (d.repeat === "week") return addDays(from, 7);
  const [y, m] = from.split("-").map(Number);
  const months = m - 1 + (d.repeat === "year" ? 12 : 1);
  const end = new Date(Date.UTC(y, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, months, Math.min(d.day, end))).toISOString().slice(0, 10);
}

/** Paid, taken or done. One-time things and canceled trials go away; the rest move to their next date. */
export function settle(p: Private, id: string, today: string): Private {
  const d = p.dues.find((x) => x.id === id);
  if (!d) return p;
  if (d.repeat === "once" || d.trial) return { ...p, dues: p.dues.filter((x) => x.id !== id) };
  let due = nextDate(d, d.due);
  // Missed pills and habits are skipped. Missed bills are still owed, one at a time.
  if (d.room === "health") while (due <= today) due = nextDate(d, due);
  return { ...p, dues: p.dues.map((x) => (x.id === id ? { ...x, due, last: today } : x)) };
}

export const saveDue = (p: Private, d: Omit<Due, "day">): Private => {
  const next = { ...d, day: Number(d.due.slice(8)) };
  const old = p.dues.find((x) => x.id === d.id);
  if (old && old.due === d.due) next.day = old.day;
  return { ...p, dues: old ? p.dues.map((x) => (x.id === d.id ? next : x)) : [...p.dues, next] };
};

export const byDue = (a: Due, b: Due) => a.due.localeCompare(b.due);
export const settleLabel = (d: Due) => (d.trial ? "Canceled it" : d.room === "money" ? "Paid" : "Done");
export const dueText = (d: Due, today: string) => (d.due < today ? `Was due ${rangeText(d.due, d.due)}` : d.due === today ? "Due today" : rangeText(d.due, d.due));

/** Bills show up three days early, trials two, everything else on its day. */
const showsOn = (d: Due) => addDays(d.due, d.trial ? -2 : d.room === "money" ? -3 : 0);
const keyOf = (d: Due) => `private:${d.id}`;
const awayUntil = (d: Due, snoozes: { key: string; until: string }[]) => snoozes.find((s) => s.key === keyOf(d))?.until ?? "";

export const privateItems = (p: Private, snoozes: { key: string; until: string }[], today: string): DeskItem[] =>
  p.dues.filter((d) => showsOn(d) <= today && awayUntil(d, snoozes) <= today).sort((a, b) => Number(a.room === "money") - Number(b.room === "money") || byDue(a, b)).map((d) => ({
    key: keyOf(d),
    title: d.trial ? `Cancel ${d.name}` : d.room === "money" ? `Pay ${d.name}` : d.name,
    why: [d.amount !== null && moneyText(d.amount), dueText(d, today)].filter(Boolean).join(" · "),
    link: null,
    clear: { label: settleLabel(d), until: null },
  }));

/** The first day anything private needs showing. The only thing kept outside the vault. */
export const nextPrivateDue = (p: Private, snoozes: { key: string; until: string }[]): string | null =>
  p.dues.map((d) => [showsOn(d), awayUntil(d, snoozes)].sort()[1]).sort()[0] ?? null;

/** What shows on the list while the rooms are locked. */
export const lockedItems = (due: string | null, snoozes: { key: string; until: string }[], today: string): DeskItem[] =>
  due && due <= today && !snoozes.some((s) => s.key === "private" && s.until > today)
    ? [{ key: "private", title: "Something private is due", why: "Unlock to see what it is", link: null, clear: null }]
    : [];

/** Weeks start on Sunday. */
export const weekStart = (today: string) => addDays(today, -new Date(`${today}T12:00:00Z`).getUTCDay());
export const spentThisWeek = (p: Private, today: string) => p.fun.spent.filter((s) => s.on >= weekStart(today)).reduce((n, s) => n + s.amount, 0);

export const setDay = (p: Private, day: string, c: Private["days"][string]): Private => ({ ...p, days: { ...p.days, [day]: { ...p.days[day], ...c } } });

/** Average hours over the last seven days that have a number. */
export function sleepAverage(p: Private, today: string): number | null {
  const n = Array.from({ length: 7 }, (_, i) => p.days[addDays(today, -i)]?.sleep).filter((x) => x !== undefined);
  return n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : null;
}

/** Undo puts back bills, care and spending, never the journal or the day's check-ins. */
export const undoPrivate = (now: Private, before: Private): Private => ({ ...now, dues: before.dues, fun: before.fun });
