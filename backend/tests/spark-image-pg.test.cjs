'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {Pool}=require('pg');
const {createSparkGateway}=require('../spark-gateway.cjs');
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';
test('image understanding persists question/answer but never original image in PostgreSQL',{skip:!process.env.PHASE3_PG_URL},async()=>{
  const u=new URL(process.env.PHASE3_PG_URL);assert.match(u.pathname,/^\/howdi_cw2_[a-z0-9_]+$/);assert.ok(['localhost','127.0.0.1'].includes(u.hostname));
  const pool=new Pool({connectionString:u.toString()});let sent,requests=0;
  const gateway=createSparkGateway({pool,env:{SPARK_PROVIDER:'gemini',SPARK_GEMINI_ENABLED:'true',SPARK_GEMINI_IMAGES:'true',GEMINI_API_KEY:'synthetic-key',SPARK_GEMINI_MODEL:'gemini-2.5-flash'},getSessionUserFromRequest:async()=>({id:707,is_active:true,account_status:'ACTIVE'}),getBody:async req=>{let s='';for await(const c of req)s+=c;return JSON.parse(s||'{}');},sendJSON:(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));},fetchImpl:async(_url,init)=>{requests++;sent=JSON.parse(init.body);return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Synthetic photo answer"}]},"finishReason":"STOP"}]}\n\n',{headers:{'content-type':'text/event-stream'}});}});
  await gateway.ensureSchema();
  const server=http.createServer((req,res)=>gateway.handle(req,res,new URL(req.url,'http://local')));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}/api/v8/spark`;
  const post=async(p,b)=>{const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return{status:r.status,body:await r.json()};};
  try{
    const code=(await post('/conversations',{title:'Photo'})).body.conversation.code;
    const p=`/conversations/${code}/messages`,body={text:'Describe',stream:false,image:{mime_type:'image/png',data:png}};
    assert.equal((await post(p,body)).status,400);
    assert.equal((await post(p,{...body,share_image:true,image:{...body.image,mime_type:'image/svg+xml'}})).status,400);assert.equal(requests,0);
    const r=await post(p,{...body,share_image:true});assert.equal(r.status,200);assert.equal(r.body.message.mock,false);assert.equal(requests,1);
    assert.equal(sent.contents.at(-1).parts[1].inlineData.data,png);
    const rows=(await pool.query('SELECT m.* FROM howdi_spark_messages m JOIN howdi_spark_conversations c ON c.id=m.conversation_id WHERE c.code=$1 ORDER BY seq',[code])).rows;
    assert.equal(rows.length,2);assert.match(rows[0].content,/original not stored/);assert.equal(rows[1].content,'Synthetic photo answer');
    assert.doesNotMatch(JSON.stringify(rows),/iVBOR|inlineData|mime_type|synthetic-key/);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await pool.end();}
});
