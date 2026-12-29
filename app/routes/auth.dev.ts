import { redirect } from "react-router";
import { cloudflareContext } from "~/context";
import { personForEmail, startSession } from "~/lib/auth/session.server";
import { assertSameOrigin, isLocalhost } from "~/lib/http.server";
import type { Route } from "./+types/auth.dev";

/**
 * Test sign-in for local development: sign in as any added person without
 * Google. Works only when DEV_LOGIN=1 AND the request is to localhost.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cloudflareContext);
  if (env.DEV_LOGIN !== "1" || !isLocalhost(request)) throw new Response("Not found", { status: 404 });
  assertSameOrigin(request);
  const email = String((await request.formData()).get("email") ?? "").trim();
  const person = await personForEmail(env, email, "");
  if (!person) return redirect("/login?error=unknown");
  return redirect("/", { headers: { "Set-Cookie": await startSession(env, request, person.id) } });
}

export const loader = () => {
  throw new Response("Not found", { status: 404 });
};
