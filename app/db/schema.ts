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
  /** Class year for crew, such as "First-year". */
  year: text("year"),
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
