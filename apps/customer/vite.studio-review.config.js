import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Isolated review-only Vite configuration for Product Studio V1.1 (Q-006-E1-R1).
// Exclusively used by test harness. Completely decoupled from customer production build.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      input: {
        studioReview: fileURLToPath(new URL("./studio-review.html", import.meta.url)),
        schoolReview: fileURLToPath(new URL("./school-review.html", import.meta.url)),
      },
    },
  },
});
