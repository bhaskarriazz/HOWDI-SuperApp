import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
export const root=resolve(import.meta.dirname,'../../..');
const tools=process.env.CW2_TOOLS;
if(!tools)throw new Error('Set CW2_TOOLS to the isolated Vite/React/Playwright tooling directory');
export const {chromium}=await import(pathToFileURL(join(tools,'node_modules/playwright/index.mjs')));
const {createServer}=await import(pathToFileURL(join(tools,'node_modules/vite/dist/node/index.js')));
export async function fixtureServer(entry,overrides=new Map()){
 const server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},resolve:{alias:[{find:/^react-dom(\/.*)?$/,replacement:join(tools,'node_modules/react-dom')+'$1'},{find:/^react(\/.*)?$/,replacement:join(tools,'node_modules/react')+'$1'}]},esbuild:{jsx:'automatic'},plugins:[{name:'cw2-source-fixture',enforce:'pre',configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url?.startsWith('/cw2-fixture')){res.setHeader('Content-Type','text/html');res.end(`<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/${entry}"></script>`)}else next()})},load(id){return overrides.get(id)}}]});
 await server.listen();return {server,url:server.resolvedUrls.local[0]+'cw2-fixture'};
}
