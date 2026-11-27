import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

// Two ways to run (see README):
// - Docker (compose sets ARDEE_DOCKER=1): listen on all interfaces inside the
//   container; compose publishes the port on 127.0.0.1 only. Poll for file
//   changes, because events from a Windows/macOS bind mount don't reach Linux.
// - Node on the host: listen on 127.0.0.1 only, so the LAN can't reach it.
const inDocker = process.env.ARDEE_DOCKER === "1";
const host = inDocker ? "0.0.0.0" : "127.0.0.1";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    host,
    port: 5180,
    strictPort: true,
    watch: inDocker ? { usePolling: true, interval: 300 } : undefined,
  },
  preview: { host, port: 5180, strictPort: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
