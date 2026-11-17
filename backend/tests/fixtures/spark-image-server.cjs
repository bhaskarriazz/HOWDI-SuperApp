'use strict';
// Test only. Native HOWDI authentication is not exercised by this synthetic bearer resolver.
const http=require('node:http');
const {createSparkGateway}=require('../../spark-gateway.cjs');
async function startSparkImageFixture(pool){
  const requests=[];
  const gateway=createSparkGateway({pool,env:{SPARK_PROVIDER:'gemini',SPARK_GEMINI_ENABLED:'true',SPARK_GEMINI_IMAGES:'true',GEMINI_API_KEY:'synthetic-key-never-live',SPARK_GEMINI_MODEL:'gemini-2.5-flash'},
    getSessionUserFromRequest:async req=>{const h=req.headers.authorization;return h==='Bearer synthetic-A'?{id:80801,is_active:true,account_status:'ACTIVE'}:h==='Bearer synthetic-B'?{id:80802,is_active:true,account_status:'ACTIVE'}:null;},
    getBody:async req=>{let s='';for await(const c of req)s+=c;return JSON.parse(s||'{}');},
    sendJSON:(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));},
    fetchImpl:async(_url,init)=>{const b=JSON.parse(init.body);requests.push(b);return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Synthetic photo description for the selected image."}]},"finishReason":"STOP"}]}\n\n',{headers:{'content-type':'text/event-stream'}});},
  });
  await gateway.ensureSchema();
  const server=http.createServer(async(req,res)=>{try{if(await gateway.handle(req,res,new URL(req.url,'http://local')))return;res.writeHead(404);res.end('{}');}catch{res.writeHead(500);res.end('{}');}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return{base:`http://127.0.0.1:${server.address().port}`,requests,close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
module.exports={startSparkImageFixture};
