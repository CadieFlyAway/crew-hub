import { createRequestHandler, RouterContextProvider } from "react-router";
import { cloudflareContext } from "../app/context";
import { db } from "../app/lib/data.server";
import { isDemo, resetDemo } from "../app/lib/demo.server";

const handler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env, ctx) {
    const context = new RouterContextProvider();
    context.set(cloudflareContext, { env, ctx });
    return handler(request, context);
  },
  /** The demo's nightly reset. The real app has no schedule. */
  async scheduled(_event, env, ctx) {
    if (isDemo(env)) ctx.waitUntil(resetDemo(db(env)));
  },
} satisfies ExportedHandler<Env>;
