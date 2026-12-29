/**
 * The public demo's made-up data, and the reset that restores it. Only
 * ever runs when DEMO_MODE is "1", which only the demo build sets, against
 * the demo's own database.
 */
import { sql } from "drizzle-orm";
import * as schema from "../db/schema";
import { runBatch, type DB } from "./data.server";
import { addDays, collegeToday } from "./hours";

export const isDemo = (env: Env) => env.DEMO_MODE === "1";

/** The roles offered on the demo's sign-in page. */
export const PERSONAS = [
  { id: "p-dir", role: "Director", blurb: "Everything, including the Order of the Hoot." },
  { id: "p-ad", role: "Assistant Director", blurb: "Runs the crew with you. Can’t see the Order." },
  { id: "p-maya", role: "Lead", blurb: "Broadcast Lead. Approves her unit’s hours." },
  { id: "p-priya", role: "Assistant Lead", blurb: "Design seat holder, and quietly in the Order." },
  { id: "p-nia", role: "Crew member", blurb: "A first-year Apprentice who is behind on hours." },
  { id: "p-coach", role: "Coach", blurb: "What a coach sees today." },
] as const;

const UNITS = [
  { id: "stats", name: "Statistics & Information", short: "Stats & Info", color: "#1d3a8a", sort: 1 },
  { id: "mgx", name: "Marketing & Gameday Experience", short: "Marketing & Gameday", color: "#e8461f", sort: 2 },
  { id: "design", name: "Design & Still Creatives", short: "Design & Stills", color: "#be185d", sort: 3 },
  { id: "video", name: "Video & Motion Creatives", short: "Video & Motion", color: "#6d28d9", sort: 4 },
  { id: "bcast", name: "Broadcast", short: "Broadcast", color: "#0f7c86", sort: 5 },
];
const ORDER = {
  id: "hoot", name: "The Order of the Hoot", short: "Order of the Hoot", color: "#6b3fa0", sort: 6,
  secret: true, noLeads: true, tierNames: ["Not in the Order", "Fledgling", "Talon", "Wing", "Grand Owl"],
};
const SEATS = [
  { id: "stats-1", unitId: "stats", name: "", sort: 1 },
  { id: "mgx-1", unitId: "mgx", name: "", sort: 1 },
  { id: "design-1", unitId: "design", name: "", sort: 1 },
  { id: "video-1", unitId: "video", name: "", sort: 1 },
  { id: "bcast-1", unitId: "bcast", name: "Production", sort: 1 },
  { id: "bcast-2", unitId: "bcast", name: "On-air", sort: 2 },
];

/** Same wording as migration 0003, the college's Common Learning Outcomes. */
const COMMON_OUTCOMES = [
  ["clo-professionalism", "Professionalism & Work Ethic", "Accountability, effective work habits, punctuality, dependability, time management, integrity, and commitment to the well-being of the community."],
  ["clo-critical-thinking", "Critical Thinking & Problem Solving", "Working with available resources to creatively address issues and solve problems, and gaining confidence to make decisions."],
  ["clo-communication", "Communication", "The ability to convey and receive information effectively with intentionality, honesty, and confidence in both speech and writing."],
  ["clo-collaboration", "Collaboration & Teamwork", "Actively collaborate with peers to achieve common goals, distribute labor fairly, and hold each other accountable as committed members of a group."],
  ["clo-civic-identity", "Civic Identity", "Understanding your active influence within the community and how your decisions directly impact the work around you."],
] as const;

const UNIT_GOALS: [string, string, string][] = [
  ["stats", "Accurate live stats", "Keep a clean, verified book for any sport we cover."],
  ["stats", "Game notes on deadline", "Postgame notes and records out within an hour of the final."],
  ["mgx", "Run a promotion", "Plan and staff a gameday promotion from pitch to recap."],
  ["mgx", "Social voice", "Write posts that sound like the Owls and follow the style guide."],
  ["design", "Gameday graphics", "Starting lineups, finals and milestones, ready before first pitch."],
  ["design", "Print to spec", "Posters and programs that print right the first time."],
  ["video", "Highlight package", "Cut a 60-second highlight from a full game’s footage."],
  ["video", "Motion basics", "Animate a score bug or lower third from a template."],
  ["bcast", "Run a camera position", "Frame, follow and cut-ready shots for a full game."],
  ["bcast", "On-air delivery", "Call a game clearly, with prep notes and correct pronunciations."],
];

type Crew = { id: string; name: string; year: number; target: number; pace: number; units: [string, number, string?][] };

