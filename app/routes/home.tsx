import { actorContext, cloudflareContext } from "~/context";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { db, hourTotals, loadCalendar, loadOrg } from "~/lib/data.server";
import {
  canApproveHours,
  CLASS_YEARS,
  collegeToday,
  DEFAULT_TARGET,
  hoursText,
  isCrew,
  pace,
  PACE_LABEL,
  semesterOn,
  upcoming,
  YEAR_FOCUS,
} from "~/lib/hours";
import { canSeeUnit, isStaff, ROLE_LABEL, roleOf } from "~/lib/permissions";
import { tierName, unitSeats } from "~/lib/units";
import type { Route } from "./+types/home";

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const [org, { semesters, events }, pendingRows] = await Promise.all([
    loadOrg(d),
    loadCalendar(d),
    d.select({ personId: schema.hourEntries.personId, unitId: schema.hourEntries.unitId })
      .from(schema.hourEntries).where(eq(schema.hourEntries.status, "pending")).all(),
  ]);
  const today = collegeToday();
  const sem = semesterOn(semesters, today);
  const me = org.people.find((p) => p.id === a.id);
  let hours = null;
  if (isCrew(a) && sem && me) {
    const target = me.hoursTarget ?? DEFAULT_TARGET;
    const t = (await hourTotals(d, sem.starts, sem.ends)).get(a.id) ?? { approved: 0, pending: 0 };
    const p = pace({ semester: sem, today, targetMinutes: target * 60, ...t, events });
    hours = { semester: sem.name, target, approved: hoursText(t.approved), status: PACE_LABEL[p.status], behind: p.status === "behind" };
  }
  const comingUp = upcoming({ semesters, events, today, days: 28 });
  const toApprove = pendingRows.filter((e) => {
    const u = org.units.find((x) => x.id === e.unitId);
    return u && canApproveHours(a, e, u);
  }).length;
  const visible = org.units.filter((u) => canSeeUnit(a, u));
  const mine = a.memberships
    .map((m) => {
      const u = visible.find((x) => x.id === m.unitId);
      if (!u) return null;
      const seat = unitSeats(org.seats, u.id).find((s) => s.id === m.seatId);
      return { unit: u.name, color: u.color, secret: u.secret, tier: tierName(u, m.tier) + (seat?.name ? `, ${seat.name}` : "") };
    })
    .filter((x) => x !== null);
  return {
    first: a.name.split(" ")[0],
    role: ROLE_LABEL[roleOf(a, org.units)],
    coachTeam: a.coachTeam,
    year: me?.classYear ? `${CLASS_YEARS[me.classYear]} · ${YEAR_FOCUS[me.classYear]}` : null,
    hours,
    toApprove,
    comingUp,
    mine,
    staff: isStaff(a)
      ? {
          people: org.people.filter((p) => p.active).length,
          units: visible.filter((u) => !u.secret).length,
          openSeats: visible.filter((u) => !u.noLeads && u.active).reduce(
            (n, u) => n + unitSeats(org.seats, u.id).filter((s) => !org.memberships.some((m) => m.seatId === s.id)).length,
            0,
          ),
          noLead: visible.filter((u) => !u.noLeads && u.active && !org.memberships.some((m) => m.unitId === u.id && m.tier === 4)).map((u) => u.short),
        }
      : null,
  };
}

export default function Home({ loaderData: d }: Route.ComponentProps) {
  return (
    <>
      <div className="hero">
        <h1>Hi, {d.first}</h1>
        <p>
          {d.role}
          {d.coachTeam ? ` · ${d.coachTeam}` : ""}
          {d.year ? ` · ${d.year}` : ""}
        </p>
      </div>
      {(d.hours || d.toApprove > 0) && (
        <div className="grid">
          {d.hours && (
            <a className="card" href="/hours" style={{ textDecoration: "none", color: "inherit" }}>
              <div className="num" style={{ fontSize: 42 }}>{d.hours.approved}<span className="muted" style={{ fontSize: 20 }}> / {d.hours.target}</span></div>
              <span className={d.hours.behind ? "warn" : "muted"}>hours approved, {d.hours.semester} · {d.hours.status}</span>
            </a>
          )}
          {d.toApprove > 0 && (
            <a className="card" href="/hours" style={{ textDecoration: "none", color: "inherit" }}>
              <div className="num" style={{ fontSize: 42 }}>{d.toApprove}</div>
              <span className="muted">hour entries waiting for your approval</span>
            </a>
          )}
        </div>
      )}
      {d.comingUp.length > 0 && (
        <div className="card">
          <h2>Coming up</h2>
          {d.comingUp.map((c) => (
            <div className="row" key={c.id}>
              <span className="grow">{c.name}</span>
              <span className="muted">{c.when}</span>
            </div>
          ))}
        </div>
      )}
      {d.staff && (
        <div className="grid">
          <div className="card"><div className="num" style={{ fontSize: 42 }}>{d.staff.people}</div><span className="muted">active people</span></div>
          <div className="card"><div className="num" style={{ fontSize: 42 }}>{d.staff.openSeats}</div><span className="muted">open Assistant Lead seats</span></div>
          <div className="card"><div className="num" style={{ fontSize: 42 }}>{d.staff.noLead.length}</div><span className="muted">{d.staff.noLead.length ? `units without a Lead: ${d.staff.noLead.join(", ")}` : "units without a Lead"}</span></div>
        </div>
      )}
      {d.mine.length > 0 && (
        <div className="card">
          <h2>My units</h2>
          {d.mine.map((m) => (
            <div className="row" key={m.unit}>
              <span className="grow uc" style={{ ["--u" as string]: m.secret ? "#f2c14e" : m.color }}>{m.unit}</span>
              <span className="chip">{m.tier}</span>
            </div>
          ))}
        </div>
      )}
      {d.coachTeam && !d.mine.length && !d.staff && (
        <div className="card">
          <h2>Requests are coming</h2>
          <p className="muted">Soon you’ll request coverage for {d.coachTeam} here and follow each request’s status.</p>
        </div>
      )}
    </>
  );
}
