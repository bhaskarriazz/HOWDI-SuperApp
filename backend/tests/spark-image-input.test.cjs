'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSparkImage } = require('../spark-image-input.cjs');
const { createGeminiProvider } = require('../spark-gemini-provider.cjs');
const { createSparkGateway } = require('../spark-gateway.cjs');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';
const image = { mime_type:'image/png',data:png };
test('accepts canonical bounded PNG and JPEG headers, with no unknown metadata fields',()=>{
  assert.deepEqual(normalizeSparkImage({...image,source_url:'https://untrusted'}),image);
  const jpeg=Buffer.from([255,216,255,192,0,17,8,0,1,0,1,3,1,17,0,2,17,0,3,17,0,255,218,0,2,255,217]);
  assert.equal(normalizeSparkImage({mime_type:'image/jpeg',data:jpeg.toString('base64')}).mime_type,'image/jpeg');
});
test('rejects SVG, forged MIME, noncanonical base64, oversized files and pixel bombs',()=>{
  const huge=Buffer.from(png,'base64');huge.writeUInt32BE(9000,16);
  for(const input of [null,{...image,mime_type:'image/svg+xml'},{...image,mime_type:'image/jpeg'},{...image,data:png+'\n'},{...image,data:'a'.repeat(3000000)},{...image,data:huge.toString('base64')}])assert.throws(()=>normalizeSparkImage(input),e=>e.code==='IMAGE_INVALID');
});
test('photo is sent only as one inline part on the current user turn, with explicit image gate',async()=>{
  const env={SPARK_PROVIDER:'gemini',SPARK_GEMINI_ENABLED:'true',SPARK_GEMINI_IMAGES:'true',GEMINI_API_KEY:'synthetic-key',SPARK_GEMINI_MODEL:'gemini-2.5-flash'};
  let body;
  const fetchImpl=async(_url,init)=>{body=JSON.parse(init.body);return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Image description"}]},"finishReason":"STOP"}]}\n\n',{headers:{'content-type':'text/event-stream'}});};
  const p=createGeminiProvider({env,fetchImpl});
  let out='';for await(const chunk of p.stream({history:[{role:'user',content:'Old'},{role:'assistant',content:'Old answer'},{role:'user',content:'Describe'}],image}))out+=chunk;
  assert.equal(out,'Image description');assert.equal(body.contents[0].parts.length,1);
  assert.deepEqual(body.contents.at(-1).parts[1],{inlineData:{mimeType:'image/png',data:png}});
  const disabled=createGeminiProvider({env:{...env,SPARK_GEMINI_IMAGES:'false'},fetchImpl:()=>{throw Error('must not call');}});
  await assert.rejects(async()=>{for await(const _chunk of disabled.stream({history:[{role:'user',content:'Describe'}],image})){}},{code:'PROVIDER_FAILED'});
});
test('gateway refuses image in mock mode and missing sharing consent before any writes',async()=>{
  for(const env of [{},{SPARK_PROVIDER:'gemini',SPARK_GEMINI_ENABLED:'true',SPARK_GEMINI_IMAGES:'true',GEMINI_API_KEY:'synthetic-key',SPARK_GEMINI_MODEL:'gemini-2.5-flash'}]){
    let result,calls=0;
    const gateway=createSparkGateway({env,pool:{query:async()=>({rows:[{id:1,code:'SPC-AAAAAAAAAAAAAAAA'}]}),connect:()=>{throw Error('must not write');}},getSessionUserFromRequest:async()=>({id:9,is_active:true,account_status:'ACTIVE'}),getBody:async()=>({text:'Describe',image}),sendJSON:(_res,status,body)=>{result={status,body};},fetchImpl:()=>{calls++;throw Error('must not call');}});
    await gateway.handle({method:'POST'}, {},new URL('http://local/api/v8/spark/conversations/SPC-AAAAAAAAAAAAAAAA/messages'));
    assert.equal(result.status,env.SPARK_PROVIDER?400:503);assert.equal(calls,0);
  }
});
module.exports={png};
