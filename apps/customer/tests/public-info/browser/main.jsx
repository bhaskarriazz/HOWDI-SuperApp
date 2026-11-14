import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';import ZenHost from '../../../src/v8/zen/ZenHost.jsx';
import '../../../src/v8/v8.css';import '../../../src/v8/connect/connect.css';
const root=createRoot(document.getElementById('root'));let account='a',epoch=1,boundary='session-a',scene='K02',phase='signed_in';
function render(){flushSync(()=>root.render(<ZenHost key={scene+epoch} name={scene==='K02'?'roles':'spark'} entry={scene} user={account?{public_username:account}:null} apiBase={location.origin} getAuthHeaders={()=>account?{Authorization:'Bearer SYNTHETIC-'+account}: {}}
 authPhase={phase} authEpoch={epoch} authReason={account?'sign_in':'logout'} sessionBoundary={account?boundary:null} isCurrentBoundary={b=>b===boundary} isGuestRevoked={()=>Boolean(account)} openArea={()=>{}} requireLogin={()=>{}}/>));}
window.infoFixture={show(s){scene=s;render();},switch(a,{commit=true}={}){account=a;phase=a?'signed_in':'signed_out';boundary='session-'+a+'-'+(++epoch);if(commit)render();},hydrate(){account=null;phase='hydrating';epoch++;render();}};render();
