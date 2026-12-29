/** Loads one staff member's desk. Every query is limited to its owner. */
import { asc, eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { hourTotals, loadCalendar, loadOrg, type DB } from "./data.server";
import { nextUp } from "./desk";
import { canApproveHours, collegeToday, DEFAULT_TARGET, hoursText, isCrew, pace, semesterOn } from "./hours";
import { canSeeUnit } from "./permissions";
import { TIER, type Actor } from "./types";

export async function loadDesk(d: DB, a: Actor) {
  const today = collegeToday();
  const [org, { semesters, events }, pending, notes, snoozes, focus] = await Promise.all([
    loadOrg(d),
    loadCalendar(d),
    d.select({ personId: schema.hourEntries.personId, unitId: schema.hourEntries.unitId })
      .from(schema.hourEntries).where(eq(schema.hourEntries.status, "pending")).all(),
    d.select().from(schema.deskNotes).where(eq(schema.deskNotes.ownerId, a.id)).orderBy(asc(schema.deskNotes.createdAt), asc(schema.deskNotes.id)).all(),
    d.select().from(schema.deskSnoozes).where(eq(schema.deskSnoozes.ownerId, a.id)).all(),
    d.select().from(schema.deskFocus).where(eq(schema.deskFocus.ownerId, a.id)).get(),
  ]);
  const units = org.units.filter((u) => canSeeUnit(a, u));
  const people = org.people.filter((p) => p.active && p.id !== a.id);

  const sem = semesterOn(semesters, today);
  const totals = sem ? await hourTotals(d, sem.starts, sem.ends) : null;
  const behind = !sem || !totals ? [] : people.filter(isCrew).flatMap((p) => {
    const t = totals.get(p.id) ?? { approved: 0, pending: 0 };
    const s = pace({ semester: sem, today, targetMinutes: (p.hoursTarget ?? DEFAULT_TARGET) * 60, ...t, events });
    if (s.status !== "behind") return [];
    const gap = s.expected - t.approved - t.pending;
    return [{ id: p.id, name: p.name, gap, short: hoursText(gap) }];
  }).sort((x, y) => y.gap - x.gap);

  const items = nextUp({
    today,
    notes,
    toApprove: pending.filter((e) => {
      const u = org.units.find((x) => x.id === e.unitId);
      return u && canApproveHours(a, e, u);
    }).length,
    behind,
    noLead: units.filter((u) => u.active && !u.noLeads && !org.memberships.some((m) => m.unitId === u.id && m.tier === TIER.LEAD)),
    events,
    snoozes,
    personName: (id) => org.people.find((p) => p.id === id)?.name ?? null,
  });
  return { today, units, people, notes, items, focus: focus ?? null };
}
