/** What The Athenaeum desktop app reads from Crew Hub. Read-only, and only what its owner may see. */
import { eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { hash } from "./auth/session.server";
import { hourTotals, loadActor, loadCalendar, loadOrg, type DB } from "./data.server";
import type { CrewSnapshot } from "./desk";
import { addDays, canApproveHours, collegeToday, DEFAULT_TARGET, hoursText, isCrew, pace, semesterOn } from "./hours";
import { canSeeUnit, canUseDesk } from "./permissions";
import { TIER, type Actor } from "./types";

/** The staff member whose connected computer sent this request, or null. */
export async function deskActor(d: DB, request: Request): Promise<Actor | null> {
  const key = request.headers.get("authorization")?.match(/^Bearer ([\w-]{43})$/)?.[1];
  if (!key) return null;
  const row = await d.select().from(schema.deskKeys).where(eq(schema.deskKeys.id, await hash(key))).get();
  const a = row ? await loadActor(d, row.personId) : null;
  return a && canUseDesk(a) ? a : null;
}

export async function crewSnapshot(d: DB, a: Actor): Promise<CrewSnapshot> {
  const today = collegeToday();
  const [org, { semesters, events }, pending] = await Promise.all([
    loadOrg(d),
    loadCalendar(d),
    d.select({ personId: schema.hourEntries.personId, unitId: schema.hourEntries.unitId })
      .from(schema.hourEntries).where(eq(schema.hourEntries.status, "pending")).all(),
  ]);
  const units = org.units.filter((u) => u.active && canSeeUnit(a, u));
  const people = org.people.filter((p) => p.active && p.id !== a.id);

  const sem = semesterOn(semesters, today);
  const totals = sem ? await hourTotals(d, sem.starts, sem.ends) : null;
  const behind = !sem || !totals ? [] : people.filter(isCrew).flatMap((p) => {
    const t = totals.get(p.id) ?? { approved: 0, pending: 0 };
    const s = pace({ semester: sem, today, targetMinutes: (p.hoursTarget ?? DEFAULT_TARGET) * 60, ...t, events });
    if (s.status !== "behind") return [];
    const gap = s.expected - t.approved - t.pending;
    return [{ id: p.id, name: p.name, gap, short: hoursText(gap) }];
  }).sort((x, y) => y.gap - x.gap).map(({ id, name, short }) => ({ id, name, short }));

  return {
    name: a.name,
    people: people.map((p) => ({ id: p.id, name: p.name })),
    units: units.map((u) => ({ id: u.id, name: u.short })),
    toApprove: pending.filter((e) => {
      const u = org.units.find((x) => x.id === e.unitId);
      return u && canApproveHours(a, e, u);
    }).length,
    behind,
    noLead: units
      .filter((u) => !u.noLeads && !org.memberships.some((m) => m.unitId === u.id && m.tier === TIER.LEAD))
      .map((u) => ({ id: u.id, name: u.name })),
    events: events.filter((e) => e.ends >= today && e.starts <= addDays(today, 60)),
  };
}
