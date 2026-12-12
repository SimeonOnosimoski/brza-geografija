import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** The tests import game logic through the same "@/" alias as the app. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
