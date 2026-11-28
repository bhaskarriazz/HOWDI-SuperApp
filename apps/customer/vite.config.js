import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Multi-page build: the customer app, standalone Learn & Earn page and isolated
// Founder role-studio review entry are all emitted to dist/.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        learn: fileURLToPath(new URL("./learn-earn.html", import.meta.url)),
        roleStudio: fileURLToPath(new URL("./founder-role-studio.html", import.meta.url)),
      },
    },
  },
});
