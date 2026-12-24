import { bindings, defineConfig, triggers } from "cf/config";

/**
 * The D1 database's ID. Replace the zeros with the ID that
 * `npx cf d1 create crew-hub` prints. Local development works with the zeros.
 * scripts/d1.mjs reads this line, so keep it on one line.
 */
export const DATABASE_ID = "00000000-0000-4000-8000-000000000000";

/**
 * The demo's own database, so the demo never touches real data. Replace with
 * the ID that `npx cf d1 create crew-hub-demo` prints.
 * scripts/d1.mjs reads this line, so keep it on one line.
 */
export const DEMO_DATABASE_ID = "00000000-0000-4000-8000-0000000000de";

/**
 * Cloudflare settings for Crew Hub. Read by the Vite plugin and the `cf` CLI.
 * Change ALLOWED_DOMAIN and DIRECTOR_EMAIL to the college's values before the
 * first deploy. Google credentials are secrets, set outside this file.
 *
 * `--mode demo` builds the public demo instead: a separate Worker with its
 * own database, made-up people, a role picker in place of Google sign-in,
 * and a nightly reset.
 */
export default defineConfig((ctx) => {
  const demo = ctx.mode === "demo";
  return {
    worker: {
      name: demo ? "crew-hub-demo" : "crew-hub",
      compatibilityDate: "2026-12-01",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint: "./workers/app.ts",
      observability: { enabled: true },
      // The demo resets itself at 3am Eastern (8:00 UTC).
      triggers: demo ? [triggers.scheduled({ schedule: "0 8 * * *" })] : [],
      env: {
        DB: demo
          ? bindings.d1({ id: DEMO_DATABASE_ID, name: "crew-hub-demo" })
          : bindings.d1({ id: DATABASE_ID, name: "crew-hub" }),
        ALLOWED_DOMAIN: bindings.text("example.edu"),
        DIRECTOR_EMAIL: bindings.text("director@example.edu"),
        // The demo has no Google sign-in, so it needs no secrets.
        ...(demo ? {} : { GOOGLE_CLIENT_ID: bindings.secret(), GOOGLE_CLIENT_SECRET: bindings.secret() }),
        // The local test sign-in. On only under `npm run dev`, and the app also
        // requires localhost, so it can never be used on the live site.
        DEV_LOGIN: bindings.text(ctx.mode === "development" ? "1" : "0"),
        // On only in the demo build. Turns off Google sign-in.
        DEMO_MODE: bindings.text(demo ? "1" : "0"),
      },
    },
  };
});
