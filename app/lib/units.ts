/**
 * Unit structure rules: tiers, one Lead per unit, one or two Assistant Lead
 * seats. Pure functions: they check a proposed change against the current
 * state and return what to write, without touching the database.
 */
import {
  DEFAULT_TIER_NAMES,
  TIER,
  type Check,
  type Membership,
  type Seat,
  type Unit,
} from "./types";

export const tierName = (u: Unit, tier: number) =>
  (u.tierNames ?? DEFAULT_TIER_NAMES)[tier] ?? DEFAULT_TIER_NAMES[tier];

export const maxTier = (u: Unit) => (u.noLeads ? TIER.ASSISTANT_LEAD : TIER.LEAD);

export const unitSeats = (seats: Seat[], unitId: string) =>
  seats.filter((s) => s.unitId === unitId).sort((a, b) => a.sort - b.sort);

export const seatHolder = (ms: Membership[], seatId: string) =>
  ms.find((m) => m.seatId === seatId && m.tier === TIER.ASSISTANT_LEAD);

export const leadOf = (ms: Membership[], unitId: string) =>
  ms.find((m) => m.unitId === unitId && m.tier === TIER.LEAD);

export function openSeats(u: Unit, seats: Seat[], ms: Membership[]): Seat[] {
  if (u.noLeads) return [];
  return unitSeats(seats, u.id).filter((s) => !seatHolder(ms, s.id));
}

const fail = (reason: string): Check => ({ ok: false, reason });
const OK: Check = { ok: true };

/**
 * Setting a person's tier directly. Leads are appointed with appointLead,
 * not set here, so a unit never has two.
 */
export function checkTierChange(args: {
  unit: Unit;
  seats: Seat[];
  memberships: Membership[];
  personId: string;
  toTier: number;
  seatId: string | null;
}): Check {
  const { unit, seats, memberships, personId, toTier, seatId } = args;
  if (!Number.isInteger(toTier) || toTier < 0 || toTier > maxTier(unit))
    return fail(`${unit.short} has no tier ${toTier}.`);

  const current = memberships.find(
    (m) => m.personId === personId && m.unitId === unit.id,
  );
  if (current?.tier === TIER.LEAD)
    return fail("Appoint a new Lead first; the current Lead then moves to their seat.");
  if (toTier === TIER.LEAD) return fail("Use Make Lead to appoint a Lead.");

  const needsSeat = toTier === TIER.ASSISTANT_LEAD && !unit.noLeads;
  if (!needsSeat) return seatId ? fail("Only Assistant Leads hold a seat.") : OK;

  if (!seatId) return fail("Choose which Assistant Lead seat.");
  const seat = seats.find((s) => s.id === seatId);
  if (!seat || seat.unitId !== unit.id) return fail("That seat is not in this unit.");
  const holder = seatHolder(memberships, seatId);
  if (holder && holder.personId !== personId)
    return fail("That seat is taken. Move its holder first, or keep this person on deck.");
  return OK;
}

/**
 * Make an Assistant Lead the Lead. The previous Lead, if any, takes over
 * their exact seat. Returns the memberships to write.
 */
export function appointLead(args: {
  unit: Unit;
  memberships: Membership[];
  personId: string;
}): { ok: true; writes: Membership[] } | { ok: false; reason: string } {
  const { unit, memberships, personId } = args;
  if (unit.noLeads) return { ok: false, reason: `${unit.short} has no student Lead.` };
  const m = memberships.find((x) => x.personId === personId && x.unitId === unit.id);
  if (!m || m.tier !== TIER.ASSISTANT_LEAD)
    return { ok: false, reason: "Only an Assistant Lead can be made Lead." };
  const old = leadOf(memberships, unit.id);
  const lead: Membership = { ...m, tier: TIER.LEAD, seatId: null };
  if (!old) return { ok: true, writes: [lead] };
  // Order matters: the database allows one Lead per unit and one person per
  // seat at every step, so free the seat, move the old Lead into it, then
  // promote.
  return {
    ok: true,
    writes: [
      { ...m, seatId: null },
      { ...old, tier: TIER.ASSISTANT_LEAD, seatId: m.seatId },
      lead,
    ],
  };
}

/**
 * Change a unit to one or two Assistant Lead seats.
 * Going to one seat is refused while both are filled; if only the second is
 * filled, its holder moves to the first.
 */
export function planSeatCount(args: {
  unit: Unit;
  seats: Seat[];
  memberships: Membership[];
  count: 1 | 2;
  names: [string, string];
  newSeatId: string;
}):
  | {
      ok: true;
      upsert: Seat[];
      remove: string[];
      moves: Membership[];
    }
  | { ok: false; reason: string } {
  const { unit, seats, memberships, count, names, newSeatId } = args;
  if (unit.noLeads) return { ok: false, reason: `${unit.short} has no Assistant Lead seats.` };
  const cur = unitSeats(seats, unit.id);
  if (!cur.length) return { ok: false, reason: "This unit has no seats to change." };
  const clean = names.map((n) => n.trim().slice(0, 24)) as [string, string];

  if (count === 2) {
    const first = { ...cur[0], name: clean[0] || "Seat 1" };
    const second = cur[1]
      ? { ...cur[1], name: clean[1] || "Seat 2" }
      : { id: newSeatId, unitId: unit.id, name: clean[1] || "Seat 2", sort: first.sort + 1 };
    return { ok: true, upsert: [first, second], remove: [], moves: [] };
  }

  if (cur.length === 1)
    return { ok: true, upsert: [{ ...cur[0], name: "" }], remove: [], moves: [] };
  const [a, b] = cur;
  const ha = seatHolder(memberships, a.id);
  const hb = seatHolder(memberships, b.id);
  if (ha && hb)
    return { ok: false, reason: "Both seats are filled. Move one person before going back to one seat." };
  return {
    ok: true,
    upsert: [{ ...a, name: "" }],
    remove: [b.id],
    moves: hb ? [{ ...hb, seatId: a.id }] : [],
  };
}
