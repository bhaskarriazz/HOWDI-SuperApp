// Synthetic staff sessions, actual App + proposed shared transport patch, no backend acceptance claim.
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import App from '../../src/App.jsx';import {setToken} from '../../src/live.js';import '../../src/styles.css';
const root=createRoot(document.getElementById('root'));let key=0;
window.adminFixture={switch(token,{render=true}={}){setToken(token);if(render)flushSync(()=>root.render(<React.StrictMode><App key={++key}/></React.StrictMode>));},handler(label){const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);if(!b)throw Error('Button missing: '+label);return b[Object.keys(b).find(k=>k.startsWith('__reactProps$'))].onClick;},unmount(){root.unmount();}};
setToken('SYNTHETIC-A');root.render(<React.StrictMode><App/></React.StrictMode>);
