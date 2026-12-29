import { describe, expect, it } from "vitest";
import { agoText, type CrewSnapshot, type DeskNote, guessPerson, nextUp, remindDate, splitDump } from "../app/lib/desk";
import { canUseDesk } from "../app/lib/permissions";
import { ad, coach, director, jordan, maya } from "./fixtures";

const today = "2027-09-15";
const note = (id: string, extra: Partial<DeskNote> = {}): DeskNote =>
  ({ id, text: id, personId: null, unitId: null, status: "todo", remindOn: today, ...extra });
const crew: CrewSnapshot = { name: "Dir", people: [], units: [], toApprove: 0, behind: [], noLead: [], events: [] };
type Extra = Partial<CrewSnapshot> & { notes?: DeskNote[]; snoozes?: { key: string; until: string }[] };
const run = ({ notes = [], snoozes = [], ...c }: Extra) => nextUp({ today, notes, snoozes, crew: { ...crew, ...c } });
const keys = (extra: Extra) => run(extra).map((i) => i.key);

describe("nextUp", () => {
  it("is empty when nothing needs attention", () => expect(keys({})).toEqual([]));
  it("puts your notes first, then hours, dates, people and units", () =>
    expect(keys({
      notes: [note("a")],
      toApprove: 2,
      behind: [{ id: "nia", name: "Nia", short: "12" }],
      noLead: [{ id: "stats", name: "Stats" }],
      events: [{ id: "show", name: "Showcase", starts: "2027-09-20", ends: "2027-09-20", kind: "required" }],
    })).toEqual(["note:a", "hours", "date:show", "behind:nia", "lead:stats"]));
  it("holds back unsorted, someday and future notes, and keeps past ones", () =>
    expect(keys({ notes: [
      note("inbox", { status: "inbox", remindOn: null }), note("someday", { remindOn: null }),
      note("future", { remindOn: "2027-09-16" }), note("past", { remindOn: "2027-09-01" }),
    ] })).toEqual(["note:past"]));
  it("brings a set-aside item back on its date", () => {
    expect(keys({ toApprove: 1, snoozes: [{ key: "hours", until: "2027-09-16" }] })).toEqual([]);
    expect(keys({ toApprove: 1, snoozes: [{ key: "hours", until: today }] })).toEqual(["hours"]);
  });
  it("shows required dates two weeks out, others one week, and none once past", () => {
    const e = (id: string, day: string, kind: "event" | "required") => ({ id, name: id, starts: day, ends: day, kind });
    expect(keys({ events: [
      e("req14", "2027-09-29", "required"), e("req15", "2027-09-30", "required"),
      e("ev7", "2027-09-22", "event"), e("ev8", "2027-09-23", "event"), e("gone", "2027-09-14", "event"),
    ] })).toEqual(["date:ev7", "date:req14"]);
  });
  it("still works before Crew Hub is connected", () =>
    expect(nextUp({ today, notes: [note("a")], snoozes: [], crew: null }).map((i) => i.key)).toEqual(["note:a"]));
  it("lets hours clear only by approving them", () => expect(run({ toApprove: 1 })[0].clear).toBeNull());
});

describe("brain dump", () => {
  it("makes a note per line, dropping blanks and bullets", () =>
    expect(splitDump("- gloves\n\n  budget email \r\n* keys")).toEqual({ ok: true, lines: ["gloves", "budget email", "keys"] }));
  it("refuses instead of cutting anything off", () => {
    expect(splitDump("  \n").ok).toBe(false);
    expect(splitDump("x".repeat(501)).ok).toBe(false);
    expect(splitDump(Array(31).fill("x").join("\n")).ok).toBe(false);
  });
  it("guesses a person only when it's clear", () => {
    const people = [{ id: "1", name: "Kai Nakamura" }, { id: "2", name: "Sam Okafor" }, { id: "3", name: "Sam Reed" }, { id: "4", name: "Lucía Ortiz" }];
    expect(guessPerson("Kai needs a key", people)).toBe("1");
    expect(guessPerson("ask Sam", people)).toBeNull();
    expect(guessPerson("ask Sam Reed", people)).toBe("3");
    expect(guessPerson("Lucía’s shift", people)).toBe("4");
    expect(guessPerson("Kaiser roll", people)).toBeNull();
  });
});

describe("reminders", () => {
  it.each([
    ["today", "", today], ["tomorrow", "", "2027-09-16"], ["week", "", "2027-09-22"], ["someday", "", null],
    ["date", "2027-10-01", "2027-10-01"], ["date", "2027-09-01", undefined], ["date", "", undefined], ["", "", undefined],
  ])("%s %s → %s", (when, date, out) => expect(remindDate(when, date, today)).toBe(out));
  it("says how long ago", () => {
    const min = 60_000;
    expect(agoText(0, min)).toBe("just now");
    expect(agoText(0, 20 * min)).toBe("20 minutes ago");
    expect(agoText(0, 60 * min)).toBe("1 hour ago");
    expect(agoText(0, 72 * 60 * min)).toBe("3 days ago");
  });
});

it("is for staff only", () => {
  expect([director, ad].every(canUseDesk)).toBe(true);
  expect([maya, jordan, coach].some(canUseDesk)).toBe(false);
});
