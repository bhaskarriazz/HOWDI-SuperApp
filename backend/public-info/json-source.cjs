'use strict';
const crypto=require('node:crypto');
const fault=(status,code,message,retryAfter)=>Object.assign(new Error(message),{status,code,retryAfter});
// Fixed upstreams only. No caller URL/header/token/cookie may enter this transport.
function createJsonSource({base,fetchFn=fetch,ttl=300000,minGap=0,maxCalls=60,windowMs=900000,now=Date.now,timeout=6500}){
 const cache=new Map(),inflight=new Map();let calls=[],last=-Infinity,cooldown=0;
 return async function read(path,params={},cacheTTL=ttl){
  const url=new URL(path,base);if(url.origin!==new URL(base).origin)throw fault(400,'INVALID_SOURCE','Invalid provider path.');for(const [k,v]of Object.entries(params))if(v!==undefined&&v!=='')url.searchParams.set(k,v);
  const key=crypto.createHash('sha256').update(url.href).digest('hex'),time=now(),prior=cache.get(key);
  if(prior&&time-prior.at<cacheTTL)return{...prior.result,cached:true};if(inflight.has(key))return inflight.get(key);
  calls=calls.filter(t=>time-t<windowMs);
  if(time<cooldown||time-last<minGap||calls.length>=maxCalls)throw fault(429,'PROVIDER_RATE_LIMIT','The source is busy. Retry after the displayed delay.',Math.ceil(Math.max(cooldown-time,minGap-(time-last),calls.length>=maxCalls?windowMs-(time-calls[0]):0)/1000));
  calls.push(time);last=time;
  const promise=Promise.resolve().then(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);try{
   const res=await fetchFn(url.href,{headers:{Accept:'application/json'},redirect:'error',signal:controller.signal,credentials:'omit'});
   if(res.status===429){const n=Number(res.headers.get('retry-after'));const delay=Number.isFinite(n)&&n>0?Math.min(900,n):60;cooldown=now()+delay*1000;throw fault(429,'PROVIDER_RATE_LIMIT','The provider requested a pause before retrying.',delay)}
   if(!res.ok)throw fault(res.status===401||res.status===403?503:502,'PROVIDER_UNAVAILABLE','The information source is unavailable.',30);
   if(Number(res.headers.get('content-length'))>1500000)throw fault(502,'INVALID_PROVIDER_DATA','The source response is too large.');
   const reader=res.body?.getReader();let text;
   if(reader){const chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1500000){await reader.cancel();throw fault(502,'INVALID_PROVIDER_DATA','The source response is too large.')}chunks.push(Buffer.from(value));}text=Buffer.concat(chunks).toString('utf8');}finally{reader.releaseLock();}}
   else text=await res.text();
   let data;try{data=JSON.parse(text)}catch{throw fault(502,'INVALID_PROVIDER_DATA','The source returned an invalid response.',30)}
   const result={data,fetchedAt:new Date(now()).toISOString(),cached:false};cache.set(key,{at:now(),result});while(cache.size>128)cache.delete(cache.keys().next().value);return result;
  }catch(e){if(e.status)throw e;throw fault(503,e.name==='AbortError'?'PROVIDER_TIMEOUT':'PROVIDER_UNAVAILABLE','The source could not be reached. Retry later.',30)}finally{clearTimeout(timer);inflight.delete(key)}});inflight.set(key,promise);return promise;
 };
}
module.exports={createJsonSource,fault};
