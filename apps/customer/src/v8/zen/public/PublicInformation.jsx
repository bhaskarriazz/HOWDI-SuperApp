// Q-012-E: isolated public content module. Host owns global shell, routes and appearance.
import { useEffect, useId, useRef, useState } from 'react';
import { ZI, ZCard, ZBtn, ZNote } from '../ZenKit.jsx';
import { ARTICLES, TOPICS, articleHref, searchArticles, answerQuestion, containsSensitive, validateInquiry } from './knowledge.mjs';
import { PRIVACY_DRAFT } from './privacyDraft.mjs';
import './public-information.css';

export const PUBLIC_ROUTES = Object.freeze({help:'/help',faq:'/faq',assistant:'/help/assistant',about:'/about',careers:'/careers',contact:'/contact',privacy:'/privacy-draft'});
const TITLES = {help:'Help Center',faq:'Frequently asked questions',assistant:'HOWDI Help Assistant',about:'About HOWDI',careers:'Build possibilities with HOWDI',contact:'Contact Us',privacy:'Privacy Policy draft'};
const IDS = {help:'EXT-0115',faq:'EXT-0116',assistant:'EXT-0117',privacy:'EXT-0118',about:'EXT-0119',careers:'EXT-0120',contact:'EXT-0121'};

function Link({to, navigate, children, ...rest}) {
  return <a href={to} {...rest} onClick={e => { if (navigate && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0) { e.preventDefault(); navigate(to); } }}>{children}</a>;
}
function useOnline() {
  const [online,setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => { const update=()=>setOnline(navigator.onLine !== false); window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);}; },[]);
  return [online,()=>setOnline(navigator.onLine !== false)];
}
function Frame({screen, navigate, children}) {
  const [online,retry]=useOnline();
  return <div className="zk qe-public" data-screen={IDS[screen]}>
    <a className="qe-skip" href="#qe-content">Skip to content</a>
    <div className="qe-wrap">
      <nav className="qe-nav" aria-label="Help and company information">{Object.entries(PUBLIC_ROUTES).map(([key,to])=><Link key={key} to={to} navigate={navigate} aria-current={key===screen?'page':undefined}>{key==='privacy'?'Privacy draft':key==='assistant'?'Help Assistant':key==='faq'?'FAQ':key==='about'?'About Us':key==='careers'?'Careers':TITLES[key]}</Link>)}</nav>
      {!online && <div className="qe-notice" role="status"><b>You’re offline.</b> Loaded guidance still works. Your inquiry cannot be sent. <button type="button" onClick={retry}>Check connection</button></div>}
      <main id="qe-content" tabIndex={-1}>
        <header className="qe-heading"><span className="zk-kick">HOWDI · ONE IDENTITY. MANY POSSIBILITIES.</span><h1>{TITLES[screen]}</h1></header>
        {children}
      </main>
      <footer className="qe-footer">HOWDI — One identity. Many possibilities.<br/>Feature availability depends on your release. <Link to={PUBLIC_ROUTES.contact} navigate={navigate}>Contact Us</Link></footer>
    </div>
  </div>;
}
// Static bundled guidance; loader injection is for host-approved content/test fixtures, never a new AI service.
export const loadKnowledge = () => Promise.resolve(ARTICLES);
function useKnowledge(loader=loadKnowledge) {
  const [state,setState]=useState({status:'loading',articles:[]});
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;setState({status:'loading',articles:[]});Promise.resolve().then(loader).then(articles=>{
    if(!Array.isArray(articles) || articles.some(a=>!a || typeof a.id!=='string' || typeof a.question!=='string' || typeof a.answer!=='string' || !TOPICS.includes(a.category) || !Array.isArray(a.related) || !Array.isArray(a.sources))) throw Error('Invalid guidance');
    if(active)setState({status:'ready',articles});
  }).catch(()=>{if(active)setState({status:'error',articles:[]});});return()=>{active=false;};},[loader,attempt]);
  return {...state,retry:()=>setAttempt(a=>a+1)};
}
function KnowledgeState({state}) {
  if(state.status==='loading')return <div className="qe-notice" role="status" aria-busy="true">Loading HOWDI guidance…</div>;
  if(state.status==='error')return <ZCard><h2>Guidance could not load</h2><p>Try again. No question or inquiry has been sent.</p><ZBtn full={false} onClick={state.retry}>Retry guidance</ZBtn></ZCard>;
  if(!state.articles.length)return <ZCard><h2>No articles are available</h2><p>Please check again later or review Contact Us for the support availability notice.</p></ZCard>;
  return null;
}
function Search({query,setQuery,label='Search HOWDI guidance'}) { const id=useId(); return <div className="qe-search"><label htmlFor={id}>{label}</label><div>{ZI.search}<input id={id} type="search" maxLength={160} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Try account, privacy or worker…" autoComplete="off"/>{query&&<button type="button" onClick={()=>setQuery('')} aria-label="Clear search">{ZI.x}</button>}</div></div>; }
function Topics({value,onChange}) {return <div className="qe-filters" role="group" aria-label="Filter by support topic">{['All',...TOPICS].map(t=><button type="button" key={t} aria-pressed={value===t} onClick={()=>onChange(t)}>{t}</button>)}</div>;}
function ArticleLinks({articles,navigate}) {return <ul className="qe-articles">{articles.map(a=><li key={a.id}><Link to={articleHref(a.id)} navigate={navigate}><span>{a.question}</span>{ZI.chev}</Link></li>)}</ul>;}
function NoResults({clear}) {return <ZCard><h2>No matching questions</h2><p>Try fewer words or choose another topic.</p><ZBtn full={false} kind="sec" onClick={clear}>Clear search and filters</ZBtn></ZCard>;}

export function HelpCenter({navigate,knowledgeLoader}) {
  const state=useKnowledge(knowledgeLoader);const [query,setQuery]=useState('');const [topic,setTopic]=useState('All');
  const found=searchArticles(query,topic,state.articles);const searching=query.trim() || topic!=='All';
  return <Frame screen="help" navigate={navigate}>
    <section className="qe-hero"><span className="qe-icon">{ZI.msg}</span><h2>A little guidance. A clearer next step.</h2><p>Find your way around HOWDI, understand your choices and get help with confidence.</p><Search query={query} setQuery={setQuery}/></section>
    <section aria-labelledby="qe-topics"><h2 id="qe-topics">What can we help with?</h2><Topics value={topic} onChange={setTopic}/></section>
    <KnowledgeState state={state}/>
    {state.status==='ready' && state.articles.length>0 && <section><h2>{searching?'Matching questions':'Popular questions'}</h2><p className="qe-muted" role="status">{searching?`${found.length} matching questions`:'A starting point for common HOWDI questions.'}</p>{found.length?<ZCard><ArticleLinks articles={searching?found:state.articles.filter(a=>['account','otp','pillars','security'].includes(a.id))} navigate={navigate}/></ZCard>:<NoResults clear={()=>{setQuery('');setTopic('All');}}/>}</section>}
    <div className="qe-grid"><ZCard><span className="qe-icon">{ZI.spark}</span><h2>Find an answer together</h2><p>The Help Assistant searches the same FAQ guidance. No live AI or private details needed.</p><Link className="qe-action" to={PUBLIC_ROUTES.assistant} navigate={navigate}>Open Help Assistant {ZI.chev}</Link></ZCard><ZCard><span className="qe-icon">{ZI.shield}</span><h2>Need another route?</h2><p>Prepare a question in Contact Us and check support availability. Requests cannot be sent yet.</p><Link className="qe-action" to={PUBLIC_ROUTES.contact} navigate={navigate}>Review Contact Us {ZI.chev}</Link></ZCard></div>
  </Frame>;
}

function FaqArticle({article,articles,navigate,open,onToggle}) {
  const [feedback,setFeedback]=useState(null);const id=useId();
  return <article id={article.id} className="zk-card qe-faq"><h2><button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}><span><small>{article.category}</small>{article.question}</span>{open?ZI.minus:ZI.plus}</button></h2>
    <div id={id} hidden={!open}><p>{article.answer}</p><h3>Related guidance</h3><ArticleLinks articles={article.related.map(key=>articles.find(a=>a.id===key)).filter(Boolean)} navigate={navigate}/>
      <div className="qe-feedback" role="group" aria-label={`Was “${article.question}” helpful?`}><span>Was this helpful?</span>{['Helpful','Not helpful'].map(v=><button type="button" key={v} aria-pressed={feedback===v} onClick={()=>setFeedback(v)}>{v}</button>)}</div>{feedback&&<p role="status" className="qe-muted">Marked {feedback.toLowerCase()} on this page only. Feedback has not been sent.</p>}
    </div>
  </article>;
}
export function FAQ({navigate,knowledgeLoader,articleId}) {
  const state=useKnowledge(knowledgeLoader);const [query,setQuery]=useState('');const [topic,setTopic]=useState('All');const [open,setOpen]=useState(articleId||'');
  useEffect(()=>{setOpen(articleId||'');setQuery('');setTopic('All');},[articleId]);
  useEffect(()=>{if(open && state.status==='ready')document.getElementById(open)?.scrollIntoView?.({block:'nearest'});},[articleId,state.status]);
  const found=searchArticles(query,topic,state.articles);
  return <Frame screen="faq" navigate={navigate}><p className="qe-lead">Friendly guidance, with clear limits. Check the actual HOWDI flow for service availability and account decisions.</p><Search query={query} setQuery={setQuery}/><Topics value={topic} onChange={setTopic}/><KnowledgeState state={state}/>{state.status==='ready'&&state.articles.length>0&&<><p role="status" className="qe-muted">{found.length} questions</p>{found.length?found.map(a=><FaqArticle key={a.id} article={a} articles={state.articles} navigate={navigate} open={open===a.id} onToggle={()=>setOpen(open===a.id?'':a.id)}/>):<NoResults clear={()=>{setQuery('');setTopic('All');}}/>}</>}<Link className="qe-action" to={PUBLIC_ROUTES.contact} navigate={navigate}>Still looking? Review Contact Us {ZI.chev}</Link></Frame>;
}

