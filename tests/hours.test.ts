import { describe, expect, it } from "vitest";
import {
  canApproveHours,
  canEditOutcomes,
  canSeeHoursOf,
  checkHourEntry,
  checkSemester,
  collegeToday,
  pace,
  parseHours,
  semesterOn,
  targetsFor,
  upcoming,
} from "../app/lib/hours";
import { ad, coach, director, jordan, m, maya, priya, rosa, U, UNITS } from "./fixtures";

const fall = { id: "f", name: "Fall", starts: "2027-08-23", ends: "2027-12-12" };
const ALL = [maya, jordan, priya, rosa].flatMap((p) => p.memberships);

describe("targets and dates", () => {
  it("years 1–2 owe 150; years 3–4 may take 180 or 240", () => {
    expect(targetsFor(1)).toEqual([150]);
    expect(targetsFor(2)).toEqual([150]);
    expect(targetsFor(3)).toEqual([150, 180, 240]);
    expect(targetsFor(null)).toEqual([150]);
  });
  it("uses the college's time zone", () => {
    // 02:00 UTC on Dec 17 is still Dec 16 in Asheville.
    expect(collegeToday(new Date("2026-12-17T02:00:00Z"))).toBe("2026-12-16");
  });
  it("finds the semester for a date", () => {
    expect(semesterOn([fall], "2027-09-01")?.id).toBe("f");
    expect(semesterOn([fall], "2027-12-13")).toBeNull();
  });
  it("refuses overlapping or backwards semesters", () => {
    expect(checkSemester({ name: "Spring", starts: "2027-12-01", ends: "2028-05-01" }, [fall]).ok).toBe(false);
    expect(checkSemester({ name: "Spring", starts: "2028-05-01", ends: "2028-01-10" }, []).ok).toBe(false);
    expect(checkSemester({ name: "Spring", starts: "2028-01-10", ends: "2028-05-01" }, [fall]).ok).toBe(true);
  });
});

describe("parseHours", () => {
  it.each([
    ["2", 120],
    ["1.5", 90],
    ["1:45", 105],
    [".25", 15],
    ["0", null],
    ["1.1", null],
    ["abc", null],
    ["", null],
  ])("%s → %s", (input, out) => expect(parseHours(input)).toBe(out));
});

describe("logging hours", () => {
  const base = { date: "2027-09-01", minutes: 120, semester: fall, today: "2027-09-02", dayTotal: 0 };
  it("lets crew log hours for their own unit", () =>
    expect(checkHourEntry({ ...base, actor: priya, unit: U.design }).ok).toBe(true));
  it("refuses staff and coaches", () => {
    expect(checkHourEntry({ ...base, actor: ad, unit: U.design }).ok).toBe(false);
    expect(checkHourEntry({ ...base, actor: coach, unit: U.design }).ok).toBe(false);
  });
  it("refuses a unit they aren't in", () =>
    expect(checkHourEntry({ ...base, actor: priya, unit: U.bcast }).ok).toBe(false));
  it("refuses future dates and dates outside the semester", () => {
    expect(checkHourEntry({ ...base, actor: priya, unit: U.design, date: "2027-09-03" }).ok).toBe(false);
    expect(checkHourEntry({ ...base, actor: priya, unit: U.design, date: "2027-08-01" }).ok).toBe(false);
  });
  it("refuses more than 12 hours in a day", () =>
    expect(checkHourEntry({ ...base, actor: priya, unit: U.design, dayTotal: 660 }).ok).toBe(false));
});

describe("approving hours", () => {
  it("never your own", () => {
    expect(canApproveHours(director, { personId: "dir", unitId: "stats" }, U.stats)).toBe(false);
    expect(canApproveHours(maya, { personId: "maya", unitId: "stats" }, U.stats)).toBe(false);
  });
  it("staff, or the unit's Lead", () => {
    expect(canApproveHours(ad, { personId: "priya", unitId: "design" }, U.design)).toBe(true);
    expect(canApproveHours(maya, { personId: "priya", unitId: "stats" }, U.stats)).toBe(true);
    expect(canApproveHours(maya, { personId: "priya", unitId: "design" }, U.design)).toBe(false);
    expect(canApproveHours(jordan, { personId: "priya", unitId: "stats" }, U.stats)).toBe(false);
  });
  it("Order hours: Director only", () => {
    expect(canApproveHours(director, { personId: "rosa", unitId: "hoot" }, U.hoot)).toBe(true);
    expect(canApproveHours(ad, { personId: "rosa", unitId: "hoot" }, U.hoot)).toBe(false);
  });
});

