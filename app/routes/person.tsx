import { Form, Link, useActionData, useNavigation } from "react-router";
import { eq } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { endAllSessions } from "~/lib/auth/session.server";
import { auditFor, db, loadOrg, membershipWrites, runBatch } from "~/lib/data.server";
import { done, refuse, str } from "~/lib/forms.server";
import { assertSameOrigin } from "~/lib/http.server";
import { canChangeTier, canManagePeople, canSeeUnit, isDirector, ROLE_LABEL, roleOf } from "~/lib/permissions";
import { TIER } from "~/lib/types";
import { checkTierChange, maxTier, tierName, unitSeats } from "~/lib/units";
import type { Route } from "./+types/person";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.name ?? "Person"} · Crew Hub` }];

const ACTION_LABEL: Record<string, string> = {
  person_added: "Added",
  person_deactivated: "Deactivated",
  person_reactivated: "Reactivated",
  tier_changed: "Tier changed",
  director_bootstrapped: "First sign-in as Director",
};

export async function loader({ params, context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  if (!canManagePeople(a)) throw new Response("Not found", { status: 404 });
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const org = await loadOrg(d);
  const p = org.people.find((x) => x.id === params.id);
  if (!p) throw new Response("Not found", { status: 404 });
  const ms = org.memberships.filter((m) => m.personId === p.id);
  const crew = !p.staffRole && !p.coachTeam;
  const unitName = (id: unknown) => org.units.find((u) => u.id === id);

  const log = (await auditFor(d, "person", [p.id]))
    .filter((e) => {
      const u = unitName((e.detail as { unitId?: string } | null)?.unitId);
      return !u || canSeeUnit(a, u);
    })
    .map((e) => {
      const det = (e.detail ?? {}) as { unitId?: string; from?: number; to?: number };
      const u = unitName(det.unitId);
      return {
        id: e.id,
        at: e.at,
        by: org.people.find((x) => x.id === e.actorId)?.name ?? "System",
        what:
          (ACTION_LABEL[e.action] ?? e.action) +
          (u && det.to !== undefined ? `: ${u.short} ${tierName(u, det.from ?? 0)} → ${tierName(u, det.to)}` : ""),
      };
    });

  return {
    id: p.id,
    name: p.name,
    email: p.email,
    active: p.active,
    detail: p.coachTeam ?? p.year ?? "",
    role: ROLE_LABEL[roleOf({ ...p, memberships: ms }, org.units)],
    self: p.id === a.id,
    canToggle: p.id !== a.id && p.staffRole !== "director" && (p.staffRole === null || isDirector(a)),
    units: crew
      ? org.units
          .filter((u) => canSeeUnit(a, u))
          .map((u) => {
            const m = ms.find((x) => x.unitId === u.id);
            const tier = m?.tier ?? 0;
            return {
              id: u.id,
              name: u.name,
              color: u.secret ? "#f2c14e" : u.color,
              tier,
              seatId: m?.seatId ?? "",
              isLead: tier === TIER.LEAD,
              options: Array.from({ length: maxTier(u) + 1 }, (_, t) => t)
                .filter((t) => t !== TIER.LEAD && (t === tier || canChangeTier(a, u, tier, t)))
                .map((t) => ({ t, label: tierName(u, t) })),
              seats: u.noLeads ? [] : unitSeats(org.seats, u.id).map((s, i) => ({ id: s.id, name: s.name || `Seat ${i + 1}` })),
            };
          })
      : [],
    log,
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  if (!canManagePeople(a)) return refuse("Staff only.", 403);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const org = await loadOrg(d);
  const p = org.people.find((x) => x.id === params.id);
  if (!p) return refuse("Not found.", 404);
  const f = await request.formData();
  const intent = str(f, "intent");

  if (intent === "tier") {
    if (p.staffRole || p.coachTeam) return refuse("Only crew hold tiers.");
    const unit = org.units.find((u) => u.id === str(f, "unitId"));
    if (!unit || !canSeeUnit(a, unit)) return refuse("Unknown unit.", 404);
    const toTier = Number(str(f, "tier"));
    const seatId = toTier === TIER.ASSISTANT_LEAD && !unit.noLeads ? str(f, "seatId") || null : null;
    const from = org.memberships.find((m) => m.personId === p.id && m.unitId === unit.id)?.tier ?? 0;
    if (!canChangeTier(a, unit, from, toTier)) return refuse("You can’t make that change.", 403);
    const c = checkTierChange({ unit, seats: org.seats, memberships: org.memberships, personId: p.id, toTier, seatId });
    if (!c.ok) return refuse(c.reason);
    await runBatch(d, [
      ...membershipWrites(d, [{ personId: p.id, unitId: unit.id, tier: toTier, seatId }]),
      d.insert(schema.auditLog).values({
        actorId: a.id,
        action: "tier_changed",
        subjectType: "person",
        subjectId: p.id,
        detail: { unitId: unit.id, from, to: toTier, seatId },
      }),
    ]);
    return done(`Saved: ${tierName(unit, toTier)} in ${unit.short}.`);
  }

  if (intent === "toggle") {
    if (p.id === a.id) return refuse("You can’t deactivate yourself.");
    if (p.staffRole === "director" || (p.staffRole && !isDirector(a))) return refuse("Only the Director can do that.", 403);
    await runBatch(d, [
      d.update(schema.people).set({ active: !p.active }).where(eq(schema.people.id, p.id)),
      d.insert(schema.auditLog).values({
        actorId: a.id,
        action: p.active ? "person_deactivated" : "person_reactivated",
        subjectType: "person",
        subjectId: p.id,
      }),
    ]);
    if (p.active) await endAllSessions(d, p.id);
    return done(p.active ? `${p.name} can no longer sign in.` : `${p.name} can sign in again.`);
  }

  return refuse("Unknown action.");
}

export default function Person({ loaderData: p }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  return (
    <>
      <p><Link to="/people">← People</Link></p>
      <h1>{p.name}</h1>
      <p className="muted">
        {p.role}{p.detail ? ` · ${p.detail}` : ""} · {p.email}
        {!p.active && <span className="chip"> inactive</span>}
      </p>
      {r && <p className={`notice${r.ok ? " ok" : ""}`} role="status">{r.ok ? r.message : r.reason}</p>}

      {p.units.length > 0 && (
        <div className="card">
          <h2>Tiers</h2>
          {p.units.map((u) => (
            <Form method="post" className="row" key={u.id}>
              <input type="hidden" name="intent" value="tier" />
              <input type="hidden" name="unitId" value={u.id} />
              <span className="grow uc" style={{ ["--u" as string]: u.color }}>{u.name}</span>
              {u.isLead ? (
                <span className="chip">Lead (appoint a new Lead on Units to change)</span>
              ) : (
                <>
                  <select name="tier" defaultValue={u.tier} aria-label={`Tier in ${u.name}`}>
                    {u.options.map((o) => <option key={o.t} value={o.t}>{o.label}</option>)}
                  </select>
                  {u.seats.length > 0 && (
                    <select name="seatId" defaultValue={u.seatId} aria-label={`Seat in ${u.name}`}>
                      <option value="">No seat</option>
                      {u.seats.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  )}
                  <button type="submit" disabled={busy || u.options.length < 2}>Save</button>
                </>
              )}
            </Form>
          ))}
          <p className="small muted">The seat matters only for Assistant Leads.</p>
        </div>
      )}

      {p.canToggle && (
        <Form method="post">
          <input type="hidden" name="intent" value="toggle" />
          <button type="submit" disabled={busy}>{p.active ? "Deactivate" : "Reactivate"}</button>
        </Form>
      )}

      <div className="card">
        <h2>History</h2>
        {p.log.length ? (
          <ol className="log">
            {p.log.map((e) => (
              <li key={e.id}>
                <time dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })}</time>{" "}
                {e.what} <span className="muted">by {e.by}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Nothing yet.</p>
        )}
      </div>
    </>
  );
}
