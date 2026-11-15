import path from "node:path";
import { defineConfig } from "vitest/config";

/** Tests unitaires des règles « pures » (sans navigateur ni base) : `npm test`. */
export default defineConfig({
  resolve: { alias: { "@": path.join(import.meta.dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
