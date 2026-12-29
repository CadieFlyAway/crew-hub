import { Form, Link, redirect, useActionData, useNavigation } from "react-router";
import { eq } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { db, loadOrg, runBatch } from "~/lib/data.server";
import { refuse, str } from "~/lib/forms.server";
import { assertSameOrigin } from "~/lib/http.server";
import { CLASS_YEARS, DEFAULT_TARGET } from "~/lib/hours";
import { canManagePeople, canSeeUnit, isDirector, ROLE_LABEL, roleOf } from "~/lib/permissions";
import type { Route } from "./+types/people";

export const meta: Route.MetaFunction = () => [{ title: "People · Crew Hub" }];

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  if (!canManagePeople(a)) throw new Response("Not found", { status: 404 });
  const { env } = context.get(cloudflareContext);
  const org = await loadOrg(db(env));
  const visible = org.units.filter((u) => canSeeUnit(a, u));
  return {
    domain: env.ALLOWED_DOMAIN,
    canAddStaff: isDirector(a),
    classYears: CLASS_YEARS,
    people: org.people.map((p) => {
      const ms = org.memberships.filter((m) => m.personId === p.id);
      return {
        id: p.id,
        name: p.name,
        active: p.active,
        detail: p.coachTeam ?? (p.classYear ? CLASS_YEARS[p.classYear] : ""),
        role: ROLE_LABEL[roleOf({ ...p, memberships: ms }, org.units)],
        // Only units this viewer may see, so the Order never leaks.
        units: visible
          .filter((u) => ms.some((m) => m.unitId === u.id))
          .map((u) => ({ short: u.short, color: u.secret ? "#f2c14e" : u.color })),
      };
    }),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  if (!canManagePeople(a)) return refuse("Staff only.", 403);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const f = await request.formData();
  const name = str(f, "name", 80);
  const email = str(f, "email", 120).toLowerCase();
  const kind = str(f, "kind");
  const team = str(f, "team", 60) || null;
  const classYear = Number(str(f, "classYear")) || null;
  if (!name) return refuse("Add a name.");
  if (!/^[^@\s]+@[^@\s]+$/.test(email) || !email.endsWith(`@${env.ALLOWED_DOMAIN.toLowerCase()}`))
    return refuse(`Use a ${env.ALLOWED_DOMAIN} address.`);
  if (!["crew", "coach", "assistant_director"].includes(kind)) return refuse("Choose a kind.");
  if (kind === "assistant_director" && !isDirector(a)) return refuse("Only the Director adds an Assistant Director.", 403);
  if (kind === "coach" && !team) return refuse("Add the coach’s team.");
  if (kind === "crew" && !(classYear && CLASS_YEARS[classYear])) return refuse("Choose a class year.");
  if (await d.select({ id: schema.people.id }).from(schema.people).where(eq(schema.people.email, email)).get())
    return refuse("Someone with that email is already on the list.");

  const id = crypto.randomUUID();
  await runBatch(d, [
    d.insert(schema.people).values({
      id,
      name,
      email,
      staffRole: kind === "assistant_director" ? "assistant_director" : null,
      coachTeam: kind === "coach" ? team : null,
      classYear: kind === "crew" ? classYear : null,
      hoursTarget: kind === "crew" ? DEFAULT_TARGET : null,
    }),
    d.insert(schema.auditLog).values({
      actorId: a.id,
      action: "person_added",
      subjectType: "person",
      subjectId: id,
      detail: { kind },
    }),
  ]);
  throw redirect(`/people/${id}`);
}

export default function People({ loaderData: d }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  return (
    <>
      <h1>People</h1>
      <div className="card">
        <h2>Add someone</h2>
        <p className="small muted">They can sign in with Google as soon as they’re added.</p>
        {r && !r.ok && <p className="notice" role="alert">{r.reason}</p>}
        <Form method="post" className="inline">
          <label>Name<input name="name" required maxLength={80} /></label>
          <label>Email<input name="email" type="email" required placeholder={`name@${d.domain}`} /></label>
          <label>Kind
            <select name="kind">
              <option value="crew">Crew</option>
              <option value="coach">Coach</option>
              {d.canAddStaff && <option value="assistant_director">Assistant Director</option>}
            </select>
          </label>
          <label>Class year (crew)
            <select name="classYear" defaultValue="1">
              {Object.entries(d.classYears).map(([n, label]) => <option key={n} value={n}>{label}</option>)}
            </select>
          </label>
          <label>Team (coaches)<input name="team" maxLength={60} placeholder="Women’s Soccer" /></label>
          <button type="submit" disabled={busy}>Add</button>
        </Form>
      </div>
      <div className="scroll">
      <table>
        <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Units</th></tr></thead>
        <tbody>
          {d.people.map((p) => (
            <tr key={p.id}>
              <td><Link to={`/people/${p.id}`}>{p.name}</Link>{!p.active && <span className="chip"> inactive</span>}<div className="small muted">{p.detail}</div></td>
              <td>{p.role}</td>
              <td>{p.units.map((u) => <span key={u.short} className="chip" style={{ borderColor: u.color }}>{u.short} </span>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}
