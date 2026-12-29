export type StaffRole = "director" | "assistant_director";

export const TIER = {
  NONE: 0,
  APPRENTICE: 1,
  MEMBER: 2,
  ASSISTANT_LEAD: 3,
  LEAD: 4,
} as const;

export const DEFAULT_TIER_NAMES = [
  "Not in unit",
  "Apprentice",
  "Member",
  "Assistant Lead",
  "Lead",
];

export interface Unit {
  id: string;
  name: string;
  short: string;
  color: string;
  secret: boolean;
  noLeads: boolean;
  tierNames: string[] | null;
  active: boolean;
}

export interface Seat {
  id: string;
  unitId: string;
  name: string;
  sort: number;
}

export interface Membership {
  personId: string;
  unitId: string;
  tier: number;
  seatId: string | null;
}

/** The signed-in person, as the permission rules see them. */
export interface Actor {
  id: string;
  name: string;
  email: string;
  staffRole: StaffRole | null;
  coachTeam: string | null;
  memberships: Membership[];
}

export type Role =
  | "director"
  | "assistant_director"
  | "lead"
  | "assistant_lead"
  | "crew"
  | "coach";

export type Check = { ok: true } | { ok: false; reason: string };
