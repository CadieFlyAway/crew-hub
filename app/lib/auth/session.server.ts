/**
 * Sessions: a random token in an HttpOnly cookie, with only its SHA-256 hash
 * stored in the database, so a leaked database can't be used to sign in.
 */
import { and, eq, gt } from "drizzle-orm";
import * as schema from "../../db/schema";
import { audit, db, loadActor, type DB } from "../data.server";
import { cookie, readCookie } from "../http.server";
import type { Actor } from "../types";
import { randomToken } from "./google.server";

const COOKIE = "ch_session";
const DAYS = 30;

export async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function getActor(env: Env, request: Request): Promise<Actor | null> {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  const d = db(env);
  const s = await d
    .select()
    .from(schema.sessions)
    .where(and(eq(schema.sessions.id, await hash(token)), gt(schema.sessions.expiresAt, Date.now())))
    .get();
  return s ? loadActor(d, s.personId) : null;
}

/** Returns the Set-Cookie header value for a new session. */
export async function startSession(env: Env, request: Request, personId: string) {
  const token = randomToken();
  await db(env)
    .insert(schema.sessions)
    .values({ id: await hash(token), personId, expiresAt: Date.now() + DAYS * 864e5 });
  return cookie(request, COOKIE, token, { maxAge: DAYS * 86400 });
}

export async function endSession(env: Env, request: Request) {
  const token = readCookie(request, COOKIE);
  if (token) await db(env).delete(schema.sessions).where(eq(schema.sessions.id, await hash(token)));
  return cookie(request, COOKIE, "", { maxAge: 0 });
}

export async function endAllSessions(d: DB, personId: string) {
  await d.delete(schema.sessions).where(eq(schema.sessions.personId, personId));
}

/**
 * Who a verified college address belongs to. Only people the Director has
 * added can sign in, except the very first sign-in by DIRECTOR_EMAIL, which
 * creates the Director.
 */
export async function personForEmail(env: Env, email: string, name: string) {
  const d = db(env);
  const addr = email.toLowerCase();
  const p = await d.select().from(schema.people).where(eq(schema.people.email, addr)).get();
  if (p) return p.active ? p : null;
  if (addr !== env.DIRECTOR_EMAIL.toLowerCase()) return null;
  const existing = await d
    .select({ id: schema.people.id })
    .from(schema.people)
    .where(eq(schema.people.staffRole, "director"))
    .get();
  if (existing) return null;
  const id = crypto.randomUUID();
  const created = { id, email: addr, name: name || addr, staffRole: "director" as const };
  await d.insert(schema.people).values(created);
  await audit(d, {
    actorId: id,
    action: "director_bootstrapped",
    subjectType: "person",
    subjectId: id,
  });
  return created;
}
