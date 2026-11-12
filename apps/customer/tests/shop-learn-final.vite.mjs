import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),patched=require('../../../backend/tests/shop-learn-protected-fixture.cjs')();
export default defineConfig({root:process.cwd(),plugins:[{name:'cw2-test-only-owner-patches',enforce:'pre',load(id){return patched[id] || null;}},react()],server:{host:'127.0.0.1',port:5213,strictPort:true}});
