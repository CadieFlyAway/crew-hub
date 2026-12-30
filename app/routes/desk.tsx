import { Form, useActionData, useNavigation } from "react-router";
import { and, desc, eq } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { db, runBatch } from "~/lib/data.server";
import { matchCode } from "~/lib/desk";
import { done, refuse, str } from "~/lib/forms.server";
import { assertSameOrigin } from "~/lib/http.server";
import { canUseDesk } from "~/lib/permissions";
import type { Route } from "./+types/desk";

export const meta: Route.MetaFunction = () => [{ title: "The Athenaeum · Crew Hub" }];

const isHash = (s: string) => /^[0-9a-f]{64}$/.test(s);

/**
 * Connects The Athenaeum. The app makes its own key and opens this page
 * with only the key's hash, so the key never passes through the browser.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  if (!canUseDesk(a)) throw new Response("Not found", { status: 404 });
  const d = db(context.get(cloudflareContext).env);
  const rows = await d.select().from(schema.deskKeys).where(eq(schema.deskKeys.personId, a.id)).orderBy(desc(schema.deskKeys.createdAt)).all();
  const asked = new URL(request.url).searchParams.get("connect") ?? "";
  return {
    asking: isHash(asked) && !rows.some((r) => r.id === asked) ? { id: asked, code: matchCode(asked) } : null,
    computers: rows.map((r) => ({
      id: r.id,
      code: matchCode(r.id),
      since: new Date(r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }),
    })),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  if (!canUseDesk(a)) return refuse("Staff only.", 403);
  const d = db(context.get(cloudflareContext).env);
  const f = await request.formData();
  const id = str(f, "id");
  if (!isHash(id)) return refuse("Open this page from The Athenaeum.");
  const log = (action: string) =>
    d.insert(schema.auditLog).values({ actorId: a.id, action, subjectType: "desk", subjectId: a.id, detail: { code: matchCode(id) } });
  const row = await d.select().from(schema.deskKeys).where(eq(schema.deskKeys.id, id)).get();
  if (str(f, "intent") === "connect") {
    if (row) return refuse("That computer is already connected.");
    await runBatch(d, [d.insert(schema.deskKeys).values({ id, personId: a.id }), log("desk_connected")]);
    return done("Connected. You can go back to The Athenaeum.");
  }
  if (str(f, "intent") === "disconnect") {
    if (row?.personId !== a.id) return refuse("That computer isn’t connected.", 404);
    await runBatch(d, [
      d.delete(schema.deskKeys).where(and(eq(schema.deskKeys.id, id), eq(schema.deskKeys.personId, a.id))),
      log("desk_disconnected"),
    ]);
    return done("Disconnected. That computer can’t read Crew Hub any more.");
  }
  return refuse("Unknown action.");
}

export default function DeskApp({ loaderData: d }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  return (
    <>
      <div className="hero">
        <h1>The Athenaeum</h1>
        <p>A desktop app that tells you what to do next. It reads Crew Hub and never changes it. Your notes stay on your computer.</p>
      </div>
      {r && <p className={`notice${r.ok ? " ok" : ""}`} role="status">{r.ok ? r.message : r.reason}</p>}
      {d.asking && (
        <section className="card">
          <h2>Connect this computer?</h2>
          <p>The Athenaeum should be showing this code right now:</p>
          <p className="num" style={{ fontSize: 42 }}>{d.asking.code}</p>
          <p className="muted">If it shows a different code, or you didn’t just press Connect in The Athenaeum, close this page. Connecting lets that computer see crew names, who’s behind on hours, and what’s waiting on you.</p>
          <Form method="post">
            <input type="hidden" name="id" value={d.asking.id} />
            <button type="submit" name="intent" value="connect" disabled={busy}>The codes match, connect</button>
          </Form>
        </section>
      )}
      <section className="card">
        <h2>Connected computers</h2>
        {d.computers.length === 0 && <p className="muted">None yet. Open The Athenaeum on your computer and press Connect.</p>}
        {d.computers.map((c) => (
          <div className="row" key={c.id}>
            <span className="grow">{c.code} <span className="muted">since {c.since}</span></span>
            <Form method="post">
              <input type="hidden" name="id" value={c.id} />
              <button type="submit" className="ghost" name="intent" value="disconnect" disabled={busy} aria-label={`Disconnect ${c.code}`}>Disconnect</button>
            </Form>
          </div>
        ))}
      </section>
    </>
  );
}
