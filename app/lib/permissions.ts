/**
 * Who can do what. Every server action checks these before touching data.
 * This file is the single source of truth for the permission table in the
 * README; change both together, and keep tests/permissions.test.ts passing.
 */
import { TIER, type Actor, type Role, type Unit } from "./types";

export const isDirector = (a: Actor) => a.staffRole === "director";
export const isStaff = (a: Actor) => a.staffRole !== null;

export function tierIn(a: Actor, unitId: string): number {
  return a.memberships.find((m) => m.unitId === unitId)?.tier ?? TIER.NONE;
}

/** Highest role across ordinary units. Secret units never raise a role. */
export function roleOf(a: Actor, units: Unit[]): Role {
  if (a.staffRole) return a.staffRole;
  const open = new Set(units.filter((u) => !u.secret).map((u) => u.id));
  const top = Math.max(
    0,
    ...a.memberships.filter((m) => open.has(m.unitId)).map((m) => m.tier),
  );
  if (top === TIER.LEAD) return "lead";
  if (top === TIER.ASSISTANT_LEAD) return "assistant_lead";
  if (top > 0) return "crew";
  return a.coachTeam ? "coach" : "crew";
}

export const ROLE_LABEL: Record<Role, string> = {
  director: "Director",
  assistant_director: "Assistant Director",
  lead: "Lead",
  assistant_lead: "Assistant Lead",
  crew: "Crew Member",
  coach: "Coach",
};

/**
 * Secret units (the Order) are visible only to the Director and members,
 * and dormant units only to the Director.
 */
export function canSeeUnit(a: Actor, u: Unit): boolean {
  if (isDirector(a)) return true;
  if (!u.active) return false;
  if (u.secret) return tierIn(a, u.id) > 0;
  return isStaff(a) || a.memberships.length > 0;
}

export const canManagePeople = isStaff;
export const canConfigureUnits = isStaff;
/** My Desk is for staff. Each person's desk is theirs alone, even from the Director. */
export const canUseDesk = isStaff;

/**
 * Moving someone between tiers in a unit.
 * - Secret units: Director only.
 * - Anything touching Assistant Lead or Lead: Director or Assistant Director.
 * - Joining, Apprentice and Member moves: staff, or that unit's Lead.
 */
export function canChangeTier(
  a: Actor,
  u: Unit,
  fromTier: number,
  toTier: number,
): boolean {
  if (u.secret) return isDirector(a);
  if (!canSeeUnit(a, u)) return false;
  if (isStaff(a)) return true;
  const leadership = Math.max(fromTier, toTier) >= TIER.ASSISTANT_LEAD;
  return !leadership && tierIn(a, u.id) === TIER.LEAD;
}

export function canAppointLead(a: Actor, u: Unit): boolean {
  if (u.noLeads) return false;
  return u.secret ? isDirector(a) : isStaff(a);
}

/* ---------- Requests (used from step 2) ---------- */

export interface TicketRef {
  divisionId: string | null;
  assigneeId: string | null;
  requesterId: string;
}

function power(a: Actor, divisionId: string | null): "staff" | "lead" | "al" | null {
  if (isStaff(a)) return "staff";
  if (!divisionId) return null;
  const t = tierIn(a, divisionId);
  return t === TIER.LEAD ? "lead" : t === TIER.ASSISTANT_LEAD ? "al" : null;
}

export function canSeeTicket(a: Actor, t: TicketRef): boolean {
  if (isStaff(a)) return true;
  if (t.requesterId === a.id) return true;
  if (t.assigneeId === a.id) return true;
  return !!t.divisionId && tierIn(a, t.divisionId) > 0;
}

export const canAssignTicket = (a: Actor, t: TicketRef) => power(a, t.divisionId) !== null;

export const canReviseTicket = (a: Actor, t: TicketRef) =>
  canAssignTicket(a, t) && t.assigneeId !== a.id;

/** Leads approve in their division, never their own work. */
export function canApproveTicket(a: Actor, t: TicketRef): boolean {
  if (t.assigneeId === a.id) return false;
  const p = power(a, t.divisionId);
  return p === "staff" || p === "lead";
}

export const canWorkTicket = (a: Actor, t: TicketRef) =>
  !!t.assigneeId && (t.assigneeId === a.id || canAssignTicket(a, t));

export const canEditTicketMeta = isStaff;

export const canViewReports = (a: Actor, units: Unit[]) =>
  isStaff(a) || roleOf(a, units) === "lead";
