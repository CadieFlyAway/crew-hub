import { Form, useActionData, useNavigation } from "react-router";
import { eq } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { audit, db, loadOrg, membershipWrites, runBatch } from "~/lib/data.server";
import { done, refuse, str } from "~/lib/forms.server";
import { assertSameOrigin } from "~/lib/http.server";
import {
  canAppointLead,
  canChangeTier,
  canConfigureUnits,
  canSeeUnit,
  isDirector,
  tierIn,
} from "~/lib/permissions";
import { TIER } from "~/lib/types";
import { appointLead, checkTierChange, leadOf, maxTier, planSeatCount, seatHolder, tierName, unitSeats } from "~/lib/units";
import type { Route } from "./+types/units";

export const meta: Route.MetaFunction = () => [{ title: "Units · Crew Hub" }];

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const org = await loadOrg(db(env));
  const name = (id: string) => org.people.find((p) => p.id === id)?.name ?? "Unknown";
  const crew = org.people.filter((p) => p.active && !p.staffRole && !p.coachTeam);

  const units = org.units
    .filter((u) => canSeeUnit(a, u))
    .map((u) => {
      const ms = org.memberships.filter((m) => m.unitId === u.id);
      const lead = leadOf(ms, u.id);
      const seats = unitSeats(org.seats, u.id).map((s) => {
        const h = seatHolder(ms, s.id);
        return { id: s.id, name: s.name, holder: h ? { id: h.personId, name: name(h.personId) } : null };
      });
      const byTier = (t: number) =>
        ms.filter((m) => m.tier === t).map((m) => ({ id: m.personId, name: name(m.personId) }));
      // Who this viewer may add or move, and to which tiers.
      const tiers = Array.from({ length: maxTier(u) + 1 }, (_, t) => t).filter((t) => t !== TIER.LEAD);
      const movable = crew
        .map((p) => ({ id: p.id, name: p.name, tier: ms.find((m) => m.personId === p.id)?.tier ?? 0 }))
        .filter((p) => p.tier !== TIER.LEAD && tiers.some((t) => t !== p.tier && canChangeTier(a, u, p.tier, t)));
      return {
        id: u.id,
        name: u.name,
        short: u.short,
        color: u.color,
        secret: u.secret,
        noLeads: u.noLeads,
        active: u.active,
        tierNames: Array.from({ length: 5 }, (_, t) => tierName(u, t)),
        mine: tierIn(a, u.id),
        lead: lead ? { id: lead.personId, name: name(lead.personId) } : null,
        seats,
        unseated: u.noLeads ? byTier(TIER.ASSISTANT_LEAD) : [],
        members: byTier(TIER.MEMBER),
        apprentices: byTier(TIER.APPRENTICE),
        can: {
          appoint: canAppointLead(a, u),
          configure: canConfigureUnits(a) && !u.noLeads && (!u.secret || isDirector(a)),
          toggle: isDirector(a) && u.secret,
          move: movable.length > 0,
        },
        movable,
        moveTiers: tiers.filter((t) => t === 0 || canChangeTier(a, u, 0, t)),
      };
    });
  return { units };
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const f = await request.formData();
  const org = await loadOrg(d);
  const unit = org.units.find((u) => u.id === str(f, "unitId"));
  if (!unit || !canSeeUnit(a, unit)) return refuse("Unknown unit.", 404);
  const intent = str(f, "intent");

  if (intent === "makeLead") {
    if (!canAppointLead(a, unit)) return refuse("Only staff appoint Leads.", 403);
    const personId = str(f, "personId");
    const r = appointLead({ unit, memberships: org.memberships, personId });
    if (!r.ok) return refuse(r.reason);
    const old = leadOf(org.memberships, unit.id);
    await runBatch(d, [
      ...membershipWrites(d, r.writes),
      d.insert(schema.auditLog).values({
        actorId: a.id,
        action: "lead_appointed",
        subjectType: "unit",
        subjectId: unit.id,
        detail: { personId, previousLeadId: old?.personId ?? null },
      }),
    ]);
    return done("New Lead appointed.");
  }

  if (intent === "move") {
    const personId = str(f, "personId");
    const person = org.people.find((p) => p.id === personId && p.active && !p.staffRole && !p.coachTeam);
    if (!person) return refuse("Choose a crew member.");
    const toTier = Number(str(f, "tier"));
    const seatId = str(f, "seatId") || null;
    const from = org.memberships.find((m) => m.personId === personId && m.unitId === unit.id)?.tier ?? 0;
    if (!canChangeTier(a, unit, from, toTier)) return refuse("You can’t make that change.", 403);
    const c = checkTierChange({ unit, seats: org.seats, memberships: org.memberships, personId, toTier, seatId });
    if (!c.ok) return refuse(c.reason);
    await runBatch(d, [
      ...membershipWrites(d, [{ personId, unitId: unit.id, tier: toTier, seatId }]),
      d.insert(schema.auditLog).values({
        actorId: a.id,
        action: "tier_changed",
        subjectType: "person",
        subjectId: personId,
        detail: { unitId: unit.id, from, to: toTier, seatId },
      }),
    ]);
    return done(`${person.name}: ${tierName(unit, toTier)} in ${unit.short}.`);
  }

  if (intent === "seats") {
    if (!canConfigureUnits(a) || (unit.secret && !isDirector(a))) return refuse("Only staff change seats.", 403);
    const count = str(f, "count") === "2" ? 2 : 1;
    const r = planSeatCount({
      unit,
      seats: org.seats,
      memberships: org.memberships,
      count,
      names: [str(f, "name1", 24), str(f, "name2", 24)],
      newSeatId: `${unit.id}-${crypto.randomUUID().slice(0, 8)}`,
    });
    if (!r.ok) return refuse(r.reason);
    await runBatch(d, [
      ...r.upsert.map((s) =>
        d.insert(schema.seats).values(s).onConflictDoUpdate({ target: schema.seats.id, set: { name: s.name, sort: s.sort } }),
      ),
      ...membershipWrites(d, r.moves),
      ...r.remove.map((id) => d.delete(schema.seats).where(eq(schema.seats.id, id))),
      d.insert(schema.auditLog).values({
        actorId: a.id,
        action: "seats_changed",
        subjectType: "unit",
        subjectId: unit.id,
        detail: { count, names: r.upsert.map((s) => s.name) },
      }),
    ]);
    return done("Seats saved.");
  }

  if (intent === "toggle") {
    if (!isDirector(a) || !unit.secret) return refuse("Director only.", 403);
    await d.update(schema.units).set({ active: !unit.active }).where(eq(schema.units.id, unit.id));
    await audit(d, { actorId: a.id, action: unit.active ? "unit_dormant" : "unit_active", subjectType: "unit", subjectId: unit.id });
    return done(unit.active ? `${unit.short} is now dormant.` : `${unit.short} is active.`);
  }

  return refuse("Unknown action.");
}

