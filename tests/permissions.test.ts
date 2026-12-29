import { describe, expect, it } from "vitest";
import {
  canAppointLead,
  canApproveTicket,
  canAssignTicket,
  canChangeTier,
  canReviseTicket,
  canSeeTicket,
  canSeeUnit,
  canViewReports,
  canWorkTicket,
  roleOf,
} from "../app/lib/permissions";
import { ad, coach, director, jordan, maya, priya, rosa, U, UNITS } from "./fixtures";

describe("roles", () => {
  it("comes from staff role or highest tier in an ordinary unit", () => {
    expect(roleOf(director, UNITS)).toBe("director");
    expect(roleOf(ad, UNITS)).toBe("assistant_director");
    expect(roleOf(maya, UNITS)).toBe("lead");
    expect(roleOf(jordan, UNITS)).toBe("assistant_lead");
    expect(roleOf(priya, UNITS)).toBe("crew");
    expect(roleOf(coach, UNITS)).toBe("coach");
  });

  it("never treats a rank in the Order as leadership", () => {
    expect(roleOf(rosa, UNITS)).toBe("crew");
  });
});

describe("the Order of the Hoot", () => {
  it("is visible to the Director and members only", () => {
    expect(canSeeUnit(director, U.hoot)).toBe(true);
    expect(canSeeUnit(rosa, U.hoot)).toBe(true);
    expect(canSeeUnit(ad, U.hoot)).toBe(false);
    expect(canSeeUnit(maya, U.hoot)).toBe(false);
  });

  it("is hidden from members too while dormant", () => {
    const dormant = { ...U.hoot, active: false };
    expect(canSeeUnit(rosa, dormant)).toBe(false);
    expect(canSeeUnit(director, dormant)).toBe(true);
  });

  it("lets only the Director change ranks", () => {
    expect(canChangeTier(director, U.hoot, 0, 1)).toBe(true);
    expect(canChangeTier(ad, U.hoot, 0, 1)).toBe(false);
    expect(canChangeTier(rosa, U.hoot, 1, 2)).toBe(false);
  });

  it("has no Lead to appoint", () => {
    expect(canAppointLead(director, U.hoot)).toBe(false);
  });
});

describe("tier changes", () => {
  it("lets a Lead move people up to Member in their own unit only", () => {
    expect(canChangeTier(maya, U.stats, 0, 1)).toBe(true);
    expect(canChangeTier(maya, U.stats, 1, 2)).toBe(true);
    expect(canChangeTier(maya, U.stats, 2, 3)).toBe(false);
    expect(canChangeTier(maya, U.design, 1, 2)).toBe(false);
  });

  it("keeps Assistant Lead and Lead changes with staff", () => {
    expect(canChangeTier(ad, U.stats, 2, 3)).toBe(true);
    expect(canChangeTier(jordan, U.bcast, 1, 2)).toBe(false);
    expect(canAppointLead(ad, U.bcast)).toBe(true);
    expect(canAppointLead(maya, U.stats)).toBe(false);
  });

  it("gives coaches nothing", () => {
    expect(canSeeUnit(coach, U.stats)).toBe(false);
    expect(canChangeTier(coach, U.stats, 0, 1)).toBe(false);
  });
});

describe("requests", () => {
  const t = (divisionId: string | null, assigneeId: string | null, requesterId = "coach") => ({
    divisionId,
    assigneeId,
    requesterId,
  });

  it("shows tickets to staff, their division, the assignee and the requester", () => {
    expect(canSeeTicket(ad, t("design", null))).toBe(true);
    expect(canSeeTicket(priya, t("design", null))).toBe(true);
    expect(canSeeTicket(jordan, t("design", null))).toBe(false);
    expect(canSeeTicket(jordan, t("design", "jordan"))).toBe(true);
    expect(canSeeTicket(coach, t("design", null))).toBe(true);
    expect(canSeeTicket(coach, t("design", null, "someone-else"))).toBe(false);
  });

  it("lets Leads and Assistant Leads assign in their own division", () => {
    expect(canAssignTicket(maya, t("stats", null))).toBe(true);
    expect(canAssignTicket(jordan, t("bcast", null))).toBe(true);
    expect(canAssignTicket(jordan, t("stats", null))).toBe(false);
    expect(canAssignTicket(priya, t("design", null))).toBe(false);
  });

  it("lets Leads approve, never their own work", () => {
    expect(canApproveTicket(maya, t("stats", "priya"))).toBe(true);
    expect(canApproveTicket(maya, t("stats", "maya"))).toBe(false);
    expect(canApproveTicket(jordan, t("bcast", "priya"))).toBe(false);
    expect(canApproveTicket(director, t("bcast", "priya"))).toBe(true);
    expect(canApproveTicket(director, t("bcast", "dir"))).toBe(false);
  });

  it("lets Assistant Leads request revisions but not on their own work", () => {
    expect(canReviseTicket(jordan, t("bcast", "priya"))).toBe(true);
    expect(canReviseTicket(jordan, t("bcast", "jordan"))).toBe(false);
  });

  it("lets the assignee move their own work", () => {
    expect(canWorkTicket(priya, t("design", "priya"))).toBe(true);
    expect(canWorkTicket(priya, t("design", "ava"))).toBe(false);
    expect(canWorkTicket(priya, t("design", null))).toBe(false);
  });

  it("limits reports to staff and Leads", () => {
    expect(canViewReports(ad, UNITS)).toBe(true);
    expect(canViewReports(maya, UNITS)).toBe(true);
    expect(canViewReports(jordan, UNITS)).toBe(false);
    expect(canViewReports(coach, UNITS)).toBe(false);
  });
});
