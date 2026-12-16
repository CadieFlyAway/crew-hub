import { defineConfig } from "drizzle-kit";

// Generates SQL migrations from app/db/schema.ts into ./drizzle.
// Wrangler applies them: `npm run db:migrate:local` or `npm run db:migrate:remote`.
export default defineConfig({
  dialect: "sqlite",
  schema: "./app/db/schema.ts",
  out: "./drizzle",
});
