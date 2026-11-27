import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

// Runs inside the `ardee-prototype` container. The container listens on all
// interfaces, but compose publishes the port on 127.0.0.1 only, so nothing on
// the LAN can reach it. Polling is needed because the source is a Windows
// bind mount, where file-change events don't reach the container.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    host: "0.0.0.0",
    port: 5180,
    strictPort: true,
    watch: { usePolling: true, interval: 300 },
  },
  preview: { host: "0.0.0.0", port: 5180, strictPort: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
