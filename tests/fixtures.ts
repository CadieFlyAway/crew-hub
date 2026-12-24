import type { Actor, Membership, Seat, Unit } from "../app/lib/types";

const unit = (id: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: id,
  short: id,
  color: "#000",
  secret: false,
  noLeads: false,
  tierNames: null,
  active: true,
  ...extra,
});

export const UNITS: Unit[] = [
  unit("stats"),
  unit("design"),
  unit("bcast"),
  unit("hoot", {
    secret: true,
    noLeads: true,
    tierNames: ["Not in the Order", "Fledgling", "Talon", "Wing", "Grand Owl"],
  }),
];
export const U = Object.fromEntries(UNITS.map((u) => [u.id, u])) as Record<string, Unit>;

export const SEATS: Seat[] = [
  { id: "stats-1", unitId: "stats", name: "", sort: 1 },
  { id: "design-1", unitId: "design", name: "", sort: 1 },
  { id: "bcast-1", unitId: "bcast", name: "Production", sort: 1 },
  { id: "bcast-2", unitId: "bcast", name: "On-air", sort: 2 },
];

export const m = (personId: string, unitId: string, tier: number, seatId: string | null = null): Membership => ({
  personId,
  unitId,
  tier,
  seatId,
});

export const actor = (id: string, extra: Partial<Actor> = {}): Actor => ({
  id,
  name: id,
  email: `${id}@example.edu`,
  staffRole: null,
  coachTeam: null,
  memberships: [],
  ...extra,
});

export const director = actor("dir", { staffRole: "director" });
export const ad = actor("ad", { staffRole: "assistant_director" });
export const coach = actor("coach", { coachTeam: "Softball" });
export const maya = actor("maya", { memberships: [m("maya", "stats", 4), m("maya", "bcast", 2)] });
export const jordan = actor("jordan", { memberships: [m("jordan", "bcast", 3, "bcast-1"), m("jordan", "stats", 2)] });
export const priya = actor("priya", { memberships: [m("priya", "stats", 1), m("priya", "design", 2)] });
export const rosa = actor("rosa", { memberships: [m("rosa", "stats", 1), m("rosa", "hoot", 3)] });
