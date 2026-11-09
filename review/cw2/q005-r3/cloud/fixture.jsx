import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ZSheet} from '/apps/customer/src/v8/zen/ZenKit.jsx';
import Dock from '/apps/customer/src/components/HowdiDockV2.jsx';
import Stories from '/apps/customer/src/components/HowdiStoriesV8.jsx';
function Fixture() {
 const [parent,P]=useState(false),[child,C]=useState(false),[opener,O]=useState('live'),[audience,A]=useState('Everyone');
 window.cw2={closeChild:(mode)=>{O(mode); C(false)},closeParent:()=>P(false)};
 window.cw2Events ||= [];
 const mobile=new URLSearchParams(location.search).has('mobile');
 return <><button id="page-open" onClick={()=>P(true)}>Open parent</button><button id="background">Background</button>
 {parent&&<ZSheet title="Parent" onClose={()=>P(false)}>{opener!=='removed'&&<button id="child-open" disabled={opener==='disabled'} onClick={()=>C(true)}>Open child</button>}<button id="parent-last">Parent last</button></ZSheet>}
 {child&&<ZSheet title="Child" onClose={()=>C(false)}><button id="child-last">Child last</button></ZSheet>}
 {mobile&&<><Dock/><Stories stories={[{id:'synthetic-story',public_username:'fixture',content:'Synthetic story',created_at:'2026-11-09T12:00:00Z'}]} signedIn audience={audience} onAudience={A} onCreate={()=>{}} onReact={()=>{}} onReply={()=>{}} onShare={s=>window.cw2Events.push(['share',s.id])} onHighlight={()=>{}} onBlock={()=>{}} onOpenHighlights={()=>{}}/></>}
 </>;
}
window.addEventListener('howdi:navigate',e=>{window.cw2Events.push(['navigate',e.detail.destination]);e.detail.handled=true});
createRoot(document.getElementById('root')).render(<Fixture/>);
