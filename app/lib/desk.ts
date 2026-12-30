/**
 * The Athenaeum: what a staff member should look at next, one thing at a time.
 * Pure functions, shared by Crew Hub and the desktop app in desktop/.
 */
import { addDays, type CalendarEvent, rangeText } from "./hours";

export interface DeskNote {
  id: string;
  text: string;
  personId: string | null;
  unitId: string | null;
  status: "inbox" | "todo";
  remindOn: string | null;
}

export interface DeskItem {
  /** Names the item across page loads, such as "behind:<person>". */
  key: string;
  title: string;
  why: string;
  /** Where in Crew Hub the work gets done. */
  link: { to: string; label: string } | null;
  /** The button that clears it, and the date it stays away until. No date: it's finished for good. */
  clear: { label: string; until: string | null } | null;
}

/** What Crew Hub tells the app. No notes ever go the other way. */
export interface CrewSnapshot {
  name: string;
  people: { id: string; name: string }[];
  units: { id: string; name: string }[];
  /** Hour entries this person can approve. */
  toApprove: number;
  behind: { id: string; name: string; short: string }[];
  noLead: { id: string; name: string }[];
  events: CalendarEvent[];
}

/** Shown in the app and in Crew Hub, so its owner can check they match. */
export const matchCode = (keyHash: string) => `${keyHash.slice(0, 4)}-${keyHash.slice(4, 8)}`.toUpperCase();

/** How early each kind of date shows up. */
const NOTICE_DAYS: Record<CalendarEvent["kind"], number> = { required: 14, event: 7, break: 7, closed: 7 };

/** Everything ready for attention now, most pressing first. Without Crew Hub, just the notes. */
export function nextUp(args: {
  today: string;
  notes: DeskNote[];
  snoozes: { key: string; until: string }[];
  crew: CrewSnapshot | null;
}): DeskItem[] {
  const { today, notes, snoozes, crew } = args;
  const { toApprove, behind, noLead, events, people } = crew ?? { toApprove: 0, behind: [], noLead: [], events: [], people: [] };
  const away = new Set(snoozes.filter((s) => s.until > today).map((s) => s.key));
  const items: DeskItem[] = [];

  for (const n of notes
    .filter((n) => n.status === "todo" && n.remindOn && n.remindOn <= today)
    .sort((a, b) => a.remindOn!.localeCompare(b.remindOn!))) {
    const name = people.find((p) => p.id === n.personId)?.name ?? null;
    items.push({
      key: `note:${n.id}`,
      title: n.text,
      why: name ? `Your note about ${name}` : "Your note",
      link: name ? { to: `/people/${n.personId}`, label: `Open ${name}` } : null,
      clear: { label: "Done", until: null },
    });
  }
  if (toApprove > 0)
    items.push({
      key: "hours",
      title: `Approve ${toApprove} hour ${toApprove === 1 ? "entry" : "entries"}`,
      why: "Hours don’t count for crew until they’re approved",
      link: { to: "/hours", label: "Open Hours" },
      clear: null,
    });
  for (const e of [...events].sort((a, b) => a.starts.localeCompare(b.starts))) {
    if (e.ends < today || e.starts > addDays(today, NOTICE_DAYS[e.kind])) continue;
    items.push({
      key: `date:${e.id}`,
      title: `Get ready for ${e.name}`,
      why: rangeText(e.starts, e.ends),
      link: null,
      clear: { label: "I’m ready", until: addDays(e.ends, 1) },
    });
  }
  for (const p of behind)
    items.push({
      key: `behind:${p.id}`,
      title: `Check in with ${p.name}`,
      why: `${p.short} hours short of pace`,
      link: { to: `/people/${p.id}`, label: `Open ${p.name}` },
      clear: { label: "Checked in", until: addDays(today, 7) },
    });
  for (const u of noLead)
    items.push({
      key: `lead:${u.id}`,
      title: `Find a Lead for ${u.name}`,
      why: "Nobody holds the Lead spot",
      link: { to: "/units", label: "Open Units" },
      clear: { label: "Working on it", until: addDays(today, 7) },
    });
  return items.filter((i) => !away.has(i.key));
}

export const MAX_LINE = 500;
export const MAX_LINES = 30;

/** One note per line. Refuses rather than cutting anything off. */
export function splitDump(input: string): { ok: true; lines: string[] } | { ok: false; reason: string } {
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]\s+)?/, "").trim())
    .filter(Boolean);
  if (!lines.length) return { ok: false, reason: "Type something first. Messy is fine." };
  if (lines.length > MAX_LINES) return { ok: false, reason: `That’s ${lines.length} lines. Save up to ${MAX_LINES} at a time.` };
  if (lines.some((l) => l.length > MAX_LINE))
    return { ok: false, reason: `One line is over ${MAX_LINE} characters. Break it into a few lines.` };
  return { ok: true, lines };
}

/** The one person a note names, by full or first name. Null if none, or if it could be several. */
export function guessPerson(text: string, people: { id: string; name: string }[]): string | null {
  const has = (name: string) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text);
  const full = people.filter((p) => has(p.name));
  if (full.length) return full.length === 1 ? full[0].id : null;
  const first = people.filter((p) => has(p.name.split(" ")[0]));
  return first.length === 1 ? first[0].id : null;
}

/** When a sorted note comes back. Undefined: not a choice we offer. */
export function remindDate(when: string, date: string, today: string): string | null | undefined {
  if (when === "today") return today;
  if (when === "tomorrow") return addDays(today, 1);
  if (when === "week") return addDays(today, 7);
  if (when === "someday") return null;
  if (when === "date" && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && date >= today) return date;
  return undefined;
}

/** "just now", "20 minutes ago", "3 hours ago", "2 days ago". */
export function agoText(then: number, now: number): string {
  const m = Math.floor((now - then) / 60_000);
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (m < 2) return "just now";
  if (m < 60) return say(m, "minute");
  if (m < 48 * 60) return say(Math.floor(m / 60), "hour");
  return say(Math.floor(m / 1440), "day");
}
