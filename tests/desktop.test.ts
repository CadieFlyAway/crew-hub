import { describe, expect, it } from "vitest";
import type { DeskItem } from "../app/lib/desk";
import {
  addNotes, bookmark, dayOf, drawTarot, EMPTY, energyOn, fits, later, minutesOf, monthDays, moonPhase, moveMonth,
  notToday, open, putAway, setDone, start, type Task, tidy, undoTo, updateNote, withDefaults,
} from "../desktop/src/state";
import { drawScene } from "../desktop/src/worlds/art";
import { drawCard, GLYPHS, MAJOR } from "../desktop/src/worlds/tarot";
import { ROOMS, WORLD_IDS, WORLDS } from "../desktop/src/worlds/worlds";

const today = "2027-09-15";
const item = (key: string): DeskItem => ({ key, title: key, why: "", link: null, clear: null });
let n = 0;
const desk = addNotes(EMPTY, ["gloves", "keys"], () => `n${++n}`);

describe("The Athenaeum's saved data", () => {
  it("opens a file from My Desk", () => {
    const old = { notes: desk.notes, snoozes: [{ key: "hours", until: "2027-09-20" }], focus: { key: "note:n1", note: "halfway", at: 1 } };
    expect(withDefaults(old)).toEqual({ ...EMPTY, ...old });
    expect(withDefaults(null)).toEqual(EMPTY);
  });
  it("falls back when a saved world is gone, keeping the other settings", () => {
    const d = withDefaults({ look: { ...EMPTY.look, world: "park" as never, sound: true } });
    expect([d.look.world, d.look.sound]).toEqual(["astra", true]);
  });
  it("puts new notes in the inbox", () => expect(desk.notes.map((x) => [x.id, x.status])).toEqual([["n1", "inbox"], ["n2", "inbox"]]));
});

describe("The Athenaeum's tasks", () => {
  it("crosses off a finished note, lets go of it, and clears it the next day", () => {
    const d = putAway(start(desk, "note:n1", 1), item("note:n1"), null, today);
    expect(d.focus).toBeNull();
    expect(open(d).map((x) => x.id)).toEqual(["n2"]);
    expect(tidy(d, today)).toBe(d);
    expect(tidy(d, "2027-09-16").notes.map((x) => x.id)).toEqual(["n2"]);
    expect(open(setDone(d, "n1", null))).toHaveLength(2);
  });
  it("moves a note to tomorrow", () => expect(notToday(desk, item("note:n1"), today).notes[0].remindOn).toBe("2027-09-16"));
  it("moves a later or overdue task one day on", () => {
    const at = (remindOn: string) => later(updateNote(desk, "n1", { remindOn }), { ...desk.notes[0], remindOn } as Task, today).notes[0].remindOn;
    expect([at("2027-09-10"), at(today), at("2027-09-18")]).toEqual(["2027-09-16", "2027-09-16", "2027-09-19"]);
  });
  it("shows overdue tasks today, and someday tasks on no day", () => {
    const t = (c: Partial<Task>) => dayOf({ ...desk.notes[0], status: "todo", ...c }, today);
    expect([t({ remindOn: "2027-09-01" }), t({ remindOn: "2027-09-20" }), t({})]).toEqual([today, "2027-09-20", null]);
  });
  it("sets a Crew Hub item aside, dropping old set-asides", () => {
    const d = { ...desk, snoozes: [{ key: "old", until: today }, { key: "hours", until: "2027-09-20" }] };
    expect(notToday(d, item("hours"), today).snoozes).toEqual([{ key: "hours", until: "2027-09-16" }]);
  });
  it("keeps your place when something else is put away", () => {
    const d = bookmark(start(desk, "hours", 1), "halfway", 2);
    expect(notToday(d, item("note:n1"), today).focus).toEqual({ key: "hours", note: "halfway", at: 2 });
  });
  it("undoes tasks without losing journal pages written since", () => {
    const now = { ...setDone(desk, "n1", today), journal: { [today]: "hi" } };
    const d = undoTo(now, desk);
    expect([open(d).length, d.journal[today]]).toEqual([2, "hi"]);
  });
  it("only keeps an energy level for the day it was picked", () => {
    const d = { ...desk, energy: { level: "low" as const, on: today } };
    expect([energyOn(d, today), energyOn(d, "2027-09-16")]).toEqual(["low", "any"]);
  });
  it("matches tasks to energy", () => {
    const d = updateNote(desk, "n1", { min: 5 });
    expect([minutesOf(d, item("note:n1")), minutesOf(d, item("note:n2")), minutesOf(d, item("lead:x"))]).toEqual([5, 10, 30]);
    expect([fits("five", 10), fits("low", 10), fits("deep", 10), fits("deep", 30), fits("any", 180)]).toEqual([false, true, false, true, true]);
  });
});

describe("The Athenaeum's calendar and cards", () => {
  it("lays out a month", () => {
    const d = monthDays("2027-09"); // September 1, 2027 is a Wednesday.
    expect([d.length, d.indexOf("2027-09-01"), d.at(-1)]).toEqual([33, 3, "2027-09-30"]);
    expect([moveMonth("2027-12", 1), moveMonth("2027-01", -1)]).toEqual(["2028-01", "2026-12"]);
  });
  it("knows the moon", () => {
    // Known full moon: January 3, 2026. Known new moon: January 18, 2026.
    expect(moonPhase("2026-01-03")).toBeCloseTo(0.5, 1);
    const newMoon = moonPhase("2026-01-18");
    expect(Math.min(newMoon, 1 - newMoon)).toBeLessThan(0.05);
  });
  it("draws every card but the one you're holding", () => {
    const seen = new Set(Array.from({ length: 21 }, (_, i) => drawTarot(5, false, () => (i + 0.5) / 21).n));
    expect(seen.size).toBe(21);
    expect(seen.has(5)).toBe(false);
    expect(Math.max(...seen)).toBe(21);
    expect(drawTarot(undefined, false, () => 0)).toEqual({ n: 0, reversed: false });
    expect(drawTarot(undefined, true, () => 0).reversed).toBe(true);
  });
  it("has 22 cards, each with a drawing", () => {
    expect([MAJOR.length, GLYPHS.length]).toEqual([22, 22]);
    MAJOR.forEach((c, i) => expect(drawCard(i)).toContain(c.name));
  });
  it("names every room in every world, and draws it at any hour", () => {
    for (const id of WORLD_IDS) {
      expect(WORLDS[id].rooms).toHaveLength(ROOMS.length);
      for (const hour of [0, 1, 2, 3]) {
        const svg = drawScene(id, { hour, weather: "storm", lights: true, done: 2, left: 3 });
        expect(svg).not.toMatch(/undefined|NaN|<script|<image/);
      }
    }
  });
});