describe("seeing hours", () => {
  it("self, staff, and Leads of the person's unit", () => {
    expect(canSeeHoursOf(priya, "priya", ALL, UNITS)).toBe(true);
    expect(canSeeHoursOf(ad, "priya", ALL, UNITS)).toBe(true);
    expect(canSeeHoursOf(maya, "priya", ALL, UNITS)).toBe(true);
    expect(canSeeHoursOf(priya, "jordan", ALL, UNITS)).toBe(false);
  });
  it("Order membership grants nothing", () => {
    const owl = { ...priya, memberships: [m("priya", "hoot", 3)] };
    expect(canSeeHoursOf(owl, "rosa", ALL, UNITS)).toBe(false);
  });
});

describe("pace", () => {
  const p = (today: string, approved: number, pending = 0) =>
    pace({ semester: fall, today, targetMinutes: 150 * 60, approved, pending });
  it("is on pace when logged hours keep up", () => expect(p("2027-10-17", 75 * 60).status).toBe("on_pace"));
  it("counts pending hours toward pace", () => expect(p("2027-10-17", 40 * 60, 35 * 60).status).toBe("on_pace"));
  it("is behind when more than a week short", () => expect(p("2027-10-17", 50 * 60).status).toBe("behind"));
  it("is done only on approved hours", () => {
    expect(p("2027-12-01", 150 * 60).status).toBe("done");
    expect(p("2027-12-01", 100 * 60, 50 * 60).status).not.toBe("done");
  });
  it("expects the full target by the last day", () => expect(p("2027-12-12", 0).expected).toBe(150 * 60));
  it("expects nothing before the start", () => expect(p("2027-08-01", 0).status).toBe("not_started"));
});

describe("editing outcomes", () => {
  it("common outcomes: Director only", () => {
    expect(canEditOutcomes(director, null)).toBe(true);
    expect(canEditOutcomes(ad, null)).toBe(false);
  });
  it("unit goals: staff or that unit's Lead", () => {
    expect(canEditOutcomes(ad, U.stats)).toBe(true);
    expect(canEditOutcomes(maya, U.stats)).toBe(true);
    expect(canEditOutcomes(maya, U.design)).toBe(false);
    expect(canEditOutcomes(ad, U.hoot)).toBe(false);
  });
});

describe("pace with breaks", () => {
  const ev = (starts: string, ends: string, kind: "break" | "closed" | "event" | "required") =>
    ({ id: starts, name: kind, starts, ends, kind });
  // Fall 2027 from the college calendar.
  const events = [
    ev("2027-09-06", "2027-09-06", "closed"),
    ev("2027-10-01", "2027-10-03", "event"),
    ev("2027-10-09", "2027-10-17", "break"),
    ev("2027-11-11", "2027-11-11", "closed"),
    ev("2027-11-24", "2027-11-26", "closed"),
  ];
  const sem = { id: "f27", name: "Fall 2027", starts: "2027-08-25", ends: "2027-12-14" };
  const p = (today: string, approved = 0) =>
    pace({ semester: sem, today, targetMinutes: 150 * 60, approved, pending: 0, events });
  it("expected hours stand still over Fall Break", () =>
    expect(p("2027-10-17").expected).toBe(p("2027-10-08").expected));
  it("events don't pause pace", () => expect(p("2027-10-03").expected).toBeGreaterThan(p("2027-09-30").expected));
  it("reaches the full target on the last day of work", () => expect(p("2027-12-14").expected).toBe(150 * 60));
  it("someone on pace before break is still on pace after it", () => {
    const before = p("2027-10-08").expected;
    expect(p("2027-10-17", before).status).toBe("on_pace");
  });
  it("overlapping breaks aren't counted twice", () => {
    const doubled = pace({ semester: sem, today: "2027-10-20", targetMinutes: 9000, approved: 0, pending: 0, events: [...events, ev("2027-10-10", "2027-10-12", "closed")] });
    expect(doubled.expected).toBe(p("2027-10-20").expected);
  });
});

describe("coming up", () => {
  const sems = [
    { id: "s27", name: "Spring 2027", starts: "2027-01-19", ends: "2027-05-05" },
    { id: "f27", name: "Fall 2027", starts: "2027-08-25", ends: "2027-12-14" },
  ];
  const events = [{ id: "sb", name: "Spring Break", starts: "2027-03-06", ends: "2027-03-14", kind: "break" as const }];
  it("between semesters, shows when work starts even if weeks away", () => {
    const u = upcoming({ semesters: sems, events, today: "2026-12-17", days: 28 });
    expect(u.map((i) => i.name)).toEqual(["Spring 2027: first day of work"]);
  });
  it("during a semester, shows only the next few weeks, including a break under way", () => {
    const u = upcoming({ semesters: sems, events, today: "2027-03-10", days: 28 });
    expect(u.map((i) => i.name)).toEqual(["Spring Break"]);
  });
});
