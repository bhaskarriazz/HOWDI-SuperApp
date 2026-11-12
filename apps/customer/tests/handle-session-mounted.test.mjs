import assert from 'node:assert/strict';
import { installDom, find, dispatch } from './lib/mini-dom.mjs';
const { document } = installDom();
document.querySelectorAll = () => [];
const values=new Map([['howdiSessionToken','account-a-session']]);
globalThis.localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
let patches=0;
globalThis.fetch=async(_url,options={})=>{if(options.method==='PATCH'){patches++;return {status:200,ok:true,json:async()=>({status:'success'})};}return {status:404,ok:false,json:async()=>({})};};
const React=await import('react');
const {createRoot}=await import('react-dom/client');
const {loadModule}=await import('./lib/load-jsx.mjs');
const {HandleStep}=await loadModule('./src/components/HowdiOnboardingV2.jsx');
let continued=0;
const el=document.createElement('div');document.body.appendChild(el);let root=createRoot(el);
await React.act(async()=>root.render(React.createElement(HandleStep,{apiBase:'',user:{public_username:'preview_a'},onNext:()=>continued++})));
const form=find(el,n=>n.tagName==='FORM');
const input=find(el,n=>n.id==='onb-h');input.type='text';
// The minimal DOM does not implement the browser input-value tracker; drive the
// mounted input's React change handler, then submit through the form.
const inputProps=input[Object.keys(input).find(k=>k.startsWith('__reactProps'))];
await React.act(async()=>{inputProps.onChange({target:{value:'preview_changed'}});});
await React.act(async()=>{await new Promise(r=>setTimeout(r,360));});
await React.act(async()=>dispatch(el,form,'submit'));
assert.equal(continued,1,'positive control: current session completes its saved handle');
assert.equal(patches,1,'positive control: current session dispatches its handle PATCH');
values.set('howdiSessionToken','account-b-session');
await React.act(async()=>dispatch(el,form,'submit'));
assert.equal(continued,1,'retained A form cannot complete after B signs in');
assert.equal(patches,1,'retained A form dispatches zero extra PATCH after B signs in');
await React.act(async()=>root.unmount());
root=createRoot(el);
await React.act(async()=>root.render(React.createElement(HandleStep,{apiBase:'',user:{public_username:'preview_b'},isCurrent:()=>{throw Error('invalid boundary')},onNext:()=>continued++})));
await React.act(async()=>dispatch(el,find(el,n=>n.tagName==='FORM'),'submit'));
assert.equal(continued,1,'throwing session validator fails closed');
await React.act(async()=>root.unmount());
console.log('PASS handle current-session positive control, retained-session and throwing-validator fences');

const MoveHandleSetup=(await loadModule('./src/components/MoveHandleSetup.jsx')).default;
let live=true, savedUser=null, serverHandle='', order=[];
globalThis.fetch=async(url,options={})=>{
  if(options.method==='PATCH'){serverHandle=JSON.parse(options.body).publicUsername;order.push('save');return {ok:true,status:200,json:async()=>({status:'success'})};}
  if(url.endsWith('/bootstrap')){order.push('readback');return {ok:true,status:200,json:async()=>({profile:{public_username:serverHandle}})};}
  if(url.endsWith('/config')){order.push('gate');return {ok:true,status:200,json:async()=>({preview:true,production_gate:'CLOSED'})};}
  return {ok:false,status:404,json:async()=>({})};
};
root=createRoot(el);
await React.act(async()=>root.render(React.createElement(MoveHandleSetup,{apiBase:'',user:{name:'Preview',public_username:'stale_cached_handle'},isCurrent:()=>live,onSaved:u=>{savedUser=u;}})));
let field=find(document.body,n=>n.id==='onb-h');
assert.equal(field.value,'','server NEED_HANDLE overrides cached local handle');
await React.act(async()=>field[Object.keys(field).find(k=>k.startsWith('__reactProps'))].onChange({target:{value:'preview_return'}}));
await React.act(async()=>new Promise(r=>setTimeout(r,360)));
await React.act(async()=>dispatch(document.body,find(document.body,n=>n.tagName==='FORM'),'submit'));
assert.deepEqual(order,['save','readback','gate'],'return waits for persisted handle and protected Move gate');
assert.equal(savedUser.public_username,'preview_return');
await React.act(async()=>root.unmount());

let release,returned=0;order=[];serverHandle='';live=true;
globalThis.fetch=async(url,options={})=>{
  if(options.method==='PATCH'){serverHandle=JSON.parse(options.body).publicUsername;return {ok:true,status:200,json:async()=>({status:'success'})};}
  if(url.endsWith('/bootstrap'))return new Promise(r=>{release=()=>r({ok:true,status:200,json:async()=>({profile:{public_username:serverHandle}})});});
  if(url.endsWith('/config')){order.push('gate');return {ok:true,status:200,json:async()=>({preview:true,production_gate:'CLOSED'})};}
  return {ok:false,status:404,json:async()=>({})};
};
root=createRoot(el);
await React.act(async()=>root.render(React.createElement(MoveHandleSetup,{apiBase:'',user:{name:'Preview'},isCurrent:()=>live,onSaved:()=>returned++})));
field=find(document.body,n=>n.id==='onb-h');
await React.act(async()=>field[Object.keys(field).find(k=>k.startsWith('__reactProps'))].onChange({target:{value:'preview_delayed'}}));
await React.act(async()=>new Promise(r=>setTimeout(r,360)));
await React.act(async()=>dispatch(document.body,find(document.body,n=>n.tagName==='FORM'),'submit'));
assert.equal(typeof release,'function');
live=false;await React.act(async()=>root.unmount());
await React.act(async()=>{release();await Promise.resolve();});
assert.equal(returned,0,'late confirmation never resumes a revoked or unmounted session');
assert.deepEqual(order,[],'revoked confirmation sends no later Move request');
console.log('PASS Move username save/readback/return gate, stale local handle, revoked late confirmation');