export function HelpAssistant({navigate,knowledgeLoader}) {
  const state=useKnowledge(knowledgeLoader);const [input,setInput]=useState('');const [history,setHistory]=useState([]);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const timer=useRef(null);const flight=useRef(false);const log=useRef(null);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;},[history,busy]);
  const ask=(text)=>{
    if(flight.current||state.status!=='ready'||!state.articles.length||!text.trim())return;
    if(containsSensitive(text)){setInput('');setNotice('Please remove private details. Your entry was not added to the conversation. Never enter OTPs, passwords, payment PINs or financial information.');return;}
    setNotice('');setInput('');flight.current=true;setBusy(true);setHistory(h=>[...h.slice(-14),{kind:'question',text:text.trim().slice(0,500)}]);
    timer.current=setTimeout(()=>{const answer=answerQuestion(text,state.articles);setHistory(h=>[...h,{kind:'answer',...answer}]);flight.current=false;setBusy(false);},180);
  };
  const cancel=()=>{clearTimeout(timer.current);flight.current=false;setBusy(false);setNotice('FAQ lookup cancelled. No request was sent.');};
  return <Frame screen="assistant" navigate={navigate}><ZNote icon={ZI.shield}>FAQ guidance only · No live AI. Never enter OTPs, passwords, payment PINs or confidential financial details.</ZNote><KnowledgeState state={state}/>
    <ZCard className="qe-chat"><div className="qe-chat-intro"><span className="qe-icon">{ZI.spark}</span><h2>Hello, how can I help?</h2><p>I can point you to HOWDI’s FAQ guidance. Choose a topic or type a short question.</p></div>
      <div className="qe-quick" role="group" aria-label="Quick questions">{['Create account','OTP','Worker registration','Privacy','Contact support'].map(q=><button type="button" key={q} onClick={()=>ask(q)} disabled={busy||state.status!=='ready'||!state.articles.length}>{q}</button>)}</div>
      <div className="qe-log" role="log" aria-label="FAQ conversation" aria-live="polite" aria-relevant="additions" ref={log}>{history.map((entry,i)=><div className={`qe-bubble ${entry.kind==='question'?'mine':''}`} key={i}><b>{entry.kind==='question'?'You':'HOWDI Help Assistant'}</b><p>{entry.text}</p>{entry.articles?.length>0&&<><h3>FAQ sources</h3><ArticleLinks articles={entry.articles} navigate={navigate}/></>}</div>)}</div>
      {busy&&<div role="status" className="qe-notice">Finding FAQ guidance… <button type="button" onClick={cancel}>Cancel lookup</button></div>}
      {notice&&<p role="status" className="qe-notice">{notice}</p>}
      <form className="qe-compose" onSubmit={e=>{e.preventDefault();ask(input);}}><label htmlFor="qe-question">Your question</label><textarea id="qe-question" rows={2} maxLength={500} value={input} onChange={e=>setInput(e.target.value)} placeholder="A short topic, without private details" disabled={busy} autoComplete="off"/><ZBtn type="submit" full={false} disabled={busy||state.status!=='ready'||!state.articles.length||!input.trim()}>Find FAQ guidance {ZI.send}</ZBtn></form>
      <ZBtn kind="ghost" full={false} disabled={!history.length||busy} onClick={()=>{setHistory([]);setNotice('Conversation cleared from this page.');}}>Clear conversation</ZBtn>
    </ZCard><Link className="qe-action" to={PUBLIC_ROUTES.contact} navigate={navigate}>Need support? Review Contact Us {ZI.chev}</Link><p className="qe-muted">Questions stay in page memory. Reloading or leaving this screen clears the conversation. No support ticket is created.</p>
  </Frame>;
}

