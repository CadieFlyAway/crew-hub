import { Form, useActionData, useNavigation } from "react-router";
import { asc, eq } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { db, loadOrg, runBatch } from "~/lib/data.server";
import { done, refuse, str } from "~/lib/forms.server";
import { canEditOutcomes, isCrew } from "~/lib/hours";
import { assertSameOrigin } from "~/lib/http.server";
import { canSeeUnit, isStaff } from "~/lib/permissions";
import type { Route } from "./+types/outcomes";

export const meta: Route.MetaFunction = () => [{ title: "Learning outcomes · Crew Hub" }];

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  if (!isCrew(a) && !isStaff(a)) throw new Response("Not found", { status: 404 });
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const [org, rows] = await Promise.all([
    loadOrg(d),
    d.select().from(schema.outcomes).where(eq(schema.outcomes.active, true)).orderBy(asc(schema.outcomes.sort)).all(),
  ]);
  const pick = (unitId: string | null) =>
    rows.filter((o) => o.unitId === unitId).map((o) => ({ id: o.id, name: o.name, description: o.description }));
  // Crew see their own units' goals; staff see every unit they can see.
  const units = org.units
    .filter((u) => canSeeUnit(a, u) && (isStaff(a) || a.memberships.some((m) => m.unitId === u.id)))
    .map((u) => ({ id: u.id, name: u.name, color: u.secret ? "#f2c14e" : u.color, canEdit: canEditOutcomes(a, u), goals: pick(u.id) }));
  return { common: pick(null), canEditCommon: canEditOutcomes(a, null), units };
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const f = await request.formData();
  const intent = str(f, "intent");
  const org = await loadOrg(d);
  const unitFor = (id: string | null) => (id ? org.units.find((u) => u.id === id) : null);

  if (intent === "add") {
    const unitId = str(f, "unitId") || null;
    const unit = unitFor(unitId);
    if (unitId && (!unit || !canSeeUnit(a, unit))) return refuse("Unknown unit.", 404);
    if (!canEditOutcomes(a, unit ?? null)) return refuse("You can’t change these.", 403);
    const name = str(f, "name", 80);
    if (!name) return refuse("Name the goal.");
    const id = crypto.randomUUID();
    await runBatch(d, [
      d.insert(schema.outcomes).values({ id, unitId, name, description: str(f, "description", 400), sort: Date.now() % 1e9 }),
      d.insert(schema.auditLog).values({ actorId: a.id, action: "outcome_added", subjectType: "outcome", subjectId: id, detail: { unitId, name } }),
    ]);
    return done(`Added “${name}”.`);
  }

  if (intent === "edit" || intent === "retire") {
    const o = await d.select().from(schema.outcomes).where(eq(schema.outcomes.id, str(f, "id"))).get();
    if (!o) return refuse("Not found.", 404);
    const unit = unitFor(o.unitId);
    if (o.unitId && (!unit || !canSeeUnit(a, unit))) return refuse("Not found.", 404);
    if (!canEditOutcomes(a, unit ?? null)) return refuse("You can’t change these.", 403);
    const set =
      intent === "retire"
        ? { active: false }
        : { name: str(f, "name", 80) || o.name, description: str(f, "description", 400) };
    await runBatch(d, [
      d.update(schema.outcomes).set(set).where(eq(schema.outcomes.id, o.id)),
      d.insert(schema.auditLog).values({
        actorId: a.id, action: intent === "retire" ? "outcome_retired" : "outcome_edited",
        subjectType: "outcome", subjectId: o.id, detail: { unitId: o.unitId, before: { name: o.name, description: o.description }, ...set },
      }),
    ]);
    // Retired goals stay in the database so past evaluations still name them.
    return done(intent === "retire" ? "Retired." : "Saved.");
  }

  return refuse("Unknown action.");
}

type Item = { id: string; name: string; description: string };

function Outcome({ o, canEdit, busy }: { o: Item; canEdit: boolean; busy: boolean }) {
  return (
    <div className="outcome">
      <h3>{o.name}</h3>
      {o.description && <p className="muted" style={{ margin: 0 }}>{o.description}</p>}
      {canEdit && (
        <details>
          <summary>Edit</summary>
          <Form method="post" className="inline">
            <input type="hidden" name="id" value={o.id} />
            <label>Name<input name="name" defaultValue={o.name} maxLength={80} required /></label>
            <label className="grow">Description<input name="description" defaultValue={o.description} maxLength={400} /></label>
            <button type="submit" name="intent" value="edit" disabled={busy}>Save</button>
            <button type="submit" name="intent" value="retire" className="ghost" disabled={busy}>Retire</button>
          </Form>
        </details>
      )}
    </div>
  );
}

function AddForm({ unitId, busy, label }: { unitId: string; busy: boolean; label: string }) {
  return (
    <details>
      <summary>{label}</summary>
      <Form method="post" className="inline">
        <input type="hidden" name="intent" value="add" />
        <input type="hidden" name="unitId" value={unitId} />
        <label>Name<input name="name" maxLength={80} required /></label>
        <label className="grow">Description<input name="description" maxLength={400} /></label>
        <button type="submit" disabled={busy}>Add</button>
      </Form>
    </details>
  );
}

export default function Outcomes({ loaderData: d }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  return (
    <>
      <h1>Learning outcomes</h1>
      <p className="muted">What every crew at the college works toward, and what each unit teaches on top. Evaluations and training will be built on these.</p>
      {r && <p className={`notice${r.ok ? " ok" : ""}`} role="status">{r.ok ? r.message : r.reason}</p>}
      <section className="card" aria-labelledby="common">
        <h2 id="common">Common Learning Outcomes</h2>
        <p className="small muted">The college’s outcomes for every work crew.</p>
        {d.common.map((o) => <Outcome key={o.id} o={o} canEdit={d.canEditCommon} busy={busy} />)}
        {d.canEditCommon && <AddForm unitId="" busy={busy} label="Add a common outcome" />}
      </section>
      {d.units.map((u) => (
        <section key={u.id} className="card unit" style={{ ["--u" as string]: u.color }} aria-labelledby={`g-${u.id}`}>
          <h2 id={`g-${u.id}`} className="uc">{u.name}</h2>
          {u.goals.length ? u.goals.map((o) => <Outcome key={o.id} o={o} canEdit={u.canEdit} busy={busy} />) : <p className="muted">No unit goals yet.</p>}
          {u.canEdit && <AddForm unitId={u.id} busy={busy} label="Add a unit goal" />}
        </section>
      ))}
    </>
  );
}
