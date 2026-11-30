import { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { FounderDesktopHeader, FounderPillarDock } from "../v8/founder-flow/FounderDesktopShell.jsx";
import { V8UiProvider } from "../v8/V8System.jsx";
import { ZenModule } from "../v8/zen/ZenKit.jsx";
import { G01 } from "../v8/zen/home/HomeMain.jsx";
import { ZEN_HOME_EXTRA } from "../v8/zen/home/extra/index.js";
import { BZ01, BZ02, BZ03, BZ04, BZ05, BZ06 } from "../v8/zen/roles/ZenBizA.jsx";
import { BZ07, BZ08, BZ09, BZ10, BZ11, BZ12, BZD1, BZD2 } from "../v8/zen/roles/ZenBizB.jsx";
import { BZ13, BZ14 } from "../v8/zen/shop/SellerSettings.jsx";
import ZenMove from "../v8/zen/move/ZenMove.jsx";
import ZenWork from "../v8/zen/work/ZenWork.jsx";
import ZenLearn from "../v8/zen/learn/ZenLearn.jsx";
import { ROLE_ATLAS, ROLE_BY_ID, filterRoleAtlas } from "./roleAtlas.mjs";
import { createFounderFixtureApi, createFounderDemoStore, founderDemoPolicy } from "./fixtureApi.mjs";
import { JOURNEYS, advanceJourney, journeyStatus } from "./journeys.mjs";
import F1CommerceLab from "./F1CommerceLab.jsx";
import "../App.css";
import "../ux-recovery.css";
import "../howdi-theme-v8.css";
import "../howdi-shell-v2.css";
import "./role-studio.css";

const HOME_SCREENS = { G01, ...ZEN_HOME_EXTRA };
const SELLER_SCREENS = { BZ01, BZ02, BZ03, BZ04, BZ05, BZ06, BZ07, BZ08, BZ09, BZ10, BZ11, BZ12, BZ13, BZ14, BZD1, BZD2 };
const PILLARS = ["Connect", "Shop", "Spark", "Move", "Work", "Learn"];
const PILLAR_FAMILY = { "Shop business": "Shop", Move: "Move", Work: "Work", Learn: "Learn" };
const INITIAL_BOUNDARY = `role-studio-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;
const SCHOOL_KEY_PREFIX = "howdi.zen.school.space.v1.session:";

// SchoolShared uses its normal viewer-scoped convenience key. Remove only the
// Studio namespace before first render and whenever the fictional role changes.
try {
  for (let i = localStorage.length - 1; i >= 0; i -= 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(`${SCHOOL_KEY_PREFIX}role-studio-`)) localStorage.removeItem(key);
  }
} catch { /* storage disabled */ }

function ErrorBoundary({ children }) {
  return <RoleScreenBoundary>{children}</RoleScreenBoundary>;
}
class RoleScreenBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="ars-blocked" role="alert"><b>This source screen could not be mounted.</b><p>{this.state.error?.message || "A component error occurred."}</p><button type="button" onClick={() => this.setState({ error: null })}>Retry screen</button></div>;
  }
}

function rolePillar(role) { return role?.pillar || PILLAR_FAMILY[role?.family] || null; }
function displayedSource(role) { return role?.source?.split(" + ")[0] || "—"; }

function SourceOnly({ role, onBack }) {
  return <section className="ars-source-only" aria-labelledby="ars-source-title">
    <div className="ars-source-mark" aria-hidden="true">⌁</div>
    <p className="ars-kicker">SOURCE FOUND · NOT MOUNTED IN THIS STUDIO</p>
    <h1 id="ars-source-title">{role?.name || "This pillar"}</h1>
    <p>{role?.state || "The native route requires the real HOWDI application host and its session adapter."}</p>
    <dl><div><dt>Source</dt><dd><code>{displayedSource(role)}</code></dd></div><div><dt>Evidence here</dt><dd>Source inspected only; no authenticated or live backend evidence</dd></div></dl>
    <button type="button" className="ars-primary" onClick={onBack}>Return to Role Atlas</button>
  </section>;
}

function NativeDashboard({ role, sessionBoundary, apiForRole, demoStore, onOpenArea, onExit }) {
  const ctx = useMemo(() => {
    const user = { name: role?.studioId === "student" || role?.studioId === "guardian" ? "Demo learner" : "Founder demo account", public_username: "demo-role" };
    const boundary = sessionBoundary;
    const api = createFounderFixtureApi({ demoRole: role?.studioId, onCall: apiForRole, store: demoStore });
    const openDestination = (area, params = {}) => onOpenArea(area, params);
    return {
      user, authPhase: "authenticated-demo-only", authEpoch: 1, sessionBoundary: boundary,
      isCurrentBoundary: (candidate) => candidate === boundary,
      isLiveInstance: () => true, isLiveGuest: () => false,
      apiBase: "", api, headers: () => ({}),
      area: role?.area, entry: role?.entry, entryParams: role?.entryParams || {}, resume: false,
      hasExit: true, exit: onExit,
      openArea: openDestination, openZen: openDestination, openNative: openDestination,
      openRoute: () => onOpenArea("connect", {}), requireLogin: () => {},
      signOut: () => {}, openAccount: () => {}, openProfileEditor: () => {}, openThemeStudio: () => {},
    };
  }, [role, sessionBoundary, apiForRole, demoStore, onOpenArea, onExit]);

  if (!role?.area || ["connect", "spark", "admin"].includes(role.area)) return <SourceOnly role={role} onBack={onExit} />;
  if (role.area === "home") return <ZenModule key={`${role.studioId}:${role.entry}`} area="home" initial={role.entry || "G01"} ctx={ctx} screens={HOME_SCREENS} />;
  if (role.area === "shop") return <ZenModule key={`${role.studioId}:${role.entry}`} area="shop" initial={role.entry || "SH01"} ctx={ctx} screens={SELLER_SCREENS} />;
  if (role.area === "move") return <ZenMove key={`${role.studioId}:${role.entry}`} initial={role.entry || "M01"} ctx={ctx} />;
  if (role.area === "work") return <ZenWork key={`${role.studioId}:${role.entry}`} initial={role.entry || "W01"} ctx={ctx} />;
  if (role.area === "learn") return <ZenLearn key={`${role.studioId}:${role.entry}`} ctx={ctx} initial={role.entry || "L01"} />;
  return <SourceOnly role={role} onBack={onExit} />;
}

function RoleCard({ role, selected, onSelect }) {
  return <button type="button" className={`ars-role-card${selected ? " selected" : ""}`} onClick={() => onSelect(role.studioId)} aria-pressed={selected} data-role-id={role.studioId}>
    <span className="ars-role-glyph" aria-hidden="true">{role.family === "Learn" ? "L" : role.family === "Move" ? "M" : role.family === "Work" ? "W" : role.family === "Protected Admin" ? "A" : role.family === "Organization" ? "O" : role.family === "Connect" ? "C" : "S"}</span>
    <span className="ars-role-copy"><b>{role.name}</b><small>{role.persona || role.scope}</small><small>{role.dashboard || "Protected route"}</small></span>
    <span className={`ars-grade ${role.mount === "mounted" ? "available" : "blocked"}`}>{role.mount === "mounted" ? "View source screen" : "Source only"}</span>
  </button>;
}

function RoleAtlas({ selectedId, onSelect, query, setQuery, family, setFamily }) {
  const results = useMemo(() => filterRoleAtlas(query, family), [query, family]);
  const families = ["All", ...new Set(ROLE_ATLAS.map((r) => r.family))];
  return <section className="ars-atlas" aria-labelledby="ars-atlas-title">
    <div className="ars-page-heading"><div><p className="ars-kicker">ROLE ATLAS · APPROVED IDENTITY CROSSWALK</p><h1 id="ars-atlas-title">After-login experiences</h1><p>Choose a fictional role account to inspect the corresponding existing HOWDI React screen.</p></div><span className="ars-source-chip">{results.length} catalogue entries</span></div>
    <div className="ars-atlas-controls"><label className="ars-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search roles, personas or verticals" aria-label="Search role atlas" /></label><label className="ars-filter"><span>Group</span><select value={family} onChange={(e) => setFamily(e.target.value)} aria-label="Filter by role group">{families.map((name) => <option key={name}>{name}</option>)}</select></label></div>
    {results.length ? <div className="ars-role-grid">{results.map((role) => <RoleCard key={role.studioId} role={role} selected={selectedId === role.studioId} onSelect={onSelect} />)}</div> : <div className="ars-empty">No role matches that search. Clear the search or select another group.</div>}
  </section>;
}

function JourneyLab({ journeyId, setJourneyId, index, setIndex }) {
  const journey = JOURNEYS.find((x) => x.id === journeyId) || JOURNEYS[0];
  const step = journey.steps[index];
  const branchOptions = [
    ["shop-cod", "Customer cancels before checkout", "CANCELLED (demo only)"],
    ["shop-cod", "Merchant rejects request", "REJECTED (demo only)"],
    ["work-task", "Worker declines task", "DECLINED (demo only)"],
    ["move-trip", "Driver rejects request", "REJECTED (demo only)"],
    ["organization", "Reviewer requests correction", "NEEDS CORRECTION (demo only)"],
  ].filter(([id]) => id === journey.id);
  const [branch, setBranch] = useState("");
  useEffect(() => { setBranch(""); }, [journeyId]);
  return <section className="ars-journey" aria-labelledby="ars-journey-title">
    <div className="ars-page-heading"><div><p className="ars-kicker">JOURNEY LAB · LOCAL-ONLY SIMULATION</p><h1 id="ars-journey-title">Walk through a full lifecycle</h1><p>Each click advances an in-memory demonstration timeline. No API, account, order, job, booking, attendance record or money is changed.</p></div><span className="ars-source-chip">No server writes</span></div>
    <label className="ars-filter ars-journey-picker"><span>Journey</span><select value={journey.id} onChange={(e) => { setJourneyId(e.target.value); setIndex(0); }}>{JOURNEYS.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
    <div className="ars-journey-summary"><div><small>{journey.family} · {journey.grade}</small><h2>{journey.title}</h2><p>{journey.route}</p></div><div className="ars-journey-state"><small>Current stage</small><b>{branch || journeyStatus(journey, index)}</b></div></div>
    <p className="ars-money-gate"><b>Safety gate</b> · {journey.money}</p>
    <ol className="ars-timeline">{journey.steps.map((item, i) => <li key={`${i}-${item.event}`} className={i < index ? "done" : i === index ? "current" : "future"}><span className="ars-timeline-dot" aria-hidden="true">{i < index ? "✓" : i + 1}</span><div className="ars-timeline-body"><small>{item.actor} · {item.state}</small><b>{item.event}</b><p>{item.note}</p></div>{i === index && !branch && <span className="ars-live-tag">Current</span>}</li>)}</ol>
    <div className="ars-journey-actions"><button type="button" className="ars-primary" disabled={Boolean(branch) || index >= journey.steps.length - 1} onClick={() => setIndex((v) => advanceJourney(journey, v))}>{index >= journey.steps.length - 1 ? "Journey demo complete" : "Advance demo state"}</button><button type="button" className="ars-secondary" onClick={() => { setIndex(0); setBranch(""); }}>Reset journey</button>{branchOptions.length > 0 && <label className="ars-filter"><span>Alternative branch</span><select value={branch} onChange={(e) => { setBranch(e.target.value); if (e.target.value) setIndex(0); }}><option value="">Choose an outcome</option>{branchOptions.map(([, label, state]) => <option key={state} value={state}>{label}</option>)}</select></label>}</div>
    <div className="ars-local-note" role="status"><b>Simulation boundary:</b> role names, actors and timeline events exist only in this page’s React state and disappear on refresh.</div>
  </section>;
}

function EvidenceMatrix() {
  const grades = ["SOURCE — component/API found in this branch", "SYNTHETIC-MOUNTED — source screen shown with fictional read-only fixtures", "AUTHENTICATED DISPOSABLE PG — not performed", "HOSTED VERIFIED — not performed", "FOUNDER APPROVED — pending Founder review", "RELEASE ACCEPTED — not granted"];
  return <section className="ars-matrix" aria-labelledby="ars-matrix-title"><div className="ars-page-heading"><div><p className="ars-kicker">EVIDENCE STATUS · DO NOT CONFLATE GRADES</p><h1 id="ars-matrix-title">What this studio proves</h1><p>Role entry in the catalogue is not authentication, role authorization or launch readiness.</p></div></div><div className="ars-grade-grid">{grades.map((g, i) => <article key={g} className={i === 0 || i === 1 ? "reached" : "pending"}><span>{i + 1}</span><p>{g}</p></article>)}</div><div className="ars-matrix-rows"><h2>Current execution matrix</h2>{ROLE_ATLAS.map((r) => <article key={r.studioId}><b>{r.name}</b><span>{r.mount === "mounted" ? "SOURCE + SYNTHETIC-MOUNTED" : r.mount === "source-only" ? "SOURCE ONLY" : "BLOCKED — protected Admin"}</span><small>{r.state}</small></article>)}</div></section>;
}

function PillarOnly({ pillar, onBack }) {
  const role = ROLE_ATLAS.find((candidate) => rolePillar(candidate) === pillar && candidate.mount === "mounted");
  return <SourceOnly role={{ name: `${pillar} pillar`, source: role?.source, state: pillar === "Connect" ? "Connect is App-owned and requires the real App authentication/session adapter. It is intentionally not impersonated in this isolated studio." : pillar === "Spark" ? "Spark conversation streaming includes a direct authenticated stream path. The live stream is intentionally not invoked by this demo." : `Open the matching fictional role from the Role Atlas to view its actual source screen. The global navigation is unchanged.` }} onBack={onBack} />;
}

function App() {
  const [theme, setTheme] = useState("light");
  const [mode, setMode] = useState("atlas");
  const [selectedId, setSelectedId] = useState("personal");
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("All");
  const [journeyId, setJourneyId] = useState("shop-cod");
  const [journeyIndex, setJourneyIndex] = useState(0);
  const [pillarView, setPillarView] = useState("");
  const [apiCalls, setApiCalls] = useState([]);
  const demoStoreRef = useRef(null);
  if (!demoStoreRef.current) demoStoreRef.current = createFounderDemoStore();
  const [headerHeight, setHeaderHeight] = useState(68);
  const headerRef = useRef(null);
  const role = ROLE_BY_ID[selectedId] || ROLE_BY_ID.personal;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.body.dataset.roleStudio = "true";
    return () => { delete document.body.dataset.roleStudio; };
  }, [theme]);
  useEffect(() => {
    if (!headerRef.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setHeaderHeight(Math.round(entry.contentRect.height) || 68));
    observer.observe(headerRef.current);
    setHeaderHeight(Math.round(headerRef.current.getBoundingClientRect().height) || 68);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => {
    try { localStorage.removeItem(`${SCHOOL_KEY_PREFIX}${INITIAL_BOUNDARY}`); } catch { /* storage disabled */ }
  }, [selectedId]);

  const onApiCall = useCallback(({ path, method }) => setApiCalls((calls) => [{ path, method, at: Date.now() }, ...calls].slice(0, 20)), []);
  const enterRole = useCallback((id) => { setSelectedId(id); setPillarView(""); setMode("dashboard"); }, []);
  const returnToAtlas = useCallback(() => { setPillarView(""); setMode("atlas"); }, []);
  const onOpenArea = useCallback((area) => {
    if (area === "home" || area === "G01") { enterRole("personal"); return; }
    if (area === "connect" || area === "spark" || area === "works" || area === "myhowdi" || area === "profile" || area === "notifications" || area === "search") {
      setPillarView(area === "works" ? "Work" : area === "myhowdi" || area === "profile" ? "My HOWDI" : area === "notifications" ? "Notifications" : area === "search" ? "Search" : area[0].toUpperCase() + area.slice(1));
      setMode("pillar"); return;
    }
    if (area === "shop") { enterRole(role.family === "Shop business" ? role.studioId : "seller"); return; }
    if (area === "move") { enterRole(role.area === "move" ? role.studioId : "rider"); return; }
    if (area === "work" || area === "works") { enterRole(role.area === "work" ? role.studioId : "worker"); return; }
    if (area === "learn") { enterRole(role.area === "learn" ? role.studioId : "student"); return; }
    setPillarView(String(area || "Home")); setMode("pillar");
  }, [enterRole, role]);
  const onOpenNative = useCallback((destination, value) => {
    if (destination === "home") { enterRole("personal"); return; }
    if (destination === "search") { setQuery(String(value || "")); setMode("atlas"); return; }
    if (destination === "notifications" || destination === "myhowdi") { setPillarView(destination === "myhowdi" ? "My HOWDI" : "Notifications"); setMode("pillar"); return; }
    onOpenArea(destination);
  }, [enterRole, onOpenArea]);
  const activePillar = mode === "dashboard" ? rolePillar(role) : mode === "pillar" ? pillarView : "";
  const demoSourceMode = mode === "dashboard" && role.mount === "mounted";
  const selectedJourney = JOURNEYS.find((x) => x.id === journeyId) || JOURNEYS[0];

  const navTabs = <div className="ars-tabs" role="tablist" aria-label="Founder Studio sections">
    {[['atlas', 'Role Atlas'], ['journey', 'Journey Lab'], ['commerce', 'Shop & Business OS'], ['matrix', 'Status matrix']].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={mode === key || (key === "atlas" && mode === "dashboard")} onClick={() => { setMode(key); setPillarView(""); }}>{label}</button>)}
  </div>;

  return <div className={`howdi-founder-shell fhv-workspace ars-root${theme === "dark" ? " dark" : ""}`}>
    <div ref={headerRef}><FounderDesktopHeader onOpenNative={onOpenNative} theme={theme} onThemeChange={setTheme} /></div>
    {mode !== "dashboard" && <div className="howdi-founder-pillar-host ars-main">
      <div className="ars-notice" role="note"><b>FOUNDER DEMO · FICTIONAL ROLE DATA</b><span>No authentication, role grant, API write, live COD, transaction or financial ledger. `MONEY_DISABLED=true`.</span></div>
      <div className="ars-topline"><div><p className="ars-kicker">HOWDI · ISSUE #145</p><h1>All-Role Experience Studio</h1><p>Explore existing after-login screens, role dependencies and safe synthetic journeys.</p></div><div className="ars-demo-account"><span className="ars-avatar">H</span><span><b>Founder demo account</b><small>Role selection is local to this page</small></span></div></div>
      {navTabs}
      {mode === "atlas" && <RoleAtlas selectedId={selectedId} onSelect={enterRole} query={query} setQuery={setQuery} family={family} setFamily={setFamily} />}
      {mode === "journey" && <JourneyLab journeyId={journeyId} setJourneyId={setJourneyId} index={journeyIndex} setIndex={setJourneyIndex} />}
      {mode === "commerce" && <F1CommerceLab onOpenVendorSource={() => enterRole("seller")} />}
      {mode === "matrix" && <EvidenceMatrix />}
    </div>}
    {mode === "dashboard" && <>
      <div className="ars-mounted-toolbar" style={{ top: `${headerHeight}px` }}>
        <button type="button" onClick={returnToAtlas} aria-label="Return to Role Atlas">← <span>Role Atlas</span></button>
        <label><span>Fictional role</span><select aria-label="Switch fictional role" value={selectedId} onChange={(event) => enterRole(event.target.value)}>{ROLE_ATLAS.map((r) => <option key={r.studioId} value={r.studioId}>{r.name}</option>)}</select></label>
        <span className="ars-mounted-label">{role.studioId === "rider" || role.studioId === "driver" ? "PREVIEW · MOVE GATE CLOSED" : demoSourceMode ? "SOURCE + SYNTHETIC-MOUNTED" : role.mount === "blocked" ? "PROTECTED · NOT IMPERSONATED" : "SOURCE ONLY"}</span>
      </div>
      <div className="howdi-founder-pillar-host ars-mounted" key={`${role.studioId}:${INITIAL_BOUNDARY}`} style={{ "--ars-header-height": `${headerHeight}px` }}>
        <div className="ars-mounted-banner" role="note"><b>Fictional {role.name} view</b><span>TEST / SYNTHETIC · fixture edits stay in page memory and reset on refresh. No real account, permission grant or server write.</span><button type="button" aria-label="Return to Role Atlas" onClick={returnToAtlas}>Close</button></div>
        <ErrorBoundary><NativeDashboard role={role} sessionBoundary={INITIAL_BOUNDARY} apiForRole={onApiCall} demoStore={demoStoreRef.current} onOpenArea={onOpenArea} onExit={returnToAtlas} /></ErrorBoundary>
      </div>
    </>}
    {mode === "pillar" && <div className="howdi-founder-pillar-host ars-main"><div className="ars-notice"><b>FOUNDER DEMO · NO ACCOUNT IMPERSONATION</b><span>Protected route entry is not simulated.</span></div><PillarOnly pillar={pillarView} onBack={returnToAtlas} /></div>}
    <FounderPillarDock active={activePillar || ""} onOpenNative={onOpenNative} />
    {mode === "journey" && <aside className="ars-api-inspector" aria-label="Fixture API activity"><b>Fixture API calls</b><span>Dashboard source reads only · {apiCalls.length} logged · zero writes</span>{apiCalls.slice(0, 3).map((call, i) => <code key={`${call.path}-${i}`}>{call.method} {call.path}</code>)}</aside>}
    {mode === "dashboard" && <aside className="ars-fixture-chip" aria-live="polite"><b>API fixture mode</b><span>{apiCalls.slice(0, 2).map((c) => `${c.method} ${c.path}`).join(" · ") || "Waiting for source screen read"}</span></aside>}
    <div className="ars-sr" aria-live="polite">{mode === "journey" ? `${selectedJourney.title}. ${journeyStatus(selectedJourney, journeyIndex)}.` : ""}</div>
    <footer className="ars-footer">{founderDemoPolicy.writes} Evidence is SYNTHETIC-MOUNTED unless the matrix says otherwise. No release acceptance is implied.</footer>
  </div>;
}

createRoot(document.getElementById("role-studio-root")).render(<V8UiProvider><App /></V8UiProvider>);
