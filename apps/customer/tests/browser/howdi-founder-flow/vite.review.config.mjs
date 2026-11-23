import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const fixtureDirectory = dirname(fileURLToPath(import.meta.url));
const customerRoot = resolve(fixtureDirectory, "../../../");

export default defineConfig({
  root: customerRoot,
  plugins: [react()],
  build: {
    outDir: join(tmpdir(), "howdi-cw2-founder-fixture-build"),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(customerRoot, "tests/browser/howdi-founder-flow/index.html"),
    },
  },
});