/** Made-up crew. One Lead per unit; one person per seat; pace 1 is exactly on pace. */
const CREW: Crew[] = [
  { id: "p-maya", name: "Maya Torres", year: 4, target: 180, pace: 1.1, units: [["bcast", 4], ["video", 2]] },
  { id: "p-jordan", name: "Jordan Lee", year: 3, target: 150, pace: 1.05, units: [["stats", 4], ["bcast", 3, "bcast-1"]] },
  { id: "p-marcus", name: "Marcus Bell", year: 4, target: 180, pace: 0.95, units: [["mgx", 4], ["design", 2]] },
  { id: "p-rowan", name: "Rowan Fisher", year: 3, target: 150, pace: 1.0, units: [["design", 4], ["hoot", 3]] },
  { id: "p-hana", name: "Hana Kim", year: 3, target: 180, pace: 1.15, units: [["video", 4], ["hoot", 2]] },
  { id: "p-eli", name: "Eli Brooks", year: 3, target: 240, pace: 1.0, units: [["bcast", 3, "bcast-2"], ["video", 2]] },
  { id: "p-priya", name: "Priya Shah", year: 2, target: 150, pace: 1.0, units: [["design", 3, "design-1"], ["bcast", 2], ["hoot", 1]] },
  { id: "p-lucia", name: "Lucía Ortiz", year: 2, target: 150, pace: 0.9, units: [["stats", 3, "stats-1"], ["mgx", 2]] },
  { id: "p-devon", name: "Devon Price", year: 2, target: 150, pace: 1.0, units: [["mgx", 3, "mgx-1"], ["stats", 2]] },
  { id: "p-kai", name: "Kai Nakamura", year: 2, target: 150, pace: 0.85, units: [["video", 3, "video-1"], ["bcast", 1]] },
  { id: "p-theo", name: "Theo Walsh", year: 1, target: 150, pace: 0.8, units: [["stats", 1], ["mgx", 1]] },
  { id: "p-ama", name: "Ama Mensah", year: 1, target: 150, pace: 0.95, units: [["video", 1], ["design", 1]] },
  { id: "p-nia", name: "Nia Grant", year: 1, target: 150, pace: 0.55, units: [["bcast", 1], ["design", 1]] },
];

const NOTES: Record<string, string[]> = {
  stats: ["Volleyball stats vs. Brevard", "Soccer book and box score", "Basketball scrimmage stats", "Record book updates"],
  mgx: ["Gameday promo setup", "Halftime contest", "Social posts for the week", "Student section giveaway"],
  design: ["Lineup graphics", "Senior night posters", "Final score graphics", "Program layout"],
  video: ["Soccer highlights", "Hype video edits", "Interview cut-downs", "Score bug animation"],
  bcast: ["Soccer stream, camera 2", "Volleyball stream, graphics", "Stream setup and teardown", "Play-by-play prep"],
  hoot: ["Appearance at the home opener", "Suit care", "Kids’ day visit"],
};

