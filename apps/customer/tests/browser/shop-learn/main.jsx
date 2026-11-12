// Test-only transport fixtures. Production host and screens are imported unchanged.
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import '../../../src/v8/v8.css';
import '../../../src/v8/connect/connect.css';
import ZenHost from '../../../src/v8/zen/ZenHost.jsx';
const root=createRoot(document.getElementById('root'));
let boundary='A-session',epoch=1,account='a',phase='signed_in',entry='SH01',area='shop',mounted=true,pending=false;
const params={};
function storage() { if(account){localStorage.setItem('howdiUser',JSON.stringify({public_username:account}));localStorage.setItem('howdiSessionToken','SYNTHETIC-'+account);}else{localStorage.removeItem('howdiUser');localStorage.removeItem('howdiSessionToken');} }
const render=()=>flushSync(()=>root.render(<ZenHost key={`${area}:${entry}`} name={area} entry={entry} entryParams={params} user={account?{public_username:account}:null}
  authPhase={phase} sessionBoundary={account?boundary:null} authEpoch={epoch} authReason={account?'':'logout'}
  isCurrentBoundary={b=>mounted&&!pending&&b===boundary} isGuestRevoked={()=>Boolean(account)||pending}
  apiBase={location.origin} getAuthHeaders={()=>account?{Authorization:'Bearer SYNTHETIC-'+account}: {}}
  signOut={()=>{pending=true;return new Promise(()=>{});}} requireLogin={()=>{}} openArea={()=>{}} openZen={()=>{}} />));
window.fixture={
  show(a,e,p={}){area=a;entry=e;Object.assign(params,p);render();},
  switch(a,{commit=true,refresh=false}={}){account=a;phase=a?'signed_in':'signed_out';pending=false;storage();if(!refresh){boundary=a+'-'+(++epoch);};if(commit)render();},
  hydrate(){account=null;phase='hydrating';epoch++;render();},
  render,
  pendingLogout(){
    const el=document.querySelector('.zen-host');let fiber=el[Object.keys(el).find(k=>k.startsWith('__reactFiber$'))];
    while(fiber && !fiber.memoizedProps?.ctx)fiber=fiber.return;
    if(!fiber?.memoizedProps?.ctx?.signOut)throw Error('Mounted host context missing');
    void fiber.memoizedProps.ctx.signOut();
  },
  unmount(){mounted=false;root.unmount();},
  handler(label){const el=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===label);if(!el)throw Error('Button missing: '+label);const key=Object.keys(el).find(k=>k.startsWith('__reactProps$'));return el[key].onClick;},
};storage();render();
