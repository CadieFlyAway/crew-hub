import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch() * 1000)`;

/** Everyone who can sign in: staff, crew and coaches. */
export const people = sqliteTable("people", {
  id: text("id").primaryKey(),
  /** Lowercase college Google address. */
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  /** "director" | "assistant_director" for staff; null for everyone else. */
  staffRole: text("staff_role", { enum: ["director", "assistant_director"] }),
  /** Set for coaches: the team they request coverage for. */
  coachTeam: text("coach_team"),
  /** Crew only: 1 first-year, 2 sophomore, 3 junior, 4 senior. */
  classYear: integer("class_year"),
  /** Crew only: work hours owed per semester (150, 180 or 240). */
  hoursTarget: integer("hours_target"),
  /** Inactive people cannot sign in. Kept so history still names them. */
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull().default(now),
});

/** The units (divisions): Stats & Info, Broadcast, the Order, and so on. */
export const units = sqliteTable("units", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  short: text("short").notNull(),
  color: text("color").notNull(),
  /** Hidden from everyone but the Director and members. */
  secret: integer("secret", { mode: "boolean" }).notNull().default(false),
  /** No student Lead or Assistant Lead seats; the Director sits above. */
  noLeads: integer("no_leads", { mode: "boolean" }).notNull().default(false),
  /** JSON array of 5 names for tiers 0–4, when the unit renames them. */
  tierNames: text("tier_names", { mode: "json" }).$type<string[]>(),
  /** A dormant unit is hidden from everyone but the Director. */
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sort: integer("sort").notNull().default(0),
});

/** Assistant Lead seats: one or two per unit. */
export const seats = sqliteTable(
  "seats",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id),
    /** Shown when a unit has two seats, such as "Production". */
    name: text("name").notNull().default(""),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("seats_unit").on(t.unitId)],
);

/**
 * A person's tier in one unit: 1 Apprentice, 2 Member, 3 Assistant Lead,
 * 4 Lead. No row means not in the unit.
 */
export const memberships = sqliteTable(
  "memberships",
  {
    personId: text("person_id")
      .notNull()
      .references(() => people.id),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id),
    tier: integer("tier").notNull(),
    /** The Assistant Lead seat held; set only when tier is 3. */
    seatId: text("seat_id").references(() => seats.id),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [
    primaryKey({ columns: [t.personId, t.unitId] }),
    // The database itself refuses a second Lead or a doubled seat.
    uniqueIndex("one_lead_per_unit").on(t.unitId).where(sql`tier = 4`),
    uniqueIndex("one_person_per_seat")
      .on(t.seatId)
      .where(sql`seat_id IS NOT NULL`),
  ],
);

/** Signed-in browsers. Only a hash of each session token is stored. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    personId: text("person_id")
      .notNull()
      .references(() => people.id),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("sessions_person").on(t.personId)],
);

/** Append-only record of who changed what. The app never updates or deletes rows here. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at").notNull().default(now),
    actorId: text("actor_id").references(() => people.id),
    action: text("action").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    detail: text("detail", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [index("audit_subject").on(t.subjectType, t.subjectId)],
);

/** A semester's dates, for hour targets and pace. Dates are YYYY-MM-DD. */
export const semesters = sqliteTable("semesters", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  starts: text("starts").notNull(),
  ends: text("ends").notNull(),
});

/**
 * Dates from the college's academic calendar. Breaks and closures pause
 * hour pace; events and required events are shown but don't pause it.
 */
export const calendarEvents = sqliteTable(
  "calendar_events",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** YYYY-MM-DD; ends equals starts for a single day. */
    starts: text("starts").notNull(),
    ends: text("ends").notNull(),
    kind: text("kind", { enum: ["break", "closed", "event", "required"] }).notNull(),
  },
  (t) => [index("calendar_starts").on(t.starts)],
);

/**
 * Work hours a crew member logs. Pending until approved by staff, or by the
 * Lead of the unit the work was for.
 */
export const hourEntries = sqliteTable(
  "hour_entries",
  {
    id: text("id").primaryKey(),
    personId: text("person_id")
      .notNull()
      .references(() => people.id),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id),
    /** YYYY-MM-DD, college time. */
    date: text("date").notNull(),
    /** Whole minutes, in quarter-hour steps. */
    minutes: integer("minutes").notNull(),
    note: text("note").notNull().default(""),
    status: text("status", { enum: ["pending", "approved"] })
      .notNull()
      .default("pending"),
    approvedBy: text("approved_by").references(() => people.id),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("hours_person_date").on(t.personId, t.date), index("hours_status").on(t.status)],
);

/**
 * Learning outcomes. Rows with no unit are the college's common outcomes;
 * rows with a unit are that unit's own goals.
 */
export const outcomes = sqliteTable(
  "outcomes",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id").references(() => units.id),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    sort: integer("sort").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [index("outcomes_unit").on(t.unitId)],
);

/**
 * My Desk: a staff member's private notes. Only the owner ever sees them.
 * They stay out of the audit log, which can't be erased.
 */
export const deskNotes = sqliteTable(
  "desk_notes",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => people.id),
    text: text("text").notNull(),
    personId: text("person_id").references(() => people.id),
    unitId: text("unit_id").references(() => units.id),
    /** inbox: not sorted yet. todo: sorted; with no remindOn it waits in Someday. */
    status: text("status", { enum: ["inbox", "todo"] }).notNull().default("inbox"),
    /** YYYY-MM-DD it comes back to Next up. */
    remindOn: text("remind_on"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("desk_notes_owner").on(t.ownerId)],
);

/** Items Crew Hub put in Next up that the owner has set aside until a date. */
export const deskSnoozes = sqliteTable(
  "desk_snoozes",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => people.id),
    key: text("key").notNull(),
    until: text("until").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.key] })],
);

/** What the owner is in the middle of, and their note for coming back to it. */
export const deskFocus = sqliteTable("desk_focus", {
  ownerId: text("owner_id")
    .primaryKey()
    .references(() => people.id),
  key: text("key").notNull(),
  note: text("note").notNull().default(""),
  updatedAt: integer("updated_at").notNull().default(now),
});
