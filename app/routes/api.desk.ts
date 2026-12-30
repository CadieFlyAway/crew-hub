import { cloudflareContext } from "~/context";
import { db } from "~/lib/data.server";
import { crewSnapshot, deskActor } from "~/lib/desk.server";
import type { Route } from "./+types/api.desk";

/** Read-only feed for The Athenaeum desktop app, signed in by the computer's key. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const d = db(context.get(cloudflareContext).env);
  const headers = { "Cache-Control": "no-store" };
  const a = await deskActor(d, request);
  if (!a) return Response.json({ error: "not_connected" }, { status: 401, headers });
  return Response.json(await crewSnapshot(d, a), { headers });
}
