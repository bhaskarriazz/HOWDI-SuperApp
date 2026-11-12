import assert from 'node:assert/strict';
import { loadModule } from './lib/load-jsx.mjs';
const { isCurrent } = await loadModule('./src/v8/zen/spark/SparkAurora.jsx');
const origin = {user:{public_username:'synthetic'},sessionBoundary:'A',authEpoch:1,isCurrentBoundary:()=>true,isLiveInstance:()=>true};
assert.equal(isCurrent(origin,origin),true);
assert.equal(isCurrent(origin,{...origin,sessionBoundary:'B'}),false);
assert.equal(isCurrent(origin,{...origin,authEpoch:2}),false);
for(const validator of ['isCurrentBoundary','isLiveInstance']){
  const throwing={...origin,[validator]:()=>{throw Error('validator unavailable');}};
  assert.equal(isCurrent(throwing,throwing),false);
}
const guest={user:null,authPhase:'guest',authEpoch:1,isLiveGuest:()=>{throw Error('guest validator unavailable');}};
assert.equal(isCurrent(guest,guest),false);
console.log('PASS Aurora current/stale/throwing-validator boundaries');
