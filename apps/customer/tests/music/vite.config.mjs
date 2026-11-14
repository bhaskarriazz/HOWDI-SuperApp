import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import {createRequire} from 'node:module';import path from 'node:path';
const patched=createRequire(import.meta.url)('../../../../backend/tests/music-owner-patches.cjs')();
export default defineConfig({root:process.cwd(),publicDir:path.resolve('apps/customer/public'),plugins:[{name:'cw2-test-only-music-registration',enforce:'pre',load:id=>patched[id]||null},react()],server:{host:'127.0.0.1',port:5223,strictPort:true,proxy:{'/api/public-info':{target:'http://127.0.0.1:5243',changeOrigin:true}}}});
