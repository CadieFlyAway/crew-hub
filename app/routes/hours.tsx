import { Form, useActionData, useNavigation } from "react-router";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { db, hourTotals, loadCalendar, loadOrg, runBatch } from "~/lib/data.server";
import { done, refuse, str } from "~/lib/forms.server";
import {
  CALENDAR_KIND,
  type CalendarEvent,
  canApproveHours,
  checkCalendarEvent,
  canSeeHoursOf,
  checkHourEntry,
  checkSemester,
  CLASS_YEARS,
  collegeToday,
  DEFAULT_TARGET,
  hoursText,
  isCrew,
  pace,
  PACE_LABEL,
  parseHours,
  rangeText,
  semesterOn,
  type Semester,
} from "~/lib/hours";
import { assertSameOrigin } from "~/lib/http.server";
import { canSeeUnit, isStaff } from "~/lib/permissions";
import { TIER, type Unit } from "~/lib/types";
import type { Route } from "./+types/hours";

export const meta: Route.MetaFunction = () => [{ title: "Hours · Crew Hub" }];

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  if (!isCrew(a) && !isStaff(a)) throw new Response("Not found", { status: 404 });
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const [org, { semesters, events }] = await Promise.all([loadOrg(d), loadCalendar(d)]);
  const today = collegeToday();
  const sem = semesterOn(semesters, today);
  const next = semesters.find((s) => s.starts > today) ?? null;
  // The calendar shown: this semester's, or the next one's between semesters.
  const shown = sem ?? next;
  const calendar = shown
    ? events
        .filter((e) => e.ends >= shown.starts && e.starts <= shown.ends)
        .map((e) => ({ id: e.id, name: e.name, when: rangeText(e.starts, e.ends), kind: CALENDAR_KIND[e.kind], past: e.ends < today, pauses: e.kind === "break" || e.kind === "closed" }))
    : [];
  const unitOf = (id: string) => org.units.find((u) => u.id === id);
  const personOf = (id: string) => org.people.find((p) => p.id === id);
  // A hidden unit's name is shown only to those who may see that unit.
  const unitLabel = (id: string) => {
    const u = unitOf(id);
    return u && canSeeUnit(a, u) ? u.short : "Other";
  };

  let mine = null;
  let progress: {
    id: string; name: string; year: string; target: number; approved: string; pending: string;
    expected: string; status: string; behind: boolean;
  }[] = [];
  let queue: { id: string; who: string; unit: string; date: string; hours: string; note: string }[] = [];

  if (sem) {
    const totals = await hourTotals(d, sem.starts, sem.ends);
    const summarize = (personId: string, target: number) => {
      const t = totals.get(personId) ?? { approved: 0, pending: 0 };
      const p = pace({ semester: sem, today, targetMinutes: target * 60, ...t, events });
      return { ...t, ...p };
    };

    if (isCrew(a)) {
      const me = personOf(a.id)!;
      const target = me.hoursTarget ?? DEFAULT_TARGET;
      const s = summarize(a.id, target);
      const entries = await d
        .select()
        .from(schema.hourEntries)
        .where(and(eq(schema.hourEntries.personId, a.id), gte(schema.hourEntries.date, sem.starts), lte(schema.hourEntries.date, sem.ends)))
        .orderBy(desc(schema.hourEntries.date), desc(schema.hourEntries.createdAt))
        .all();
      mine = {
        target,
        approved: hoursText(s.approved),
        pending: hoursText(s.pending),
        expected: hoursText(s.expected),
        remaining: hoursText(s.remaining),
        weeksLeft: s.weeksLeft,
        status: PACE_LABEL[s.status],
        behind: s.status === "behind",
        percent: Math.min(100, Math.round((s.approved / (target * 60)) * 100)),
        pendingPercent: Math.min(100, Math.round(((s.approved + s.pending) / (target * 60)) * 100)),
        units: a.memberships
          .filter((m) => m.tier > TIER.NONE)
          .map((m) => unitOf(m.unitId)!)
          .filter((u) => u && u.active)
          .map((u) => ({ id: u.id, name: u.name })),
        entries: entries.map((e) => ({
          id: e.id,
          date: e.date,
          unit: unitLabel(e.unitId),
          hours: hoursText(e.minutes),
          note: e.note,
          pending: e.status === "pending",
        })),
      };
    }

    progress = org.people
      .filter((p) => p.active && isCrew(p) && p.id !== a.id && (isStaff(a) ? true : canSeeHoursOf(a, p.id, org.memberships, org.units)))
      .map((p) => {
        const target = p.hoursTarget ?? DEFAULT_TARGET;
        const s = summarize(p.id, target);
        return {
          id: p.id,
          name: p.name,
          year: p.classYear ? CLASS_YEARS[p.classYear] : "",
          target,
          approved: hoursText(s.approved),
          pending: hoursText(s.pending),
          expected: hoursText(s.expected),
          status: PACE_LABEL[s.status],
          behind: s.status === "behind",
        };
      })
      .sort((x, y) => Number(y.behind) - Number(x.behind) || x.name.localeCompare(y.name));
  }

  const pending = await d
    .select()
    .from(schema.hourEntries)
    .where(eq(schema.hourEntries.status, "pending"))
    .orderBy(asc(schema.hourEntries.date))
    .all();
  queue = pending
    .filter((e) => {
      const u = unitOf(e.unitId);
      return u && canApproveHours(a, e, u);
    })
    .map((e) => ({
      id: e.id,
      who: personOf(e.personId)?.name ?? "Unknown",
      unit: unitLabel(e.unitId),
      date: e.date,
      hours: hoursText(e.minutes),
      note: e.note,
    }));

  return {
    today,
    semester: sem ? { name: sem.name, starts: sem.starts, ends: sem.ends } : null,
    mine,
    queue,
    progress,
    staff: isStaff(a),
    next: !sem && next ? { name: next.name, starts: rangeText(next.starts, next.starts) } : null,
    calendar: shown ? { name: shown.name, when: rangeText(shown.starts, shown.ends), items: calendar } : null,
    kinds: CALENDAR_KIND,
    semesters: isStaff(a)
      ? semesters.filter((s) => s.ends >= today).map((s) => ({ id: s.id, name: s.name, when: rangeText(s.starts, s.ends) }))
      : [],
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const f = await request.formData();
  const intent = str(f, "intent");
  const today = collegeToday();

  if (intent === "log") {
    const [org, semesters] = await Promise.all([loadOrg(d), d.select().from(schema.semesters).all()]);
    const unit = org.units.find((u) => u.id === str(f, "unitId"));
    const date = str(f, "date", 10);
    const minutes = parseHours(str(f, "hours", 8));
    const day = await d
      .select({ minutes: schema.hourEntries.minutes })
      .from(schema.hourEntries)
      .where(and(eq(schema.hourEntries.personId, a.id), eq(schema.hourEntries.date, date)))
      .all();
    const c = checkHourEntry({
      actor: a,
      unit: unit && unit.active ? unit : undefined,
      date,
      minutes,
      semester: semesterOn(semesters, today),
      today,
      dayTotal: day.reduce((n, r) => n + r.minutes, 0),
    });
    if (!c.ok) return refuse(c.reason);
    const id = crypto.randomUUID();
    await runBatch(d, [
      d.insert(schema.hourEntries).values({ id, personId: a.id, unitId: unit!.id, date, minutes: minutes!, note: str(f, "note", 140) }),
      d.insert(schema.auditLog).values({
        actorId: a.id, action: "hours_logged", subjectType: "hours", subjectId: id,
        detail: { personId: a.id, unitId: unit!.id, date, minutes },
      }),
    ]);
    return done(`Logged ${hoursText(minutes!)} hours. They count once approved.`);
  }

  if (intent === "approve" || intent === "sendBack" || intent === "delete") {
    const e = await d.select().from(schema.hourEntries).where(eq(schema.hourEntries.id, str(f, "id"))).get();
    if (!e) return refuse("That entry is gone.", 404);
    const unit = (await d.select().from(schema.units).where(eq(schema.units.id, e.unitId)).get()) as Unit | undefined;
    if (!unit) return refuse("Unknown unit.", 404);
    if (intent === "delete") {
      if (e.personId !== a.id || e.status !== "pending") return refuse("You can only delete your own pending hours.", 403);
    } else if (!canApproveHours(a, e, unit)) {
      return refuse("You can’t approve these hours.", 403);
    }
    if (e.status !== "pending") return refuse("Already approved.");
    const detail = { personId: e.personId, unitId: e.unitId, date: e.date, minutes: e.minutes };
    const log = (action: string) =>
      d.insert(schema.auditLog).values({ actorId: a.id, action, subjectType: "hours", subjectId: e.id, detail });
    if (intent === "approve") {
      await runBatch(d, [
        d.update(schema.hourEntries).set({ status: "approved", approvedBy: a.id }).where(eq(schema.hourEntries.id, e.id)),
        log("hours_approved"),
      ]);
      return done("Approved.");
    }
    await runBatch(d, [
      d.delete(schema.hourEntries).where(eq(schema.hourEntries.id, e.id)),
      log(intent === "delete" ? "hours_deleted" : "hours_sent_back"),
    ]);
    return done(intent === "delete" ? "Deleted." : "Sent back. They can log it again correctly.");
  }

  if (intent === "approveAll") {
    const org = await loadOrg(d);
    const pending = await d.select().from(schema.hourEntries).where(eq(schema.hourEntries.status, "pending")).all();
    const mineToApprove = pending.filter((e) => {
      const u = org.units.find((x) => x.id === e.unitId);
      return u && canApproveHours(a, e, u);
    });
    if (!mineToApprove.length) return refuse("Nothing to approve.");
    await runBatch(d, mineToApprove.flatMap((e) => [
      d.update(schema.hourEntries).set({ status: "approved", approvedBy: a.id }).where(eq(schema.hourEntries.id, e.id)),
      d.insert(schema.auditLog).values({
        actorId: a.id, action: "hours_approved", subjectType: "hours", subjectId: e.id,
        detail: { personId: e.personId, unitId: e.unitId, date: e.date, minutes: e.minutes },
      }),
    ]));
    return done(`Approved ${mineToApprove.length} entries.`);
  }

  if (intent === "addDate" || intent === "removeDate") {
    if (!isStaff(a)) return refuse("Staff only.", 403);
    if (intent === "removeDate") {
      const e = await d.select().from(schema.calendarEvents).where(eq(schema.calendarEvents.id, str(f, "id"))).get();
      if (!e) return refuse("Not found.", 404);
      await runBatch(d, [
        d.delete(schema.calendarEvents).where(eq(schema.calendarEvents.id, e.id)),
        d.insert(schema.auditLog).values({ actorId: a.id, action: "calendar_removed", subjectType: "calendar", subjectId: e.id, detail: { ...e } }),
      ]);
      return done(`Removed ${e.name}.`);
    }
    const e = { name: str(f, "name", 80), starts: str(f, "starts", 10), ends: str(f, "ends", 10) || str(f, "starts", 10), kind: str(f, "kind") as CalendarEvent["kind"] };
    const c = checkCalendarEvent(e);
    if (!c.ok) return refuse(c.reason);
    const id = crypto.randomUUID();
    await runBatch(d, [
      d.insert(schema.calendarEvents).values({ id, ...e }),
      d.insert(schema.auditLog).values({ actorId: a.id, action: "calendar_added", subjectType: "calendar", subjectId: id, detail: e }),
    ]);
    return done(`Added ${e.name}.`);
  }

  if (intent === "semester") {
    if (!isStaff(a)) return refuse("Staff only.", 403);
    const s = { name: str(f, "name", 40), starts: str(f, "starts", 10), ends: str(f, "ends", 10) };
    const others = (await d.select().from(schema.semesters).all()) as Semester[];
    const c = checkSemester(s, others);
    if (!c.ok) return refuse(c.reason);
    const id = crypto.randomUUID();
    await runBatch(d, [
      d.insert(schema.semesters).values({ id, ...s }),
      d.insert(schema.auditLog).values({ actorId: a.id, action: "semester_added", subjectType: "semester", subjectId: id, detail: s }),
    ]);
    return done(`${s.name} added.`);
  }

  return refuse("Unknown action.");
}

