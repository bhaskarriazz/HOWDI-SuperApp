// Local evidence harness only. This is not an integrated shell or a deploy target.
import React, { useEffect, useState } from 'react';
import {createRoot} from 'react-dom/client';
import PublicInformation, {PUBLIC_ROUTES} from '../src/v8/zen/public/index.js';
import {ARTICLES} from '../src/v8/zen/public/knowledge.mjs';
import './preview.css';
const fail=()=>Promise.reject(Error('fixture'));
const empty=()=>Promise.resolve([]);
// Test-only gate: loading cannot finish during a screenshot. Never shipped by the host.
const slow=()=>new Promise(resolve=>{window.__q012eReleaseKnowledge=()=>{delete window.__q012eReleaseKnowledge;resolve(ARTICLES);};});
function Preview(){
 const [url,setUrl]=useState(()=>new URL(location.href));const [theme,setTheme]=useState('light');
 useEffect(()=>{const on=()=>setUrl(new URL(location.href));window.addEventListener('popstate',on);window.addEventListener('hashchange',on);return()=>{window.removeEventListener('popstate',on);window.removeEventListener('hashchange',on);};},[]);
 const navigate=to=>{history.pushState(null,'',to);setUrl(new URL(location.href));document.getElementById('qe-content')?.focus();};
 useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
 const screen=Object.keys(PUBLIC_ROUTES).find(k=>PUBLIC_ROUTES[k]===url.pathname)||'help';
 const fixture=url.searchParams.get('fixture');const knowledgeLoader=fixture==='error'?fail:fixture==='empty'?empty:fixture==='loading'?slow:undefined;
 return <><div className="qe-preview-bar"><span>Q-012-E · isolated local review · shell integration pending</span><button onClick={()=>setTheme(t=>t==='light'?'dark':'light')}>Switch to {theme==='light'?'dark':'light'} mode</button></div><PublicInformation key={screen} screen={screen} navigate={navigate} articleId={decodeURIComponent(url.hash.slice(1))} knowledgeLoader={knowledgeLoader}/></>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
