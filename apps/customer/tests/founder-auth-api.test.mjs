import test from 'node:test';
import assert from 'node:assert/strict';
import { createFounderAuthClient, normalizeIdentifier, authApiBase, OTP_LENGTH, orderPillars, sanitizePublicUser, publicKeyRequestOptions, credentialForBackend } from '../src/v8/founder-flow/founderAuthApi.mjs';

function response(json, ok = true, status = 200) { return { ok, status, json: async () => json }; }
test('unified identifier normalization, with separate username/password and OTP paths', () => {
  assert.deepEqual(normalizeIdentifier('+91 98765 43210'), {kind:'phone',value:'9876543210',loginBody:{phone:'9876543210'}});
  assert.deepEqual(normalizeIdentifier('@Test.User'), {kind:'username',value:'test.user',loginBody:{username:'test.user'}});
  assert.deepEqual(normalizeIdentifier('Me@Example.com'), {kind:'email',value:'me@example.com',loginBody:{email:'me@example.com'}});
  assert.throws(() => normalizeIdentifier('bad@@address'));
  assert.equal(OTP_LENGTH, 4);
});
test('API base never hardcodes insecure production URL', () => {
  assert.equal(authApiBase({ hostname:'localhost',origin:'http://localhost:5173'}), 'http://127.0.0.1:5000');
  assert.equal(authApiBase({hostname:'beta.howdi.in',origin:'https://beta.howdi.in'}),'https://beta.howdi.in');
  assert.equal(authApiBase({hostname:'beta.howdi.in',origin:'https://beta.howdi.in'},'https://api-preview.howdi.in'), 'https://api-preview.howdi.in');
});
test('four-digit SMS OTP uses backend endpoints and never accepts mismatched OTP length', async () => {
  const requests=[];
  const client=createFounderAuthClient({baseUrl:'https://api-preview.howdi.in',fetchImpl:async (url,opt) => {requests.push([url,opt]);return response({status:'success',code_length:4,resend_after_seconds:60});}});
  await client.phoneCode('+91 9876543210');
  assert.match(requests[0][0], /\/api\/auth\/otp\/request$/);
  assert.deepEqual(JSON.parse(requests[0][1].body),{phone:'9876543210',channel:'sms'});
  assert.equal(requests[0][1].credentials,'same-origin');
  const bad=createFounderAuthClient({baseUrl:'https://api-preview.howdi.in',fetchImpl:async () => response({status:'success',code_length:6})});
  await assert.rejects(()=>bad.startSignup('9876543210'),error=>error.code==='OTP_LENGTH_MISMATCH');
});
test('password, Google, email, signup and username map to existing routes',async()=>{
  const calls=[];
  const client=createFounderAuthClient({baseUrl:'https://api-preview.howdi.in',fetchImpl:async (url,opt)=>{calls.push([url,opt]);return response({status:'success',token:'fixture',user:{public_username:'demo'}})}});
  await client.login('@demo','some-secret');
  await client.emailCode('a@example.com');
  await client.verifyEmail('a@example.com','1234','Demo');
  await client.startSignup('9876543210');
  await client.verifySignup('token','1234');
  await client.completeSignup('token','Demo','Secret1234');
  await client.setUsername('session','demo');
  assert.deepEqual(calls.map(x=>x[0].split('https://api-preview.howdi.in')[1]),['/api/auth/login','/api/auth/email/verify-request','/api/auth/email/verify','/api/auth/signup/start','/api/auth/signup/verify','/api/auth/signup/complete','/api/auth/username']);
  assert.equal(client.googleUrl(),'https://api-preview.howdi.in/api/auth/google/start');
  assert.equal(calls.at(-1)[1].headers.Authorization,'Bearer session');
});
test('passkey capabilities and ceremony use real supported paths',async()=>{
  const calls=[];
  const client=createFounderAuthClient({baseUrl:'https://api-preview.howdi.in',fetchImpl:async (url,opt)=>{calls.push(url);if(url.endsWith('/capabilities'))return response({available:true});if(url.endsWith('/authenticate/options'))return response({options:{challenge:'AQID',allowCredentials:[]},ceremony:'opaque-ceremony'});return response({status:'success',token:'auth',user:{name:'Demo'}})}});
  await client.passkeyCapabilities();
  assert.match(calls[0],/\/api\/auth\/passkeys\/capabilities$/);
  const publicKey=publicKeyRequestOptions({challenge:'AQID',allowCredentials:[{id:'BAUG',type:'public-key'}]});
  assert.deepEqual([...publicKey.challenge],[1,2,3]);assert.deepEqual([...publicKey.allowCredentials[0].id],[4,5,6]);
  const previous=globalThis.isSecureContext;
  Object.defineProperty(globalThis,'isSecureContext',{value:true,configurable:true});
  try{
    const cred={id:'c',type:'public-key',toJSON:()=>({id:'c',type:'public-key',response:{}})};
    const result=await client.passkeyLogin({credentials:{get:async({publicKey})=>{assert.deepEqual([...publicKey.challenge],[1,2,3]);return cred;}},parseOptions:null});
    assert.equal(result.token,'auth');assert.deepEqual(calls.slice(1).map(x=>x.split('https://api-preview.howdi.in')[1]),['/api/auth/passkeys/authenticate/options','/api/auth/passkeys/authenticate/verify']);
    assert.deepEqual(credentialForBackend(cred).id,'c');
  }finally{if(previous===undefined)delete globalThis.isSecureContext;else Object.defineProperty(globalThis,'isSecureContext',{value:previous,configurable:true});}
});
test('no internal IDs exposed in sanitized public account view and pillar order remains stable',()=>{
  const user=sanitizePublicUser({id:123,identity_uuid:'secret',howdi_id:'HWD-M-0000001',full_name:'Demo',public_username:'demo',email:'demo@example.com'});
  assert.equal(user.id,undefined);assert.equal(user.identity_uuid,undefined);assert.equal(user.howdi_id,undefined);
  assert.deepEqual(orderPillars(['Work','Connect']),['Connect','Work','Shop','Spark','Move','Learn']);
});
test('phone capabilities and account preferences use authenticated existing HOWDI contracts',async()=>{
  const calls=[];
  const client=createFounderAuthClient({baseUrl:'https://beta.howdi.in',fetchImpl:async(url,opt)=>{
    calls.push([url,opt]);
    if(url.endsWith('/phone-otp/capabilities'))return response({status:'success',available:false,delivery:'not_connected',code_length:4});
    if(opt.method==='GET')return response({status:'success',configured:true,preferences:{selected_pillars:['Connect'],aura:'blue',nickname:'Ask HOWDI'}});
    return response({status:'success',configured:true,preferences:{selected_pillars:['Connect','Spark'],aura:'violet',nickname:'Companion'}});
  }});
  const caps=await client.phoneCapabilities();assert.equal(caps.available,false);assert.equal(caps.delivery,'not_connected');
  const read=await client.getHomePreferences('session-A');assert.equal(read.preferences.nickname,'Ask HOWDI');
  const write=await client.saveHomePreferences('session-A',{selectedPillars:['Connect','Spark'],aura:'violet',nickname:'Companion'});
  assert.equal(write.preferences.aura,'violet');
  assert.deepEqual(calls.map(([url,opt])=>[url.split('https://beta.howdi.in')[1],opt.method,opt.headers.Authorization]),[
    ['/api/auth/phone-otp/capabilities','GET',undefined],
    ['/api/customer/home-preferences','GET','Bearer session-A'],
    ['/api/customer/home-preferences','PUT','Bearer session-A'],
  ]);
  assert.deepEqual(JSON.parse(calls[2][1].body),{selectedPillars:['Connect','Spark'],aura:'violet',nickname:'Companion'});
});
test('server API errors are preserved, without fake success',async()=>{
  const client=createFounderAuthClient({baseUrl:'https://api-preview.howdi.in',fetchImpl:async()=>response({status:'error',code:'INVALID_CODE',message:'Incorrect code'},false,400)});
  await assert.rejects(()=>client.verifyPhone('9876543210','1234'),error=>error.code==='INVALID_CODE'&&error.status===400);
});
