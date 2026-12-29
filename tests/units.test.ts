import { describe, expect, it } from "vitest";
import { appointLead, checkTierChange, openSeats, planSeatCount, tierName } from "../app/lib/units";
import { m, SEATS, U } from "./fixtures";

const ms = [
  m("maya", "stats", 4),
  m("lena", "stats", 2),
  m("sam", "bcast", 4),
  m("jordan", "bcast", 3, "bcast-1"),
  m("marcus", "bcast", 2),
  m("rosa", "hoot", 3),
];

describe("tier names", () => {
  it("uses the Order's own names", () => {
    expect(tierName(U.hoot, 1)).toBe("Fledgling");
    expect(tierName(U.stats, 3)).toBe("Assistant Lead");
  });
});

describe("checkTierChange", () => {
  const base = { seats: SEATS, memberships: ms };

  it("fills an open seat", () => {
    expect(checkTierChange({ ...base, unit: U.stats, personId: "lena", toTier: 3, seatId: "stats-1" }).ok).toBe(true);
    expect(checkTierChange({ ...base, unit: U.bcast, personId: "marcus", toTier: 3, seatId: "bcast-2" }).ok).toBe(true);
  });

  it("refuses a taken seat, a missing seat, or a seat in another unit", () => {
    expect(checkTierChange({ ...base, unit: U.bcast, personId: "marcus", toTier: 3, seatId: "bcast-1" }).ok).toBe(false);
    expect(checkTierChange({ ...base, unit: U.stats, personId: "lena", toTier: 3, seatId: null }).ok).toBe(false);
    expect(checkTierChange({ ...base, unit: U.stats, personId: "lena", toTier: 3, seatId: "bcast-2" }).ok).toBe(false);
  });

  it("never sets Lead directly, and never moves the Lead down directly", () => {
    expect(checkTierChange({ ...base, unit: U.stats, personId: "lena", toTier: 4, seatId: null }).ok).toBe(false);
    expect(checkTierChange({ ...base, unit: U.stats, personId: "maya", toTier: 2, seatId: null }).ok).toBe(false);
  });

  it("caps the Order at Wing with no seats", () => {
    expect(checkTierChange({ ...base, unit: U.hoot, personId: "theo", toTier: 3, seatId: null }).ok).toBe(true);
    expect(checkTierChange({ ...base, unit: U.hoot, personId: "theo", toTier: 4, seatId: null }).ok).toBe(false);
  });

  it("refuses a seat below Assistant Lead", () => {
    expect(checkTierChange({ ...base, unit: U.stats, personId: "lena", toTier: 2, seatId: "stats-1" }).ok).toBe(false);
  });
});

describe("appointLead", () => {
  it("swaps the old Lead into the new Lead's exact seat, in a safe order", () => {
    const r = appointLead({ unit: U.bcast, memberships: ms, personId: "jordan" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.writes).toEqual([
      m("jordan", "bcast", 3, null),
      m("sam", "bcast", 3, "bcast-1"),
      m("jordan", "bcast", 4, null),
    ]);
    // Replaying the writes never breaks one-Lead or one-person-per-seat.
    let state = [...ms];
    for (const w of r.writes) {
      state = state.map((x) => (x.personId === w.personId && x.unitId === w.unitId ? w : x));
      expect(state.filter((x) => x.unitId === "bcast" && x.tier === 4).length).toBeLessThanOrEqual(1);
      expect(state.filter((x) => x.seatId === "bcast-1").length).toBeLessThanOrEqual(1);
    }
  });

  it("only promotes an Assistant Lead, and never in the Order", () => {
    expect(appointLead({ unit: U.bcast, memberships: ms, personId: "marcus" }).ok).toBe(false);
    expect(appointLead({ unit: U.hoot, memberships: ms, personId: "rosa" }).ok).toBe(false);
  });
});

describe("seat count", () => {
  const plan = (unitId: string, count: 1 | 2, memberships = ms) =>
    planSeatCount({ unit: U[unitId], seats: SEATS, memberships, count, names: ["Photo", "Design"], newSeatId: "new" });

  it("adds a named second seat", () => {
    const r = plan("design", 2);
    expect(r.ok && r.upsert.map((s) => s.name)).toEqual(["Photo", "Design"]);
  });

  it("refuses one seat while both are filled", () => {
    const full = [...ms, m("marcus", "bcast", 3, "bcast-2")];
    expect(plan("bcast", 1, full).ok).toBe(false);
  });

  it("moves a lone second-seat holder into the first seat", () => {
    const onlySecond = [m("sam", "bcast", 4), m("marcus", "bcast", 3, "bcast-2")];
    const r = plan("bcast", 1, onlySecond);
    expect(r.ok && r.remove).toEqual(["bcast-2"]);
    expect(r.ok && r.moves).toEqual([m("marcus", "bcast", 3, "bcast-1")]);
  });

  it("reports open seats", () => {
    expect(openSeats(U.bcast, SEATS, ms).map((s) => s.id)).toEqual(["bcast-2"]);
    expect(openSeats(U.hoot, SEATS, ms)).toEqual([]);
  });
});
