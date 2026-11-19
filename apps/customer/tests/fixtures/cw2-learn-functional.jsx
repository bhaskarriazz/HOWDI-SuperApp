// Test-only mounted Learn screens; synthetic transport, no shared-shell changes.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {L04,L05} from '../../src/v8/zen/learn/LearnScreens.jsx';
import {LNX01} from '../../src/v8/zen/learn/CourseTools.jsx';
import {R12} from '../../src/v8/zen/learn/states.jsx';
import '../../src/v8/zen/zen-kit.css';
const root=createRoot(document.getElementById('root'));
let valid=true,screen='L04',params={},key=0;
const ctx={user:{public_username:'learner',display_name:'Learner'},sessionBoundary:'synthetic',authEpoch:1,
  isLiveInstance:()=>valid,isCurrentBoundary:()=>valid,
  api:async(path,options={})=>{const response=await fetch(path,{method:options.method||'GET',headers:{'Content-Type':'application/json'},body:options.body?JSON.stringify(options.body):undefined});const result=await response.json();if(!response.ok)throw Object.assign(new Error(result.message||'Unavailable'),{status:response.status});return result;}};
const screens={L04,L05,LNX01,R12};
function render(){const Screen=screens[screen];flushSync(()=>root.render(Screen?<Screen key={key} params={params} ctx={ctx} say={text=>{window.lastMessage=text;}} go={go} back={()=>{}} home={()=>{}}/>:<div data-testid="destination">{JSON.stringify({screen,params})}</div>));}
function go(next,p={}){screen=next;params=p;key++;render();}
window.fixture={show:go,revoke(){valid=false;},render,
  delayReader(){window.FileReader=class{readAsDataURL(){window.pendingReader=this;}abort(){this.onabort?.();}};},
  finishReader(){const reader=window.pendingReader;if(reader){reader.result='data:image/png;base64,aW1hZ2U=';reader.onload?.();}},
};
render();
