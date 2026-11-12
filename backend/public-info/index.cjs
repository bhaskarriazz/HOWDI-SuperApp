'use strict';
const {createMandi}=require('./mandi.cjs'),{createNews}=require('./news.cjs');
function createPublicInfo({sendJSON,mandi=createMandi(),news=createNews()}){return{async handle(req,res,url){
 const p=url.pathname,m=p.match(/^\/api\/public-info\/mandi\/(states|markets|commodities|prices|history)$/);if(!m&&p!=='/api/public-info/news')return false;
 res.setHeader('Cache-Control','no-store');if(req.method!=='GET'){sendJSON(res,405,{status:'error',code:'METHOD_NOT_ALLOWED',message:'Public information is read-only.'});return true;}
 try{const data=m?await mandi.get(m[1],Object.fromEntries(url.searchParams)):await news.search(Object.fromEntries(url.searchParams));sendJSON(res,200,{status:'success',...data});}
 catch(e){if(e.retryAfter)res.setHeader('Retry-After',String(e.retryAfter));sendJSON(res,e.status||503,{status:'error',code:e.code||'PROVIDER_UNAVAILABLE',message:e.status?e.message:'The source is unavailable.',retryAfter:e.retryAfter||null});}return true;
}};}
module.exports={createPublicInfo};
