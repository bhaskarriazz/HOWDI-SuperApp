// Exact owner patches transformed in memory; protected source remains untouched.
import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import path from 'node:path';import {createRequire} from 'node:module';
const patched=createRequire(import.meta.url)('../../../../backend/tests/music-owner-patches.cjs')();
export default defineConfig({root:path.resolve('apps/customer'),base:'./',plugins:[{name:'music-owner-integration-preview',enforce:'pre',load:id=>patched[id]||null},react()],build:{outDir:process.env.CW2_MUSIC_DIST || '/tmp/howdi-music-customer-preview',emptyOutDir:true,chunkSizeWarningLimit:1200}});