const PILLARS=[['Connect','People, stories and communities.'],['Shop','Products and local business discovery.'],['Spark','A starting point for discovery and useful actions.'],['Move','A mobility vision, with availability shown in the actual service.'],['Work','Skills, services and professional opportunities.'],['Learn','Learning, practice and pathways to growth.']];
export function AboutUs({navigate}) {return <Frame screen="about" navigate={navigate}><section className="qe-hero"><span className="qe-icon">{ZI.users}</span><h2>More of life, connected.</h2><p>HOWDI’s mission is to bring people, skills and everyday opportunities closer together through one identity.</p></section><ZCard><h2>One person. Many possibilities.</h2><p>A person can be a learner, a creator, a customer or a local business owner. HOWDI is being built around that reality: an ecosystem where different capabilities can belong to the same account.</p><p>The aim is a useful connection between discovering something, learning a skill and taking a meaningful next step.</p></ZCard><section><h2>Six pillars, a shared direction</h2><div className="qe-grid">{PILLARS.map(([title,body])=><ZCard key={title}><h3>{title}</h3><p>{body}</p></ZCard>)}</div></section><ZCard><h2>Rooted in people and local possibility</h2><p>We want creators to share what they make, local businesses to be discovered and communities to find useful opportunities. That vision guides the product; it is not a claim that every capability is already available.</p><h2>A long-term commitment to clarity</h2><p>HOWDI’s long-term vision brings connection, commerce, discovery, mobility, work and learning into a coherent experience. Clear permissions, honest availability and understandable journeys are part of that direction.</p></ZCard><Link className="qe-action" to={PUBLIC_ROUTES.help} navigate={navigate}>Get to know HOWDI {ZI.chev}</Link></Frame>;}