/** A small, repeatable random sequence, so every reset looks the same. */
function seeded(n: number) {
  let s = n;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

/** Wipes the demo database and loads the made-up data, dated around today. */
export async function resetDemo(d: DB, now = new Date()) {
  const today = collegeToday(now);
  const starts = addDays(today, -48);
  const ends = addDays(today, 56);
  const brk = { starts: addDays(today, -25), ends: addDays(today, -21) };
  const inBreak = (day: string) => day >= brk.starts && day <= brk.ends;

  const hours: (typeof schema.hourEntries.$inferInsert)[] = [];
  CREW.forEach((c, i) => {
    const rand = seeded(i + 7);
    const units = c.units.filter(([u]) => u !== "hoot" || c.id === "p-hana");
    // Work days so far: roughly every other day, skipping the break.
    const days: string[] = [];
    for (let day = addDays(starts, Math.floor(rand() * 2)); day < today; day = addDays(day, 2 + Math.floor(rand() * 2))) {
      if (!inBreak(day)) days.push(day);
    }
    // Hours due by today: 43 of the semester's 99 working days have passed.
    const goal = ((c.target * 60 * 43) / 99) * c.pace;
    const each = goal / Math.max(1, days.length);
    let logged = 0;
    days.forEach((day, n) => {
      const left = goal - logged;
      if (left < 30) return;
      const minutes = Math.max(30, Math.min(Math.round((each * (0.7 + rand() * 0.6)) / 15) * 15, Math.round(left / 15) * 15));
      const [unitId] = units[Math.floor(rand() * units.length)];
      const notes = NOTES[unitId];
      const pending = day >= addDays(today, -2);
      hours.push({
        id: `h-${c.id}-${n}`, personId: c.id, unitId, date: day, minutes,
        note: notes[Math.floor(rand() * notes.length)],
        status: pending ? "pending" : "approved",
        approvedBy: pending ? null : "p-dir",
      });
      logged += minutes;
    });
  });

  const people = [
    { id: "p-dir", email: "director@example.edu", name: "Demo Director", staffRole: "director" as const },
    { id: "p-ad", email: "ad@example.edu", name: "Sam Okafor", staffRole: "assistant_director" as const },
    { id: "p-coach", email: "whitfield@example.edu", name: "Coach Whitfield", coachTeam: "Women’s Soccer" },
    { id: "p-coach2", email: "ramirez@example.edu", name: "Coach Ramirez", coachTeam: "Men’s Basketball" },
    ...CREW.map((c) => ({
      id: c.id, email: `${c.id.slice(2)}@example.edu`, name: c.name, classYear: c.year, hoursTarget: c.target,
    })),
  ];

  await runBatch(d, [
    // The audit log can't be deleted from normally; the demo lifts that
    // guard for the reset and puts it straight back, in one transaction.
    d.run(sql`DROP TRIGGER IF EXISTS audit_log_no_delete`),
    d.delete(schema.auditLog),
    d.run(sql`CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END`),
    d.delete(schema.sessions),
    d.delete(schema.hourEntries),
    d.delete(schema.deskNotes),
    d.delete(schema.deskSnoozes),
    d.delete(schema.deskFocus),
    d.delete(schema.memberships),
    d.delete(schema.outcomes),
    d.delete(schema.seats),
    d.delete(schema.calendarEvents),
    d.delete(schema.semesters),
    d.delete(schema.people),
    d.delete(schema.units),
    d.insert(schema.units).values([...UNITS, ORDER]),
    d.insert(schema.seats).values(SEATS),
    ...chunk(people, ROWS).map((rows) => d.insert(schema.people).values(rows)),
    ...chunk(
      CREW.flatMap((c) => c.units.map(([unitId, tier, seatId]) => ({ personId: c.id, unitId, tier, seatId: seatId ?? null }))),
      ROWS,
    ).map((rows) => d.insert(schema.memberships).values(rows)),
    ...chunk(
      [
        ...COMMON_OUTCOMES.map(([id, name, description], i) => ({ id, unitId: null, name, description, sort: i + 1 })),
        ...UNIT_GOALS.map(([unitId, name, description], i) => ({ id: `goal-${i}`, unitId, name, description, sort: i })),
      ],
      ROWS,
    ).map((rows) => d.insert(schema.outcomes).values(rows)),
    d.insert(schema.semesters).values({ id: "sem-demo", name: "Demo semester", starts, ends }),
    d.insert(schema.calendarEvents).values([
      { id: "cal-demo-break", name: "Fall Break", ...brk, kind: "break" },
      { id: "cal-demo-home", name: "Homecoming", starts: addDays(today, 9), ends: addDays(today, 11), kind: "event" },
      { id: "cal-demo-show", name: "Winter Showcase (attendance required)", starts: addDays(today, 20), ends: addDays(today, 20), kind: "required" },
      { id: "cal-demo-thanks", name: "Thanksgiving Break (college closed)", starts: addDays(today, 34), ends: addDays(today, 36), kind: "closed" },
    ]),
    ...chunk(hours, ROWS).map((rows) => d.insert(schema.hourEntries).values(rows)),
    d.insert(schema.deskNotes).values([
      { id: "note-1", ownerId: "p-dir", text: "Told Maya I'd get back to her about the camera order", personId: "p-maya", status: "todo", remindOn: today },
      { id: "note-2", ownerId: "p-dir", text: "Kai needs a key to the press box", createdAt: now.getTime() - 3000 },
      { id: "note-3", ownerId: "p-dir", text: "order more lanyards??", createdAt: now.getTime() - 2000 },
      { id: "note-4", ownerId: "p-dir", text: "Ask about a second Video seat next year", unitId: "video", status: "todo" },
    ]),
    d.insert(schema.auditLog).values({ actorId: null, action: "demo_reset", subjectType: "demo", subjectId: "demo" }),
  ]);
}

/** The demo is empty the first time it runs. */
export async function ensureDemo(d: DB) {
  const any = await d.select({ id: schema.people.id }).from(schema.people).limit(1).get();
  if (!any) await resetDemo(d);
}

/** D1 allows 100 bound values a statement; no demo table has more than 10 columns. */
const ROWS = 10;

const chunk = <T,>(xs: T[], n: number) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
