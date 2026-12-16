import { Form, redirect } from "react-router";
import { cloudflareContext } from "~/context";
import { getActor } from "~/lib/auth/session.server";
import { isLocalhost } from "~/lib/http.server";
import type { Route } from "./+types/login";

const ERRORS: Record<string, string> = {
  domain: "Use your college Google account.",
  unknown: "That account isn’t on the crew list yet. Ask the Director to add you.",
  expired: "The sign-in took too long. Try again.",
  google: "Google couldn’t confirm the sign-in. Try again.",
  setup: "Google sign-in isn’t set up yet. See the README.",
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  if (await getActor(env, request)) throw redirect("/");
  const code = new URL(request.url).searchParams.get("error") ?? "";
  return {
    error: ERRORS[code] ?? null,
    devLogin: env.DEV_LOGIN === "1" && isLocalhost(request),
    domain: env.ALLOWED_DOMAIN,
  };
}

export const meta: Route.MetaFunction = () => [{ title: "Sign in · Crew Hub" }];

export default function Login({ loaderData }: Route.ComponentProps) {
  const { error, devLogin, domain } = loaderData;
  return (
    <main className="narrow">
      <h1>Crew Hub</h1>
      <p className="muted">Sports information crew. Sign in with your {domain} Google account.</p>
      {error && <p className="notice">{error}</p>}
      <p>
        <a href="/auth/google">
          <button type="button">Sign in with Google</button>
        </a>
      </p>
      {devLogin && (
        <div className="card">
          <h3>Local test sign-in</h3>
          <p className="small muted">Only on localhost with DEV_LOGIN=1. Enter the email of anyone already added.</p>
          <Form method="post" action="/auth/dev" className="inline">
            <label>
              Email
              <input name="email" type="email" required id="dev-email" />
            </label>
            <button type="submit">Sign in</button>
          </Form>
        </div>
      )}
    </main>
  );
}
