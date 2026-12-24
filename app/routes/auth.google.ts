import { redirect } from "react-router";
import { cloudflareContext } from "~/context";
import { authorizationUrl, pkceChallenge, randomToken } from "~/lib/auth/google.server";
import { cookie } from "~/lib/http.server";
import type { Route } from "./+types/auth.google";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  // The public demo has no Google sign-in.
  if (env.DEMO_MODE === "1") throw redirect("/login");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw redirect("/login?error=setup");
  const state = randomToken(16);
  const verifier = randomToken(32);
  const url = authorizationUrl({
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri: new URL("/auth/google/callback", request.url).toString(),
    state,
    challenge: await pkceChallenge(verifier),
    domain: env.ALLOWED_DOMAIN,
  });
  return redirect(url, {
    headers: {
      "Set-Cookie": cookie(request, "ch_oauth", `${state}.${verifier}`, { maxAge: 600, path: "/auth" }),
    },
  });
}
