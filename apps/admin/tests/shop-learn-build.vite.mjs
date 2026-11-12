// Builds the existing Admin application with the exact delivered integration patch
// in memory, keeping all protected working files unchanged.
import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import {createRequire} from 'node:module';import path from 'node:path';
const require=createRequire(import.meta.url),patched=require('../../../backend/tests/shop-learn-protected-fixture.cjs')();
export default defineConfig({root:path.resolve('apps/admin'),base:'./',plugins:[{name:'cw2-test-only-owner-patches',enforce:'pre',load(id){return patched[id] || null;}},react()],build:{outDir:process.env.CW2_ADMIN_PATCHED_DIST || '/tmp/cw2-admin-patched-dist',emptyOutDir:true,chunkSizeWarningLimit:1200}});
