import { defineConfig } from "vitest/config";

// Tests cover the pure rules in app/lib, so they skip the Cloudflare build setup.
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"] },
});