export function Careers({navigate}) {return <Frame screen="careers" navigate={navigate}><section className="qe-hero"><span className="qe-icon">{ZI.briefcase}</span><h2>Work that opens a possibility.</h2><p>HOWDI’s mission spans everyday connection, local business, skills and community. We want thoughtful work to turn that vision into useful experiences.</p></section><div className="qe-grid"><ZCard><h2>How we want to work</h2><p>Our intended work philosophy values clear communication, care for people, accessible experiences and honest progress. These are principles for the team we aim to build, rather than published employment terms.</p></ZCard><ZCard><h2>Where future work may contribute</h2><p>Product, engineering, design, operations and community work can all contribute to the HOWDI vision. These areas describe potential contribution, not advertised vacancies.</p></ZCard></div><section className="zk-card qe-empty" aria-labelledby="qe-positions"><span className="qe-icon">{ZI.briefcase}</span><h2 id="qe-positions">No verified positions are published</h2><p>There are no confirmed openings to apply for on this page. Recruitment contacts, salaries and application links will appear only after they are verified.</p><p>Please do not send a résumé, identity documents or payment through the support preview.</p></section></Frame>;}

export function ContactUs({navigate}) {
  const [values,setValues]=useState({category:'',name:'',email:'',message:'',acknowledged:false});const [errors,setErrors]=useState({});const [checked,setChecked]=useState(false);const form=useRef(null);const summary=useRef(null);
  const update=(key,value)=>{setValues(v=>({...v,[key]:value}));setChecked(false);setErrors(e=>{const next={...e};delete next[key];return next;});};
  const validate=e=>{e.preventDefault();const next=validateInquiry(values);setErrors(next);setChecked(!Object.keys(next).length);if(Object.keys(next).length)requestAnimationFrame(()=>summary.current?.focus());};
  const field=(key,label,options={})=><div className="qe-field"><label htmlFor={`qe-${key}`}>{label}</label>{key==='message'?<textarea id={`qe-${key}`} rows={5} maxLength={2000} value={values[key]} onChange={e=>update(key,e.target.value)} aria-invalid={!!errors[key]} aria-describedby={errors[key]?`qe-${key}-error`:'qe-form-privacy'} required/>:<input id={`qe-${key}`} type={options.type||'text'} autoComplete="off" maxLength={options.maxLength} value={values[key]} onChange={e=>update(key,e.target.value)} aria-invalid={!!errors[key]} aria-describedby={errors[key]?`qe-${key}-error`:'qe-form-privacy'} required/>}{errors[key]&&<p id={`qe-${key}-error`} className="qe-error">{errors[key]}</p>}</div>;
  return <Frame screen="contact" navigate={navigate}><p className="qe-lead">Tell us what you need help with, starting with the right topic.</p><ZNote icon={ZI.info}>Requests cannot yet be sent. This form checks an inquiry on this page only. No support email, phone number or office address is verified for this preview.</ZNote><div className="qe-contact-grid"><ZCard><h2>Prepare an inquiry</h2><form ref={form} onSubmit={validate} noValidate><p id="qe-form-privacy" className="qe-muted">All fields are required. Entries stay in page memory and are cleared when you leave or reload. Nothing is submitted or saved to a support system. Never include OTPs, passwords, payment PINs, identity documents or confidential financial details. See the <Link to={PUBLIC_ROUTES.privacy} navigate={navigate}>Privacy Policy draft</Link>.</p>
    {Object.keys(errors).length>0&&<div className="qe-error-summary" tabIndex={-1} ref={summary} role="alert"><h3>Please check your inquiry</h3><ul>{Object.entries(errors).map(([key,error])=><li key={key}><a href={`#qe-${key}`} onClick={e=>{e.preventDefault();form.current?.querySelector(`#qe-${key}`)?.focus();}}>{error}</a></li>)}</ul></div>}
    <div className="qe-field"><label htmlFor="qe-category">Support category</label><select id="qe-category" value={values.category} onChange={e=>update('category',e.target.value)} aria-invalid={!!errors.category} aria-describedby={errors.category?'qe-category-error':undefined} required><option value="">Choose a topic</option>{TOPICS.map(t=><option key={t}>{t}</option>)}</select>{errors.category&&<p id="qe-category-error" className="qe-error">{errors.category}</p>}</div>
    {field('name','Name',{maxLength:80})}{field('email','Reply email',{type:'email',maxLength:254})}{field('message','How can we help?')}
    <label className="qe-check"><input id="qe-acknowledged" type="checkbox" checked={values.acknowledged} onChange={e=>update('acknowledged',e.target.checked)} aria-invalid={!!errors.acknowledged} aria-describedby={errors.acknowledged?'qe-acknowledged-error':undefined}/>I understand this inquiry cannot be sent yet.</label>{errors.acknowledged&&<p id="qe-acknowledged-error" className="qe-error">{errors.acknowledged}</p>}
    <div className="qe-form-actions"><ZBtn type="submit" full={false}>Check inquiry locally</ZBtn><ZBtn kind="sec" full={false} onClick={()=>{setValues({category:'',name:'',email:'',message:'',acknowledged:false});setErrors({});setChecked(false);}}>Clear fields</ZBtn><ZBtn full={false} disabled>Send unavailable</ZBtn></div>
    {checked&&<div role="status" className="qe-notice"><b>Your inquiry passes the local checks.</b> Nothing has been sent. Sending remains unavailable until the secure support service is connected.</div>}
    </form></ZCard><aside><ZCard><h2>Guidance for your topic</h2><ArticleLinks articles={searchArticles('',values.category||'All').slice(0,4)} navigate={navigate}/><Link className="qe-action" to={PUBLIC_ROUTES.assistant} navigate={navigate}>Try the Help Assistant {ZI.chev}</Link></ZCard></aside></div></Frame>;
}

