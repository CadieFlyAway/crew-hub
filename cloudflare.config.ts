import { bindings, defineConfig } from "cf/config";

/**
 * The D1 database's ID. Replace the zeros with the ID that
 * `npx cf d1 create crew-hub` prints. Local development works with the zeros.
 * scripts/d1.mjs reads this line, so keep it on one line.
 */
export const DATABASE_ID = "00000000-0000-4000-8000-000000000000";

/**
 * Cloudflare settings for Crew Hub. Read by the Vite plugin and the `cf` CLI.
 * Change ALLOWED_DOMAIN and DIRECTOR_EMAIL to the college's values before the
 * first deploy. Google credentials are secrets, set outside this file.
 */
export default defineConfig((ctx) => ({
  worker: {
    name: "crew-hub",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./workers/app.ts",
    observability: { enabled: true },
    env: {
      DB: bindings.d1({ id: DATABASE_ID, name: "crew-hub" }),
      ALLOWED_DOMAIN: bindings.text("example.edu"),
      DIRECTOR_EMAIL: bindings.text("director@example.edu"),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      // The local test sign-in. On only under `npm run dev`, and the app also
      // requires localhost, so it can never be used on the live site.
      DEV_LOGIN: bindings.text(ctx.mode === "development" ? "1" : "0"),
    },
  },
}));