const fmt = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export default function Hours({ loaderData: d }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  return (
    <>
      <h1>Hours</h1>
      {r && <p className={`notice${r.ok ? " ok" : ""}`} role="status">{r.ok ? r.message : r.reason}</p>}
      {!d.semester && (
        <p className="notice">
          {d.next
            ? `Between semesters. ${d.next.name} work starts ${d.next.starts}.`
            : `No semester covers today.${d.staff ? " Add the semester’s dates below." : " Hours open once staff add the next semester’s dates."}`}
        </p>
      )}

      {d.mine && d.semester && (
        <div className="card">
          <h2>{d.semester.name}</h2>
          <p className={d.mine.behind ? "warn" : "muted"}>
            <strong>{d.mine.status}.</strong> {d.mine.approved} of {d.mine.target} hours approved
            {d.mine.pending !== "0" ? `, ${d.mine.pending} waiting for approval` : ""}. By today you’d have about {d.mine.expected}.
            {d.mine.remaining !== "0" ? ` ${d.mine.remaining} to go with ${d.mine.weeksLeft} weeks left.` : ""}
          </p>
          <div className="meter" role="img" aria-label={`${d.mine.percent}% of target approved`}>
            <span className="pend" style={{ width: `${d.mine.pendingPercent}%` }} />
            <span className="ok" style={{ width: `${d.mine.percent}%` }} />
          </div>
          {d.mine.units.length > 0 ? (
            <Form method="post" className="inline">
              <input type="hidden" name="intent" value="log" />
              <label>Date<input type="date" name="date" required defaultValue={d.today} max={d.today} min={d.semester.starts} /></label>
              <label>Hours<input name="hours" required inputMode="decimal" placeholder="2.5" size={5} /></label>
              <label>Unit
                <select name="unitId">{d.mine.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
              </label>
              <label className="grow">What you did<input name="note" maxLength={140} placeholder="Volleyball stats vs. Brevard" /></label>
              <button type="submit" disabled={busy}>Log hours</button>
            </Form>
          ) : (
            <p className="muted">Join a unit to log hours.</p>
          )}
          {d.mine.entries.length > 0 && (
            <div className="scroll">
              <table>
                <thead><tr><th scope="col">Date</th><th scope="col">Hours</th><th scope="col">Unit</th><th scope="col">Note</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {d.mine.entries.map((e) => (
                    <tr key={e.id}>
                      <td>{fmt(e.date)}</td><td>{e.hours}</td><td>{e.unit}</td><td className="wrap">{e.note}</td>
                      <td>
                        {e.pending ? (
                          <Form method="post" className="inline">
                            <input type="hidden" name="intent" value="delete" />
                            <input type="hidden" name="id" value={e.id} />
                            <span className="chip">Pending</span>
                            <button type="submit" disabled={busy} aria-label={`Delete ${e.hours} hours on ${fmt(e.date)}`}>Delete</button>
                          </Form>
                        ) : (
                          <span className="chip ok">Approved</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {d.queue.length > 0 && (
        <div className="card">
          <div className="row">
            <h2 className="grow">Waiting for your approval ({d.queue.length})</h2>
            <Form method="post">
              <input type="hidden" name="intent" value="approveAll" />
              <button type="submit" disabled={busy}>Approve all</button>
            </Form>
          </div>
          <div className="scroll">
            <table>
              <thead><tr><th scope="col">Who</th><th scope="col">Date</th><th scope="col">Hours</th><th scope="col">Unit</th><th scope="col">Note</th><th scope="col"><span className="sr">Actions</span></th></tr></thead>
              <tbody>
                {d.queue.map((e) => (
                  <tr key={e.id}>
                    <td>{e.who}</td><td>{fmt(e.date)}</td><td>{e.hours}</td><td>{e.unit}</td><td className="wrap">{e.note}</td>
                    <td>
                      <Form method="post" className="inline">
                        <input type="hidden" name="id" value={e.id} />
                        <button type="submit" name="intent" value="approve" disabled={busy}>Approve</button>
                        <button type="submit" name="intent" value="sendBack" disabled={busy}>Send back</button>
                      </Form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {d.semester && d.progress.length > 0 && (
        <div className="card">
          <h2>{d.staff ? "Crew progress" : "Your units’ progress"}</h2>
          <p className="small muted">Behind means more than a week’s worth short, counting hours waiting for approval.</p>
          <div className="scroll">
            <table>
              <thead><tr><th scope="col">Name</th><th scope="col">Year</th><th scope="col">Approved</th><th scope="col">Pending</th><th scope="col">Expected by today</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {d.progress.map((p) => (
                  <tr key={p.id}>
                    <td>{d.staff ? <a href={`/people/${p.id}`}>{p.name}</a> : p.name}</td>
                    <td>{p.year}</td>
                    <td>{p.approved} / {p.target}</td>
                    <td>{p.pending}</td>
                    <td>{p.expected}</td>
                    <td><span className={`chip${p.behind ? " warn" : ""}`}>{p.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {d.calendar && (
        <div className="card">
          <h2>{d.calendar.name} calendar</h2>
          <p className="small muted">Work runs {d.calendar.when}. Breaks and closures pause hour pace, so nobody falls behind over a break.</p>
          {d.calendar.items.map((c) => (
            <div className={`row${c.past ? " past" : ""}`} key={c.id}>
              <span className="grow">{c.name}</span>
              <span className="muted">{c.when}</span>
              {c.pauses && <span className="chip">Pauses pace</span>}
              {d.staff && (
                <Form method="post">
                  <input type="hidden" name="intent" value="removeDate" />
                  <input type="hidden" name="id" value={c.id} />
                  <button type="submit" className="ghost" disabled={busy} aria-label={`Remove ${c.name}`}>Remove</button>
                </Form>
              )}
            </div>
          ))}
          {d.staff && (
            <details>
              <summary>Add a date</summary>
              <Form method="post" className="inline">
                <input type="hidden" name="intent" value="addDate" />
                <label>Name<input name="name" required maxLength={80} placeholder="Snow day" /></label>
                <label>First day<input type="date" name="starts" required /></label>
                <label>Last day<input type="date" name="ends" /></label>
                <label>Kind
                  <select name="kind">{Object.entries(d.kinds).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
                </label>
                <button type="submit" disabled={busy}>Add</button>
              </Form>
            </details>
          )}
        </div>
      )}

      {d.staff && (
        <div className="card">
          <h2>Semesters</h2>
          <p className="small muted">From the college’s academic calendar: first day of classes to the last day of semester and work.</p>
          {d.semesters.map((s) => (
            <div className="row" key={s.id}><span className="grow">{s.name}</span><span className="muted">{s.when}</span></div>
          ))}
          <details>
            <summary>Add a semester</summary>
            <Form method="post" className="inline">
              <input type="hidden" name="intent" value="semester" />
              <label>Name<input name="name" required maxLength={40} placeholder="Fall 2028" /></label>
              <label>First day<input type="date" name="starts" required /></label>
              <label>Last day<input type="date" name="ends" required /></label>
              <button type="submit" disabled={busy}>Add semester</button>
            </Form>
          </details>
        </div>
      )}
    </>
  );
}