type U = Route.ComponentProps["loaderData"]["units"][number];

function People({ list }: { list: { id: string; name: string }[] }) {
  return list.length ? <>{list.map((p) => p.name).join(", ")}</> : <span className="muted">Nobody yet</span>;
}

function UnitCard({ u }: { u: U }) {
  const busy = useNavigation().state !== "idle";
  const hidden = (k: string) => (
    <>
      <input type="hidden" name="unitId" value={u.id} />
      <input type="hidden" name="intent" value={k} />
    </>
  );
  return (
    <section className={`card unit${u.secret ? " secret" : ""}`} style={{ ["--u" as string]: u.secret ? "#f2c14e" : u.color }} aria-labelledby={`u-${u.id}`}>
      <h2 id={`u-${u.id}`} className="uc">
        {u.name}
        {u.secret && <span className="chip"> invite only</span>}
        {!u.active && <span className="chip"> dormant</span>}
      </h2>
      {!u.noLeads && (
        <div className="row">
          <span className="tier grow">{u.tierNames[4]}</span>
          <span>{u.lead?.name ?? <span className="muted">Open</span>}</span>
        </div>
      )}
      {u.noLeads && (
        <div className="row">
          <span className="tier grow">{u.tierNames[4]}</span>
          <span>The Director</span>
        </div>
      )}
      {u.seats.map((s) => (
        <div className="row" key={s.id}>
          <span className="tier grow">{u.tierNames[3]}{s.name ? `, ${s.name}` : ""}</span>
          <span>{s.holder?.name ?? <span className="muted">Open</span>}</span>
          {s.holder && u.can.appoint && (
            <Form method="post">
              {hidden("makeLead")}
              <input type="hidden" name="personId" value={s.holder.id} />
              <button type="submit" disabled={busy}>Make Lead</button>
            </Form>
          )}
        </div>
      ))}
      {u.noLeads && (
        <div className="row"><span className="tier grow">{u.tierNames[3]}</span><span><People list={u.unseated} /></span></div>
      )}
      <div className="row"><span className="tier grow">{u.tierNames[2]}</span><span><People list={u.members} /></span></div>
      <div className="row"><span className="tier grow">{u.tierNames[1]}</span><span><People list={u.apprentices} /></span></div>

      {u.can.move && (
        <details>
          <summary>Add or move someone</summary>
          <Form method="post" className="inline">
            {hidden("move")}
            <label>Person
              <select name="personId" required>
                {u.movable.map((p) => <option key={p.id} value={p.id}>{p.name} ({u.tierNames[p.tier]})</option>)}
              </select>
            </label>
            <label>Tier
              <select name="tier">
                {u.moveTiers.map((t) => <option key={t} value={t}>{t === 0 ? "Remove from unit" : u.tierNames[t]}</option>)}
              </select>
            </label>
            {!u.noLeads && u.seats.length > 0 && u.moveTiers.includes(3) && (
              <label>Seat (Assistant Leads)
                <select name="seatId">
                  <option value="">None</option>
                  {u.seats.map((s, i) => <option key={s.id} value={s.id}>{s.name || `Seat ${i + 1}`}</option>)}
                </select>
              </label>
            )}
            <button type="submit" disabled={busy}>Save</button>
          </Form>
        </details>
      )}
      {u.can.configure && (
        <details>
          <summary>Assistant Lead seats</summary>
          <Form method="post" className="inline">
            {hidden("seats")}
            <label>Seats
              <select name="count" defaultValue={String(u.seats.length || 1)}>
                <option value="1">One</option>
                <option value="2">Two</option>
              </select>
            </label>
            <label>First seat name<input name="name1" defaultValue={u.seats[0]?.name} maxLength={24} /></label>
            <label>Second seat name<input name="name2" defaultValue={u.seats[1]?.name} maxLength={24} /></label>
            <button type="submit" disabled={busy}>Save seats</button>
          </Form>
          <p className="small muted">Names show only when a unit has two seats.</p>
        </details>
      )}
      {u.can.toggle && (
        <Form method="post">
          {hidden("toggle")}
          <button type="submit" disabled={busy}>{u.active ? "Make dormant" : "Make active"}</button>
        </Form>
      )}
    </section>
  );
}

export default function Units({ loaderData }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  return (
    <>
      <h1>Units</h1>
      {r && <p className={`notice${r.ok ? " ok" : ""}`} role="status">{r.ok ? r.message : r.reason}</p>}
      <div className="stack">
        {loaderData.units.map((u) => <UnitCard key={u.id} u={u} />)}
      </div>
    </>
  );
}
