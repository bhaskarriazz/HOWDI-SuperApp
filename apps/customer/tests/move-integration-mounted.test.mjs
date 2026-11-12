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
  api: async p => p.endsWith('/config') ? {preview:true,production_gate:'CLOSED',zone:'Synthetic preview',classes:[],modes:[]} : {rides:[],applications:[],offers:[]},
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
const now=Date.now;Date.now=()=>1800000000000;
try { for(const [minutes,expected] of [[29,false],[30,true],[10080,true],[10081,false]])assert.equal(isValidScheduleWindow(new Date(Date.now()+minutes*60000).toISOString()),expected); } finally {Date.now=now;}
console.log('PASS exact scheduling boundaries');
