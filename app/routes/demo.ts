import { redirect } from "react-router";
import { cloudflareContext } from "~/context";
import { startSession } from "~/lib/auth/session.server";
import { db } from "~/lib/data.server";
import { ensureDemo, isDemo, PERSONAS, resetDemo } from "~/lib/demo.server";
import { assertSameOrigin } from "~/lib/http.server";
import type { Route } from "./+types/demo";

/** Demo only: sign in as one of the made-up people, or reset the demo. */
export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cloudflareContext);
  if (!isDemo(env)) throw new Response("Not found", { status: 404 });
  assertSameOrigin(request);
  const f = await request.formData();
  const d = db(env);
  if (f.get("intent") === "reset") {
    await resetDemo(d);
    return redirect("/login?reset=1", { headers: { "Set-Cookie": "ch_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" } });
  }
  await ensureDemo(d);
  const persona = PERSONAS.find((p) => p.id === f.get("personId"));
  if (!persona) return redirect("/login");
  return redirect("/", { headers: { "Set-Cookie": await startSession(env, request, persona.id) } });
}

export const loader = () => {
  throw new Response("Not found", { status: 404 });
};
