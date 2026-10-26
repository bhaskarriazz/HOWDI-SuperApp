import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  // Local Admin dev server uses the same origin for API cookies/headers while
  // forwarding requests to the existing backend. Production remains same-origin.
  server: { proxy: { "/api": { target: process.env.ADMIN_API_TARGET || "http://127.0.0.1:5000", changeOrigin: false } } },
  build: { outDir: "dist", chunkSizeWarningLimit: 1200 }
});
