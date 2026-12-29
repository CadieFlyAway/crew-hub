import { defineConfig } from "vite";

// Opened from disk by Electron, so paths are relative.
export default defineConfig({ base: "./", build: { target: "chrome140", modulePreload: false } });
