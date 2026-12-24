import { redirect } from "react-router";
import { cloudflareContext } from "~/context";
import { checkClaims, exchangeCode } from "~/lib/auth/google.server";
import { personForEmail, startSession } from "~/lib/auth/session.server";
import { cookie, readCookie } from "~/lib/http.server";
import type { Route } from "./+types/auth.google.callback";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  // The public demo has no Google sign-in.
  if (env.DEMO_MODE === "1") throw redirect("/login");
  const url = new URL(request.url);
  const clear = cookie(request, "ch_oauth", "", { maxAge: 0, path: "/auth" });
  const fail = (code: string) => redirect(`/login?error=${code}`, { headers: { "Set-Cookie": clear } });

  const [state, verifier] = (readCookie(request, "ch_oauth") ?? "").split(".");
  const code = url.searchParams.get("code");
  if (!state || !verifier || !code || url.searchParams.get("state") !== state) return fail("expired");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return fail("setup");

  let claims;
  try {
    claims = await exchangeCode({
      code,
      verifier,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: new URL("/auth/google/callback", request.url).toString(),
    });
  } catch {
    return fail("google");
  }
  const problem = checkClaims(claims, {
    clientId: env.GOOGLE_CLIENT_ID,
    domain: env.ALLOWED_DOMAIN,
    nowSec: Math.floor(Date.now() / 1000),
  });
  if (problem) return fail(problem === "domain" ? "domain" : "google");

  const person = await personForEmail(env, claims.email, claims.name ?? "");
  if (!person) return fail("unknown");

  const headers = new Headers();
  headers.append("Set-Cookie", clear);
  headers.append("Set-Cookie", await startSession(env, request, person.id));
  return redirect("/", { headers });
}
