'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { verifyLiveGemini } = require('./spark-gemini-live.cjs');
const env = { SPARK_RUN_LIVE_VERIFICATION:'1', SPARK_LIVE_PREVIEW_APPROVED:'true', SPARK_LIVE_PREVIEW_LABEL:'synthetic-approved-preview', NODE_ENV:'test', MONEY_DISABLED:'true', HOWDI_PREVIEW_SANDBOX:'1', SPARK_PROVIDER:'gemini', SPARK_GEMINI_ENABLED:'true', GEMINI_API_KEY:'synthetic-key-never-live', SPARK_GEMINI_MODEL:'gemini-2.5-flash' };
test('live smoke makes no network call without every preview authorization/configuration gate', async () => {
  let calls=0;const fetchImpl=()=>{calls++;throw Error('must not call');};
  for(const patch of [{SPARK_RUN_LIVE_VERIFICATION:undefined},{SPARK_LIVE_PREVIEW_APPROVED:'false'},{NODE_ENV:'production'},{MONEY_DISABLED:'false'},{HOWDI_PREVIEW_SANDBOX:'0'},{SPARK_LIVE_PREVIEW_LABEL:''},{GEMINI_API_KEY:''},{SPARK_GEMINI_MODEL:''}]) await assert.rejects(verifyLiveGemini({env:{...env,...patch},fetchImpl}));
  assert.equal(calls,0);
});
test('live smoke reports exact configured model and response without claiming database or native auth proof', async () => {
  const fetchImpl=async()=>new Response('data: {"candidates":[{"content":{"parts":[{"text":"HOWDI_PREVIEW_OK"}]},"finishReason":"STOP"}]}\n\n',{headers:{'content-type':'text/event-stream'}});
  const result=await verifyLiveGemini({env,fetchImpl});assert.equal(result.model,env.SPARK_GEMINI_MODEL);assert.equal(result.response,'HOWDI_PREVIEW_OK');assert.equal(result.passed,true);assert.equal(result.native_auth_or_db_acceptance,false);
});
test('unexpected provider echo of a key is redacted before reporting', async () => {
  const fetchImpl=async()=>new Response('data: '+JSON.stringify({candidates:[{content:{parts:[{text:env.GEMINI_API_KEY}]},finishReason:'STOP'}]})+'\n\n',{headers:{'content-type':'text/event-stream'}});
  const result=await verifyLiveGemini({env,fetchImpl});assert.equal(result.response,'[REDACTED]');assert.equal(result.passed,false);
});
