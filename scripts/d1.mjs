#!/usr/bin/env node
// Runs a `cf d1` command against Crew Hub's database, using the ID in
// cloudflare.config.ts so it is written in one place.
//   node scripts/d1.mjs migrate [--local] [--demo]
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
const [cmd, ...args0] = process.argv.slice(2);
// --demo works on the demo's own database instead of the real one.
const demo = args0.includes("--demo");
const rest = args0.filter((a) => a !== "--demo");
const name = demo ? "DEMO_DATABASE_ID" : "DATABASE_ID";
const id = config.match(new RegExp(`export const ${name} = "([^"]+)"`))?.[1];
if (!id) throw new Error(`${name} not found in cloudflare.config.ts`);
const local = rest.includes("--local");
if (!local && id.startsWith("00000000-0000-4000-8000-")) {
  console.error(`Set ${name} in cloudflare.config.ts first (from \`npx cf d1 create ${demo ? "crew-hub-demo" : "crew-hub"}\`).`);
  process.exit(1);
}

const args =
  cmd === "migrate"
    ? ["d1", "migrations", "apply", id, "--dir", "drizzle", ...rest]
    : null;
if (!args) {
  console.error("Usage: node scripts/d1.mjs migrate [--local] [--demo]");
  process.exit(1);
}
const r = spawnSync("npx", ["cf", ...args], { stdio: "inherit" });
process.exit(r.status ?? 1);
