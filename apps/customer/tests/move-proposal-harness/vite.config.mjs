import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({ root: here, plugins: [react()], base: "./", server: { fs: { allow: [fileURLToPath(new URL("../..", import.meta.url))] } }, build: { outDir: process.env.MOVE_PROPOSAL_OUT, emptyOutDir: true } });
