import { redirect } from "react-router";
import { cloudflareContext } from "~/context";
import { endSession } from "~/lib/auth/session.server";
import { assertSameOrigin } from "~/lib/http.server";
import type { Route } from "./+types/logout";

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const { env } = context.get(cloudflareContext);
  return redirect("/login", { headers: { "Set-Cookie": await endSession(env, request) } });
}

export const loader = () => redirect("/");
