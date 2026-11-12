import { useEffect, useRef, useState } from "react";
import {
  GLOBAL_SEARCH_SCOPE_OPTIONS,
  isGlobalSearchQueryValid,
  normalizeGlobalSearchQuery,
  safeGlobalSearchRoute,
  typesForGlobalSearchScope,
  unsupportedGlobalSearchTypes,
} from "../globalSearchK5B";
import {
  GLOBAL_SEARCH_PAGE_LIMIT,
  createGlobalSearchRunner,
  globalSearchFamilyLabels,
  groupGlobalSearchResults,
  nextGlobalSearchPageLimit,
  resolveGlobalSearchPanelState,
  globalSearchTabCount,
} from "../globalSearchK5BUi";
import HowdiIcon from "./HowdiIcon.jsx";
import "./GlobalSearchK5B.css";
import "./GlobalSearchResultsK5B.v8.css";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "") : (typeof window !== "undefined" && (window.location?.protocol === "https:" || window.location?.hostname?.includes("howdi.in") || (window.location?.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1")) ? window.location.origin : "http://localhost:5000"));
// Approved V8 slide 4: underline tabs All · People · Posts · Shop · Works · Learn, sections named by pillar.
// "Groups & Channels" is not a slide-4 tab; its scope stays valid for shared /search?scope= links.
const TAB_LABELS=Object.freeze({all:"All",people:"People",content:"Posts",shop:"Shop",works:"Works",learn:"Learn"});
const SECTION_LABELS=Object.freeze({people:"People",creators:"Creators",products:"Shop",workers:"Works",teachers:"Teachers"});
const FAMILY_TAB=Object.freeze({people:"people",creators:"people",products:"shop",workers:"works",teachers:"learn"});
const FAMILY_ICON=Object.freeze({products:"shop",workers:"works",teachers:"learn"});
const EMPTY=Object.freeze({query:"",scope:"all",limit:0,results:[],failed_types:[],requested_types:[],unsupported_types:[],has_more_types:[]});

// K5B full results ("See all results"). Server-backed only: every row comes from fetchGlobalSearchK5B via the
// shared runner; there is no local product/worker/shop fallback. Query and scope are owned by the caller,
// which mirrors them into /search?q=&scope= so the page is shareable and survives reloads.
export default function GlobalSearchResultsK5B({
  query="",
  scope="all",
  onSearch,
  onNavigate,
  onClose,
  getHeaders,
  apiBase=API_BASE,
}){
  const q=normalizeGlobalSearchQuery(query);
  const valid=isGlobalSearchQueryValid(q);
  const getHeadersRef=useRef(getHeaders);
  getHeadersRef.current=getHeaders;
  const runnerRef=useRef(null);
  const headingRef=useRef(null);
  const [draft,setDraft]=useState(q);
  const [limit,setLimit]=useState(GLOBAL_SEARCH_PAGE_LIMIT);
  const [loading,setLoading]=useState(false);
  const [settled,setSettled]=useState(false);
  const [response,setResponse]=useState(EMPTY);
  const [brokenImages,setBrokenImages]=useState({}); // an image that fails to load falls back to the family icon

  if(!runnerRef.current){
    runnerRef.current=createGlobalSearchRunner({
      apiBase,
      limit:GLOBAL_SEARCH_PAGE_LIMIT,
      maxResults:200,
      getHeaders:()=>getHeadersRef.current?.()||{},
      onStart:()=>setLoading(true),
      onResult:(data)=>{setResponse(data);setLoading(false);setSettled(true);},
      onError:({query:failedQuery,scope:failedScope,types})=>{
        setResponse({...EMPTY,query:failedQuery,scope:failedScope,failed_types:types,requested_types:types});
        setLoading(false);setSettled(true);
      },
    });
  }

  const run=(nextLimit)=>{
    setSettled(false);
    runnerRef.current.schedule({query:q,scope,limit:nextLimit,immediate:true});
  };

  useEffect(()=>{setDraft(q);setLimit(GLOBAL_SEARCH_PAGE_LIMIT);},[q,scope]);

  useEffect(()=>{
    if(!valid){runnerRef.current.cancel();setLoading(false);setResponse(EMPTY);setSettled(false);return;}
    run(limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[q,scope,limit,valid]);

  useEffect(()=>()=>runnerRef.current?.cancel(),[]);
  useEffect(()=>{headingRef.current?.focus({preventScroll:true});},[]);

  const current=response.query===q&&response.scope===scope;
  const requested=current?response.requested_types:typesForGlobalSearchScope(scope);
  const failed=current?response.failed_types:[];
  const results=current?response.results:[];
  const unsupported=current?(response.unsupported_types||[]):unsupportedGlobalSearchTypes(requested);
  const state=resolveGlobalSearchPanelState({query:q,loading:loading||!current,results,failedTypes:failed,requestedTypes:requested,settled:settled&&current,unsupportedTypes:unsupported});
  const unsupportedLabels=settled&&current?globalSearchFamilyLabels(unsupported):[];
  const groups=state==="results"?groupGlobalSearchResults(results,requested,failed):[];
  const failedLabels=settled&&current&&state!=="unavailable"?globalSearchFamilyLabels(failed):[];
  const moreLimit=settled&&current&&!loading?nextGlobalSearchPageLimit(response):null;

  const submit=(event)=>{
    event.preventDefault();
    onSearch?.({query:draft,scope});
  };

  const open=(item)=>{
    const route=safeGlobalSearchRoute(item?.route);
    if(route)onNavigate?.(route,item);
  };

  const tabs=GLOBAL_SEARCH_SCOPE_OPTIONS.filter(o=>TAB_LABELS[o.value]);
  const tabCount=(o)=>o.value==="all"||!settled||!current?null:globalSearchTabCount(response,o.types);
  const thumb=(item)=>{
    if(item.image_url&&!brokenImages[item.key])return <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setBrokenImages(b=>({...b,[item.key]:true}))}/>;
    if(item.family==="people"||item.family==="creators"){
      const initials=String(item.title||"").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase();
      return <span className="k5b-thumb-initials" aria-hidden="true">{initials||<HowdiIcon name="user" size={20}/>}</span>;
    }
    return <HowdiIcon name={FAMILY_ICON[item.family]||"search"} size={22}/>;
  };
  const notices=<>
    {state!=="unsupported"&&!!unsupportedLabels.length&&<div className="k5b-results-note" role="note" data-k5b-unsupported>
      <HowdiIcon name="search" size={22}/><strong>Not searchable yet</strong><span>{unsupportedLabels.join(", ")} can’t be searched yet. Results below cover the rest.</span>
    </div>}
    {!!failedLabels.length&&<div className="k5b-results-note is-warn" role="status">
      <HowdiIcon name="alert" size={22}/><strong>Partly unavailable</strong><span>{failedLabels.join(", ")} {failedLabels.length===1?"is":"are"} temporarily unavailable. Showing everything else.</span>
      <button type="button" onClick={()=>run(limit)}>Retry</button>
    </div>}
  </>;
  const stateCard=(icon,title,text,action)=><div className="k5b-results-state" data-state={state}>
    <span className="k5b-state-icon" aria-hidden="true">{icon}</span><strong>{title}</strong>{text&&<span>{text}</span>}{action}
  </div>;

  return <section className="k5b-results-page" aria-labelledby="k5b-results-title">
    <div className="k5b-results-inner">
      <h2 id="k5b-results-title" className="k5b-sr" ref={headingRef} tabIndex={-1}>{valid?<>Search results for “{q}”</>:"Search HOWDI"}</h2>
      <div className="k5b-results-bar">
        {onClose&&<button type="button" className="k5b-results-back" onClick={onClose} aria-label="Close search results"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>}
        <form className="k5b-results-form" role="search" onSubmit={submit}>
          <HowdiIcon name="search" size={20}/>
          <input
            type="search"
            enterKeyHint="search"
            aria-label="Search HOWDI"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            onChange={(e)=>setDraft(e.target.value)}
            placeholder="Search people, products, workers, teachers…"
          />
          {!!draft&&<button type="button" className="k5b-results-clear" aria-label="Clear search text" onClick={()=>setDraft("")}><HowdiIcon name="x" size={18}/></button>}
          <button type="submit" className="k5b-sr">Search</button>
        </form>
        {/* Slide 4 shows "Ask HOWDI" voice search. Voice is not approved or connected, so the control is shown disabled. */}
        <button type="button" className="k5b-results-voice" disabled aria-describedby="k5b-voice-note" title="Voice search isn’t available yet">
          <HowdiIcon name="mic" size={18}/><span>Ask HOWDI</span>
        </button>
        <span id="k5b-voice-note" className="k5b-sr">Voice search isn’t available yet.</span>
      </div>

      <div className="k5b-results-tabs" role="group" aria-label="Search category">
        {tabs.map(option=>{const n=tabCount(option);return <button
          type="button"
          key={option.value}
          aria-pressed={scope===option.value}
          className={scope===option.value?"active":""}
          onClick={()=>onSearch?.({query:q,scope:option.value})}
        >{TAB_LABELS[option.value]}{n!==null&&<span className="k5b-tab-count"> ({n})</span>}</button>;})}
      </div>

      <div className="k5b-results-layout">
        <aside className="k5b-results-aside" aria-label="Search notes">{notices}</aside>
        <div className="k5b-results-body" aria-live="polite" aria-busy={loading||!current}>
          {(state==="idle"||state==="hint")&&stateCard(<HowdiIcon name="search" size={30}/>,"Type at least 2 characters","Search people, products, workers and teachers.")}
          {state==="loading"&&stateCard(<span className="k5b-search-spinner"/>,"Searching HOWDI…")}
          {state==="empty"&&stateCard(<HowdiIcon name="search" size={30}/>,"No matches found",`No public HOWDI results for “${q}”. Try different keywords or another category.`,
            <button type="button" className="k5b-state-action" onClick={()=>{setDraft("");headingRef.current?.parentElement?.querySelector("input")?.focus();}}>Try a new search</button>)}
          {state==="unsupported"&&<div data-k5b-unsupported>{stateCard(<HowdiIcon name="search" size={30}/>,`${globalSearchFamilyLabels(requested).join(", ")} can’t be searched yet`,"Try People, Shop, Works or Learn.")}</div>}
          {state==="unavailable"&&<div role="alert">{stateCard(<HowdiIcon name="alert" size={30}/>,"Search is temporarily unavailable","Please try again in a moment.",
            <button type="button" className="k5b-state-action" onClick={()=>run(limit)}>Try again</button>)}</div>}

          {!!groups.length&&<div className="k5b-results-list">
            {groups.map(group=>{const tab=FAMILY_TAB[group.family];return <section key={group.family} className="k5b-results-family" aria-label={SECTION_LABELS[group.family]||group.label}>
              <header>
                <h3>{SECTION_LABELS[group.family]||group.label}</h3>
                {scope==="all"&&tab&&<button type="button" className="k5b-see-all" onClick={()=>onSearch?.({query:q,scope:tab})}>See all <span aria-hidden="true">→</span></button>}
              </header>
              {group.items.map(item=><button type="button" key={item.key} className="k5b-results-card" data-family={item.family} onClick={()=>open(item)}>
                <span className="k5b-thumb">{thumb(item)}</span>
                <span className="k5b-search-copy">
                  <strong>{item.title}</strong>
                  {item.subtitle&&<small>{item.subtitle}</small>}
                  {item.meta&&<em>{item.meta}</em>}
                </span>
                <span className="k5b-row-action" aria-hidden="true">View</span>
              </button>)}
            </section>;})}
          </div>}

          {(moreLimit||(loading&&limit>GLOBAL_SEARCH_PAGE_LIMIT))&&<div className="k5b-results-more">
            <button type="button" disabled={loading} onClick={()=>setLimit(moreLimit)}>{loading?"Loading more…":"Load more results"}</button>
          </div>}
        </div>
      </div>
    </div>
  </section>;
}
