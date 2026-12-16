#!/usr/bin/env node
// Runs a `cf d1` command against Crew Hub's database, using the ID in
// cloudflare.config.ts so it is written in one place.
//   node scripts/d1.mjs migrate [--local]
//   node scripts/d1.mjs seed-demo          (local only)
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
const id = config.match(/DATABASE_ID = "([^"]+)"/)?.[1];
if (!id) throw new Error("DATABASE_ID not found in cloudflare.config.ts");

const [cmd, ...rest] = process.argv.slice(2);
const local = rest.includes("--local") || cmd === "seed-demo";
const PLACEHOLDER = "00000000-0000-4000-8000-000000000000";
if (!local && id === PLACEHOLDER) {
  console.error("Set DATABASE_ID in cloudflare.config.ts first (from `npx cf d1 create crew-hub`).");
  process.exit(1);
}

const args =
  cmd === "migrate"
    ? ["d1", "migrations", "apply", id, "--dir", "drizzle", ...rest]
    : cmd === "seed-demo"
      ? ["d1", "raw", id, "--local", `--sql=${readFileSync(new URL("./demo-seed.sql", import.meta.url), "utf8")}`]
      : null;
if (!args) {
  console.error("Usage: node scripts/d1.mjs migrate [--local] | seed-demo");
  process.exit(1);
}
const r = spawnSync("npx", ["cf", ...args], { stdio: "inherit" });
process.exit(r.status ?? 1);
