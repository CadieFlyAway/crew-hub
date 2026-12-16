import { actorContext, cloudflareContext } from "~/context";
import { db, loadOrg } from "~/lib/data.server";
import { canSeeUnit, isStaff, ROLE_LABEL, roleOf } from "~/lib/permissions";
import { tierName, unitSeats } from "~/lib/units";
import type { Route } from "./+types/home";

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const org = await loadOrg(db(env));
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
        </p>
      </div>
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
