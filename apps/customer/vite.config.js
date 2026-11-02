import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Multi-page build: the customer app (index.html), the standalone Learn & Earn page (learn-earn.html),
// and the isolated Product Studio V1.1 review harness (studio-review.html) are emitted to dist/.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        learn: fileURLToPath(new URL("./learn-earn.html", import.meta.url)),
        studioReview: fileURLToPath(new URL("./studio-review.html", import.meta.url)),
      },
    },
  },
});
