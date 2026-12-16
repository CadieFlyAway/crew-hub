import { createContext } from "react-router";
import type { Actor } from "./lib/types";

/** Cloudflare bindings (env.DB, env vars) and the request's execution context. */
export const cloudflareContext = createContext<{ env: Env; ctx: ExecutionContext }>();

/** The signed-in person. Set by the sign-in middleware in routes/layout.tsx. */
export const actorContext = createContext<Actor>();
