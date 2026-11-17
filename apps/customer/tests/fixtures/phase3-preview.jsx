// Actual Shop ZenHost, and actual map surface. Only session provisioning is synthetic.
import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import ZenHost from '../../src/v8/zen/ZenHost.jsx';
import { ZPage } from '../../src/v8/zen/ZenKit.jsx';
import MoveMapUpgrade from '../../src/v8/zen/move/MoveMapUpgrade.jsx';

window.phase3Test={};
function Fixture(){
  const query=new URLSearchParams(location.search), area=query.get('area')||'shop';
  const [session,setSession]=useState({id:Number(query.get('who')||'20390'),epoch:1});
  const [points,setPoints]=useState({from:'17.24,80.15',to:'17.26,80.17'});
  phase3Test.switch=id=>flushSync(()=>setSession(s=>({id,epoch:s.epoch+1})));
  phase3Test.endpoints=p=>flushSync(()=>setPoints(p));
  phase3Test.current=session.id;
  const auth=useMemo(()=>({user:session.id?{id:session.id,public_username:`synthetic_${session.id}`} : null,sessionBoundary:session.id?`test-${session.id}`:null,authEpoch:session.epoch,authPhase:session.id?'signed_in':'signed_out'}),[session]);
  const ctx=useMemo(()=>({...auth,isLiveInstance:()=>phase3Test.current===session.id,isCurrentBoundary:b=>b===`test-${phase3Test.current}`,
    api:async(p,opt={})=>{
      const r=await fetch('/fixture-api'+p,{method:opt.method||'GET',headers:{'Content-Type':'application/json',Authorization:`Bearer phase3-test-${session.id}`,...opt.headers},...(opt.body?{body:JSON.stringify(opt.body)}:{})});
      const d=await r.json();if(!r.ok)throw Object.assign(Error(d.message||'Service unavailable'),{status:r.status,code:d.code});return d;
    }}),[auth,session]);
  if(area==='maps')return <ZPage title="Move map test fixture"><MoveMapUpgrade key={`${auth.sessionBoundary}:${auth.authEpoch}`} ctx={ctx} {...points} legacy={<p>Geographic maps unavailable.</p>} /></ZPage>;
  return <ZenHost name="shop" {...auth} apiBase="/fixture-api" getAuthHeaders={()=>({Authorization:`Bearer phase3-test-${session.id}`})} isCurrentBoundary={b=>b===`test-${phase3Test.current}`} openArea={()=>{}} />;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