export function PrivacyPolicyDraft({navigate}) {return <Frame screen="privacy" navigate={navigate}><div className="qe-draft" role="note"><strong>DRAFT — NOT A PUBLISHED POLICY</strong><p>Founder and legal review are mandatory before publication. No effective date is assigned. Legal identity, retention, rights procedures and verified contacts remain unresolved.</p></div><nav className="zk-card qe-toc" aria-label="Privacy draft sections"><h2>In this draft</h2><ol>{PRIVACY_DRAFT.map(s=><li key={s.id}><a href={`#privacy-${s.id}`}>{s.title}</a></li>)}</ol></nav>{PRIVACY_DRAFT.map(s=><section className="zk-card" key={s.id} id={`privacy-${s.id}`}><h2>{s.title}</h2><p>{s.body}</p></section>)}</Frame>;}

export const PUBLIC_SCREENS = Object.freeze({help:HelpCenter,faq:FAQ,assistant:HelpAssistant,about:AboutUs,careers:Careers,contact:ContactUs,privacy:PrivacyPolicyDraft});
export default function PublicInformation({screen='help',...props}) {const Screen=PUBLIC_SCREENS[screen];return Screen?<Screen {...props}/>:<Frame screen="help" navigate={props.navigate}><ZCard><h2>Page not found</h2><Link to={PUBLIC_ROUTES.help} navigate={props.navigate}>Return to Help Center</Link></ZCard></Frame>;}
