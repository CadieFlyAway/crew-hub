/**
 * Work hours, class years and semester pace, from the college's Work
 * Program: 150 hours a semester (10 a week) in years 1 and 2; 150, 180 or
 * 240 in years 3 and 4. Pure functions: no database access.
 */
import { isDirector, isStaff, tierIn } from "./permissions";
import { TIER, type Actor, type Check, type Membership, type Unit } from "./types";

export const CLASS_YEARS: Record<number, string> = {
  1: "First-year",
  2: "Sophomore",
  3: "Junior",
  4: "Senior",
};

/** What the college expects in each year, shown beside the tier. */
export const YEAR_FOCUS: Record<number, string> = {
  1: "Focus on the basics",
  2: "Exercise skills",
  3: "Become a crew leader",
  4: "Train new crew members",
};

export const DEFAULT_TARGET = 150;

/** Hour targets allowed for a class year. Years 3 and 4 may take more. */
export const targetsFor = (classYear: number | null): number[] =>
  classYear !== null && classYear >= 3 ? [150, 180, 240] : [150];

export const isCrew = (p: { staffRole: string | null; coachTeam: string | null }) =>
  p.staffRole === null && p.coachTeam === null;

/** Today's date at the college, as YYYY-MM-DD. */
export const collegeToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);

export const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

const dayNumber = (d: string) => Date.parse(d + "T00:00:00Z") / 86_400_000;

export interface Semester {
  id: string;
  name: string;
  starts: string;
  ends: string;
}

export const semesterOn = (semesters: Semester[], date: string) =>
  semesters.find((s) => s.starts <= date && date <= s.ends) ?? null;

export function checkSemester(s: Omit<Semester, "id">, others: Semester[]): Check {
  if (!s.name.trim()) return { ok: false, reason: "Name the semester." };
  if (!isDate(s.starts) || !isDate(s.ends)) return { ok: false, reason: "Use real dates." };
  if (s.ends <= s.starts) return { ok: false, reason: "The semester must end after it starts." };
  if (dayNumber(s.ends) - dayNumber(s.starts) > 200)
    return { ok: false, reason: "That is longer than a semester." };
  const clash = others.find((o) => o.starts <= s.ends && s.starts <= o.ends);
  if (clash) return { ok: false, reason: `It overlaps ${clash.name}.` };
  return { ok: true };
}

/** Reads "2", "1.5" or "1:30" as minutes, in quarter hours. */
export function parseHours(input: string): number | null {
  const s = input.trim();
  let minutes: number;
  const hm = s.match(/^(\d{1,2}):([0-5]\d)$/);
  if (hm) minutes = Number(hm[1]) * 60 + Number(hm[2]);
  else if (/^\d{0,2}(\.\d+)?$/.test(s) && s !== "" && s !== ".") minutes = Math.round(Number(s) * 60);
  else return null;
  return minutes > 0 && minutes % 15 === 0 ? minutes : null;
}

export const MAX_MINUTES_PER_DAY = 12 * 60;

export function checkHourEntry(args: {
  actor: Actor;
  unit: Unit | undefined;
  date: string;
  minutes: number | null;
  semester: Semester | null;
  today: string;
  /** Minutes already logged by this person on that date. */
  dayTotal: number;
}): Check {
  const { actor, unit, date, minutes, semester, today, dayTotal } = args;
  const fail = (reason: string): Check => ({ ok: false, reason });
  if (!isCrew(actor)) return fail("Only crew members log work hours.");
  if (!unit || tierIn(actor, unit.id) === TIER.NONE) return fail("Choose one of your units.");
  if (!isDate(date)) return fail("Choose a date.");
  if (date > today) return fail("You can’t log hours for a day that hasn’t happened.");
  if (!semester || date < semester.starts || date > semester.ends)
    return fail("That date isn’t in the current semester.");
  if (minutes === null) return fail("Enter hours in quarter hours, such as 2, 1.5 or 1:45.");
  if (dayTotal + minutes > MAX_MINUTES_PER_DAY)
    return fail("That’s more than 12 hours in one day. Check the entries for that date.");
  return { ok: true };
}

/**
 * Who may approve or send back an entry: never its owner. Secret units:
 * the Director only. Otherwise staff, or the Lead of the entry's unit.
 */
export function canApproveHours(a: Actor, entry: { personId: string; unitId: string }, unit: Unit): boolean {
  if (entry.personId === a.id) return false;
  if (unit.secret) return isDirector(a);
  if (isStaff(a)) return true;
  return tierIn(a, unit.id) === TIER.LEAD;
}

/** Whose hour totals a viewer may see: their own, staff see all crew, Leads see their unit's members. */
export function canSeeHoursOf(a: Actor, personId: string, memberships: Membership[], units: Unit[]): boolean {
  if (personId === a.id || isStaff(a)) return true;
  const led = new Set(
    a.memberships
      .filter((m) => m.tier === TIER.LEAD && !units.find((u) => u.id === m.unitId)?.secret)
      .map((m) => m.unitId),
  );
  return memberships.some((m) => m.personId === personId && led.has(m.unitId));
}

export type PaceStatus = "done" | "on_pace" | "behind" | "not_started";

/**
 * Where someone stands against their target. Expected hours grow evenly
 * from the first to the last day of the semester. "Behind" means more than
 * one week's worth short, counting pending hours.
 */
export function pace(args: {
  semester: Semester;
  today: string;
  targetMinutes: number;
  approved: number;
  pending: number;
}) {
  const { semester, today, targetMinutes, approved, pending } = args;
  const total = dayNumber(semester.ends) - dayNumber(semester.starts) + 1;
  const elapsed = Math.min(total, Math.max(0, dayNumber(today) - dayNumber(semester.starts) + 1));
  const expected = Math.round((targetMinutes * elapsed) / total);
  const week = (targetMinutes * 7) / total;
  const logged = approved + pending;
  const status: PaceStatus =
    approved >= targetMinutes
      ? "done"
      : elapsed === 0
        ? "not_started"
        : logged >= expected - week
          ? "on_pace"
          : "behind";
  return { expected, status, weeksLeft: Math.ceil((total - elapsed) / 7), remaining: Math.max(0, targetMinutes - approved) };
}

export const PACE_LABEL: Record<PaceStatus, string> = {
  done: "Target met",
  on_pace: "On pace",
  behind: "Behind",
  not_started: "Not started",
};

/** 90 → "1.5", 105 → "1.75". */
export const hoursText = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100);

/* ---------- Learning outcomes ---------- */

/** Common outcomes are the college's: Director only. Unit goals: staff, or that unit's Lead. */
export function canEditOutcomes(a: Actor, unit: Unit | null): boolean {
  if (!unit) return isDirector(a);
  if (unit.secret) return isDirector(a);
  return isStaff(a) || tierIn(a, unit.id) === TIER.LEAD;
}
