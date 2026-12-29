import { describe, expect, it } from "vitest";
import type { DeskItem } from "../app/lib/desk";
import { addNotes, bookmark, EMPTY, notToday, putAway, start } from "../desktop/src/state";

const today = "2027-09-15";
const item = (key: string): DeskItem => ({ key, title: key, why: "", link: null, clear: null });

describe("My Desk app", () => {
  let n = 0;
  const desk = addNotes(EMPTY, ["gloves", "keys"], () => `n${++n}`);
  it("puts new notes in the inbox", () => expect(desk.notes.map((x) => [x.id, x.status])).toEqual([["n1", "inbox"], ["n2", "inbox"]]));
  it("erases a finished note and lets go of it", () => {
    const d = putAway(start(desk, "note:n1", 1), item("note:n1"), null, today);
    expect(d.notes.map((x) => x.id)).toEqual(["n2"]);
    expect(d.focus).toBeNull();
  });
  it("moves a note to tomorrow", () => expect(notToday(desk, item("note:n1"), today).notes[0].remindOn).toBe("2027-09-16"));
  it("sets a Crew Hub item aside, dropping old set-asides", () => {
    const d = { ...desk, snoozes: [{ key: "old", until: today }, { key: "hours", until: "2027-09-20" }] };
    expect(notToday(d, item("hours"), today).snoozes).toEqual([{ key: "hours", until: "2027-09-16" }]);
  });
  it("keeps your place when something else is put away", () => {
    const d = bookmark(start(desk, "hours", 1), "halfway", 2);
    expect(notToday(d, item("note:n1"), today).focus).toEqual({ key: "hours", note: "halfway", at: 2 });
  });
});
