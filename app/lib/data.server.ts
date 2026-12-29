/** Database access shared by routes. */
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import type { Actor, Membership, Seat, StaffRole, Unit } from "./types";

export type DB = ReturnType<typeof db>;
export const db = (env: Env) => drizzle(env.DB, { schema });

export interface Person {
  id: string;
  email: string;
  name: string;
  staffRole: StaffRole | null;
  coachTeam: string | null;
  classYear: number | null;
  hoursTarget: number | null;
  active: boolean;
}

export async function loadActor(d: DB, personId: string): Promise<Actor | null> {
  const p = await d.select().from(schema.people).where(eq(schema.people.id, personId)).get();
  if (!p || !p.active) return null;
  const ms = await d
    .select()
    .from(schema.memberships)
    .where(eq(schema.memberships.personId, p.id))
    .all();
  return {
    id: p.id,
    name: p.name,
    email: p.email,
    staffRole: p.staffRole,
    coachTeam: p.coachTeam,
    memberships: ms.map(toMembership),
  };
}

const toMembership = (m: typeof schema.memberships.$inferSelect): Membership => ({
  personId: m.personId,
  unitId: m.unitId,
  tier: m.tier,
  seatId: m.seatId,
});

/** Everything the unit pages need. Callers filter by what the viewer may see. */
export async function loadOrg(d: DB) {
  const [units, seats, memberships, people] = await Promise.all([
    d.select().from(schema.units).orderBy(asc(schema.units.sort)).all(),
    d.select().from(schema.seats).all(),
    d.select().from(schema.memberships).all(),
    d.select().from(schema.people).orderBy(asc(schema.people.name)).all(),
  ]);
  return {
    units: units as Unit[],
    seats: seats as Seat[],
    memberships: memberships.map(toMembership),
    people: people as Person[],
  };
}

export async function audit(
  d: DB,
  e: {
    actorId: string | null;
    action: string;
    subjectType: string;
    subjectId: string;
    detail?: Record<string, unknown>;
  },
) {
  await d.insert(schema.auditLog).values(e);
}

export function auditFor(d: DB, subjectType: string, subjectIds: string[], limit = 50) {
  return d
    .select()
    .from(schema.auditLog)
    .where(
      and(
        eq(schema.auditLog.subjectType, subjectType),
        inArray(schema.auditLog.subjectId, subjectIds),
      ),
    )
    .orderBy(desc(schema.auditLog.id))
    .limit(limit)
    .all();
}

/** Writes memberships in the given order (order matters for Lead swaps). */
export function membershipWrites(d: DB, writes: Membership[]) {
  return writes.map((w) =>
    w.tier === 0
      ? d
          .delete(schema.memberships)
          .where(
            and(
              eq(schema.memberships.personId, w.personId),
              eq(schema.memberships.unitId, w.unitId),
            ),
          )
      : d
          .insert(schema.memberships)
          .values({ ...w, updatedAt: Date.now() })
          .onConflictDoUpdate({
            target: [schema.memberships.personId, schema.memberships.unitId],
            set: { tier: w.tier, seatId: w.seatId, updatedAt: Date.now() },
          }),
  );
}

type BatchItem = Parameters<DB["batch"]>[0][number];

/** Runs writes in one D1 batch: all of them apply, or none do. */
export function runBatch(d: DB, items: BatchItem[]) {
  if (!items.length) return Promise.resolve([]);
  return d.batch(items as [BatchItem, ...BatchItem[]]);
}

/** Approved and pending minutes per person within a date range. */
export async function hourTotals(d: DB, starts: string, ends: string) {
  const rows = await d
    .select({
      personId: schema.hourEntries.personId,
      status: schema.hourEntries.status,
      minutes: sql<number>`sum(${schema.hourEntries.minutes})`,
    })
    .from(schema.hourEntries)
    .where(and(gte(schema.hourEntries.date, starts), lte(schema.hourEntries.date, ends)))
    .groupBy(schema.hourEntries.personId, schema.hourEntries.status)
    .all();
  const totals = new Map<string, { approved: number; pending: number }>();
  for (const r of rows) {
    const t = totals.get(r.personId) ?? { approved: 0, pending: 0 };
    t[r.status] += Number(r.minutes);
    totals.set(r.personId, t);
  }
  return totals;
}

/** Semesters and calendar dates, oldest first. */
export async function loadCalendar(d: DB) {
  const [semesters, events] = await Promise.all([
    d.select().from(schema.semesters).orderBy(asc(schema.semesters.starts)).all(),
    d.select().from(schema.calendarEvents).orderBy(asc(schema.calendarEvents.starts)).all(),
  ]);
  return { semesters, events };
}
