import assert from 'node:assert/strict';
import { installDom, find, serialize, dispatch } from './lib/mini-dom.mjs';
const { document } = installDom();
document.body.classList = { add() {}, remove() {} };
document.querySelector = () => null; // Harness contains no global shell header.
globalThis.location = { hash: '', pathname: '/' };
const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { loadModule } = await import('./lib/load-jsx.mjs');
const Move = (await loadModule('./src/v8/zen/move/ZenMove.jsx')).default;
const { isValidScheduleWindow } = await loadModule('./src/v8/zen/move/moveCore.jsx');
const ctx = { user: { public_username: 'synthetic_preview' }, sessionBoundary:'integration-session', authEpoch:1,
  isCurrentBoundary: () => true, isLiveInstance: () => true,
  api: async p => p.endsWith('/config') ? {preview:true,production_gate:'CLOSED',zone:'Synthetic preview',classes:[],modes:[]} :
    p === '/api/v8/rides/active' || p === '/api/v8/move/requests/active' ? {count:0,items:[],truncated:false} : {rides:[],applications:[],offers:[]},
  openArea: () => {}, getAuthHeaders: () => ({Authorization:'Bearer synthetic-test-session'}) };
for (const entry of ['M01','M02','M07','METRO01','GOODS01','CROP01','MACH01','AMB01','TRACK01']) {
  const el=document.createElement('div');document.body.appendChild(el);const root=createRoot(el);
  await React.act(async()=>{ root.render(React.createElement(Move,{ctx:{...ctx,entry}}));await new Promise(r=>setTimeout(r,0)); });
  const expected = entry === "M02" ? "M01" : entry; // Choose-ride correctly returns home without a destination.
  assert.ok(serialize(el).includes(`data-testid="${expected}"`),`${entry} real screen rendered or prerequisite guard applied`);
  if(entry==='TRACK01'){assert.ok(!el.textContent.includes('LIVE TRACKING'));assert.ok(el.textContent.includes('Synthetic internal test workflow'));assert.ok(!el.textContent.includes('Driver:'));}
  if(entry==='AMB01'){assert.ok(find(el,n=>n.getAttribute?.('href')==='tel:108'));assert.ok(!el.textContent.includes('Driver:'));}
  await React.act(async()=>root.unmount());document.body.removeChild(el);console.log('PASS mounted '+entry);
}
const requestCode = 'MVR-0123456789ABCDEF01234567';
const detailPath = `/api/v8/move/requests/${requestCode}`;
const calls = [];
const trackingCtx = { ...ctx, api: async p => {
  calls.push(p);
  if (p.endsWith('/config')) return {preview:true,production_gate:'CLOSED',zone:'Synthetic preview',classes:[],modes:[]};
  if (p === '/api/v8/rides/active') return {count:0,items:[],truncated:false};
  if (p === '/api/v8/move/requests/active') return {count:1,items:[{
    code:requestCode,kind:'synthetic_request',side:'customer',state:'requested',category:'parcel',
    detail_path:detailPath,preview:true,synthetic_preview:true,live_dispatch:false,financial_operations:false
  }],truncated:false};
  if (p === detailPath) return {request:{code:requestCode,category:'parcel',state:'requested',pickup:'Test pickup',destination:'Test destination',events:[]}};
  return {rides:[],applications:[],offers:[]};
} };
const trackEl=document.createElement('div');document.body.appendChild(trackEl);const trackRoot=createRoot(trackEl);
await React.act(async()=>{ trackRoot.render(React.createElement(Move,{ctx:{...trackingCtx,entry:'TRACK01'}}));await new Promise(r=>setTimeout(r,0)); });
assert.ok(trackEl.textContent.includes('parcel · requested'),'active summary item is rendered');
const requestButton=find(trackEl,n=>n.tagName==='BUTTON'&&n.textContent.trim()==='parcel · requested');
assert.ok(requestButton,'active request offers a resume action');
await React.act(async()=>{ dispatch(trackEl,requestButton,'click');await new Promise(r=>setTimeout(r,0)); });
assert.ok(calls.includes(detailPath),'resume fetches the exact first-party detail_path returned by the summary');
assert.ok(trackEl.textContent.includes('Test pickup'),'detail is rendered after resume');
await React.act(async()=>trackRoot.unmount());document.body.removeChild(trackEl);

const rideCode='HR-0123456789ABCDEF';
const ridePath=`/api/v8/rides/${rideCode}`;
const rideCalls=[];
const rideCtx={...ctx,api:async p=>{
  rideCalls.push(p);
  if(p.endsWith('/config'))return {preview:true,production_gate:'CLOSED',zone:'Synthetic preview',classes:[],modes:[]};
  if(p==='/api/v8/rides/active')return {count:1,items:[{code:rideCode,kind:'ride',side:'customer',state:'in_trip',vehicle_class:'Auto',detail_path:ridePath,preview:true,synthetic_preview:false,live_dispatch:false,financial_operations:false}],truncated:false};
  if(p==='/api/v8/move/requests/active')return {count:0,items:[],truncated:false};
  if(p==='/api/v8/rides')return {rides:[{code:rideCode,state:'in_trip',side:'customer',pickup:'Test pickup',destination:'Test destination',quote:{vehicle_class:'Auto'}}],applications:[],offers:[]};
  if(p===ridePath)return {ride:{code:rideCode,state:'in_trip',side:'customer',pickup:'Test pickup',destination:'Resumed detail destination',quote:{vehicle_class:'Auto'}}};
  return {};
}};
const rideEl=document.createElement('div');document.body.appendChild(rideEl);const rideRoot=createRoot(rideEl);
await React.act(async()=>{ rideRoot.render(React.createElement(Move,{ctx:{...rideCtx,entry:'M01'}}));await new Promise(r=>setTimeout(r,0)); });
const currentRide=find(rideEl,n=>n.tagName==='BUTTON'&&n.textContent.includes('Current ride'));
assert.ok(currentRide,'ride active summary resolves to the current ride card');
await React.act(async()=>{ dispatch(rideEl,currentRide,'click');await new Promise(r=>setTimeout(r,0)); });
assert.ok(serialize(rideEl).includes('data-testid="M04"'),'ride summary resumes the in-trip screen');
assert.ok(rideCalls.includes(ridePath),'ride resume fetches the exact first-party detail_path returned by the summary');
assert.ok(rideEl.textContent.includes('Resumed detail destination'),'ride screen renders the fetched activity detail');
await React.act(async()=>rideRoot.unmount());document.body.removeChild(rideEl);
const now=Date.now;Date.now=()=>1800000000000;
try { for(const [minutes,expected] of [[29,false],[30,true],[10080,true],[10081,false]])assert.equal(isValidScheduleWindow(new Date(Date.now()+minutes*60000).toISOString()),expected); } finally {Date.now=now;}
console.log('PASS exact scheduling boundaries');
