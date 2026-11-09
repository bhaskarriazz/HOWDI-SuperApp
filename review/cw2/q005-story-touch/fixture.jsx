import React from 'react';
import {createRoot} from 'react-dom/client';
import Stories from '/apps/customer/src/components/HowdiStoriesV8.jsx';
import '/apps/customer/src/howdi-theme-v8.css';
window.shareCalls=[];
const story={id:'synthetic-story',public_username:'fixture',content:'Synthetic story',created_at:'2026-11-09T12:00:00Z'};
createRoot(document.getElementById('root')).render(<Stories stories={[story]} signedIn audience="Everyone" onAudience={()=>{}} onCreate={()=>{}} onShare={s=>window.shareCalls.push(s.id)} onBlock={()=>{}}/>);
