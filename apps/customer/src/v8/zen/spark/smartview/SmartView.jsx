// SmartView SV01–SV12 (Zen V2; frames SV01–SV12 of ZEN-V2-GALLERY-20261012 — every frame is a Preview).
// SmartView has NO page-reading backend yet. What is real here is on-device only:
//   · address check (private-network / HPay-lookalike / unencrypted / download) — simple rules, not a security scan
//   · tabs, history, collections and the history switches — stored on this device ("howdi.zen.smartview")
//   · Open in your browser (leaves HOWDI), Copy link
// Not available (shown inactive, never faked): page preview/reader, Spark summary, Source Lens, translation, read aloud,
// floating window, web search, sending a page to Shop/Learn/Connect/Work, site permissions.
// No Shop write, payment action or provider call lives here. No network request is made by this module.
import { useState } from "react";
import { ReportLinkSheet } from "../bridge/BridgeParts.jsx";
import { ZI, ZBtn, ZNote, ZPill, ZToggle, ZChips } from "../../ZenKit.jsx";
import { Page, Head, lsGet, lsSet } from "../../home/homeShared.jsx";
import { SV_KEY, EMPTY, classify, titleOf, addHistory, openTab, closeTab, saveLink, newCollection, sanitise, isPrivateHost } from "./svLogic.mjs";

const load = () => sanitise(lsGet(SV_KEY, null));
function useSv() { const [st, setSt] = useState(load); const set = (fn) => setSt((s) => { const n = typeof fn === "function" ? fn(s) : fn; lsSet(SV_KEY, n); return n; }); return [st, set]; }
const IC = { alert: ZI.alert, lock: ZI.lock, copy: ZI.doc, download: ZI.download };
const Prev = () => <ZPill>Preview</ZPill>;
const Soon = ({ title, sub = "Not available yet" }) => <div className="zk-row off" data-soon="1" aria-disabled="true"><span className="zk-rt"><b>{title}</b><small>{sub}</small></span></div>;
const openOut = (url) => { try { const c = classify(url); if (c.kind === "url" && c.verdict === "ok") window.open(c.url, "_blank", "noopener,noreferrer"); } catch { /* blocked popup */ } };
const copy = async (text, say) => { try { await navigator.clipboard.writeText(text); say?.("Link copied."); } catch { say?.("Couldn't copy the link."); } };
const Bar = ({ c, tabs, back }) => <div className="sv-bar"><button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><span className={`sv-url${c?.verdict && c.verdict !== "ok" ? " bad" : ""}`}>{c?.verdict === "ok" ? ZI.lock : ZI.alert}<b>{c?.host || "New tab"}</b></span><span className="sv-count" aria-label={`${tabs} tabs`}>{tabs}</span></div>;

// SV01 ------------------------------------------------------------------------------------------------------------------
export function SV01({ go, back, ctx, say, params }) {
  const [st, set] = useSv(); const [q, setQ] = useState(String(params?.q || ""));
  const c = classify(q); const saved = st.collections.reduce((n, x) => n + x.links.length, 0);
  const openIt = () => { if (c.kind !== "url") return; set((s) => addHistory(openTab(s, c), c)); go(c.verdict === "ok" ? "SV02" : c.verdict === "unsupported" ? "SV10" : "SV09", { url: c.url }); };
  return (
    <Page id="SV01" bare>
      <Head title="SmartView" onBack={back} pill={<Prev />} />
      <form className="zk-card sv-entry" onSubmit={(e) => { e.preventDefault(); openIt(); }}>
        <label className="zk-search sv-field">{ZI.search}<input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Address or search" placeholder="Search or type a web address" autoCapitalize="none" autoCorrect="off" inputMode="url" /></label>
        {c.kind === "url" && <button type="submit" className="zk-row" data-testid="SV01-verdict"><span className="zk-ric tile">{c.verdict === "ok" ? ZI.globe : ZI.alert}</span><span className="zk-rt"><b>{c.verdict === "ok" ? "Looks like a website — checking first" : c.verdict === "unsupported" ? "This one needs features SmartView doesn't have" : "SmartView won't open this safely"}</b><small>{c.host} · checked on this device</small></span><span className="zk-rch">{ZI.chev}</span></button>}
        <Soon title="Search the web instead" sub="Web search isn't available yet" />
        <div className="sv-chips"><button type="button" className="zk-chip" onClick={() => ctx.openZen?.("spark", "SP02", { q })}>{ZI.spark} Ask Spark</button><button type="button" className="zk-chip" onClick={() => { set((s) => openTab(s, { url: "", host: "" }, true)); go("SV07"); }}>{ZI.eye} Private tab</button></div>
      </form>
      <div className="zh-sec2"><h2 style={{ fontSize: 19, fontWeight: 800 }}>Recent</h2><button type="button" className="zq-change" onClick={() => go("SV11")}>History</button></div>
      <div className="zk-card zk-list" data-testid="SV01-recent">
        {st.history.slice(0, 3).map((h) => <button type="button" key={h.url} className="zk-row" onClick={() => { const k = classify(h.url); go(k.verdict === "ok" ? "SV02" : "SV09", { url: h.url }); }}><span className="zk-ric tile">{(h.title || "?")[0].toUpperCase()}</span><span className="zk-rt"><b>{h.title}</b><small>{h.url.replace(/^https?:\/\//, "").slice(0, 40)}</small></span><span className="zk-rch">{ZI.chev}</span></button>)}
        {!st.history.length && <p className="zv-none" style={{ border: 0 }}>{st.saveHistory ? "Pages you open will show here." : "History is off."}</p>}
      </div>
      <div className="zh-two"><button type="button" className="zk-card sv-tile" onClick={() => go("SV08")}>{ZI.star}<b>Collections</b><small>{saved} saved</small></button><button type="button" className="zk-card sv-tile" onClick={() => go("SV07")}>{ZI.doc}<b>Open tabs</b><small>{st.tabs.length} open</small></button></div>
      <ZNote icon={ZI.shield}>Addresses are checked on this device before they open. Spark only reads a page when you ask.</ZNote>
    </Page>
  );
}

// SV02 ------------------------------------------------------------------------------------------------------------------
export function SV02({ go, back, say, params, ctx }) {
  const [st, set] = useSv(); const c = classify(params?.url); const [saved, setSaved] = useState(false); const [reporting, setReporting] = useState(false);
  const save = () => { set((s) => saveLink(s, s.collections[0].name, { url: c.url, title: titleOf(c) })); setSaved(true); say?.("Saved to Saved links."); };
  return (
    <Page id="SV02" bare>
      <Bar c={c} tabs={st.tabs.length} back={back} />
      <p className="sv-meta"><Prev /> Checked on this device — not a full security scan</p>
      <div className="zk-card" data-testid="SV02-page"><div className="zh-center zv-center"><div className="zh-ico-c">{ZI.globe}</div><h2>{c.host}</h2><p>Showing the page inside HOWDI isn't available yet. You can open it in your browser.</p></div></div>
      <div className="zk-card sv-tools" role="toolbar" aria-label="Page tools">
        <button type="button" className="off" data-soon="1" aria-disabled="true">{ZI.doc}<span>Reader</span></button>
        <button type="button" className="off" data-soon="1" aria-disabled="true">{ZI.spark}<span>Ask Spark</span></button>
        <button type="button" className="off" data-soon="1" aria-disabled="true">{ZI.globe}<span>Translate</span></button>
        <button type="button" onClick={save} disabled={saved}>{ZI.star}<span>{saved ? "Saved" : "Save"}</span></button>
        <button type="button" onClick={() => copy(c.url, say)}>{ZI.share}<span>Copy link</span></button>
      </div>
      <button type="button" className="zk-row sv-open" onClick={() => openOut(c.url)}><span className="zk-rt"><b>Open in browser</b></span><small>Leaves HOWDI</small></button>
      <button type="button" className="zk-row sv-open" data-testid="SV02-report" onClick={() => setReporting(true)}><span className="zk-rt"><b>Report this link</b></span><small>Tell HOWDI</small></button>
      {reporting && <ReportLinkSheet ctx={ctx} url={c.url || params?.url} say={say} onClose={() => setReporting(false)} />}
    </Page>
  );
}

// SV03 Reader · SV04 Dual view · SV05 Language · SV06 Floating — need page content / Spark / translation: inactive, honest.
const Needs = ({ id, title, back, say, params, what, children }) => {
  const c = classify(params?.url);
  return (
    <Page id={id} bare>
      <Bar c={c.kind === "url" ? c : { host: "SmartView", verdict: "ok" }} tabs={load().tabs.length} back={back} />
      <div className="zk-card"><div className="zh-center zv-center"><div className="zh-ico-c">{ZI.spark}</div><h2>{title}</h2><p>{what} isn't available yet. Nothing was read, translated or shared.</p><Prev /></div></div>
      {children}
      {c.kind === "url" && c.verdict === "ok" && <ZBtn kind="sec" onClick={() => openOut(c.url)}>Open in your browser</ZBtn>}
      <ZBtn onClick={back}>Back</ZBtn>
    </Page>
  );
};
export const SV03 = (p) => <Needs id="SV03" title="Reader view" what="Reader view and the Spark summary" {...p} />;
export const SV04 = (p) => <Needs id="SV04" title="Source Lens" what="Comparing a page with other sources" {...p}><div className="zk-card zk-list zv-grp"><Soon title="Show differences" sub="Spark compares sources · not available yet" /></div></Needs>;
export const SV05 = (p) => <Needs id="SV05" title="Read it your way" what="Translation, simple language and read aloud" {...p}><div className="zk-card zk-list zv-grp"><div className="zk-row off" data-soon="1" aria-disabled="true"><span className="zk-rt"><b>Simple language</b><small>Short sentences, everyday words</small></span><ZToggle on={false} disabled label="Simple language" /></div></div></Needs>;
export const SV06 = (p) => <Needs id="SV06" title="Floating window" what="Keeping a page floating while you use HOWDI" {...p} />;

// SV07 Tabs -------------------------------------------------------------------------------------------------------------
export function SV07({ go, back }) {
  const [st, set] = useSv();
  return (
    <Page id="SV07" bare>
      <Head title="Tabs" onBack={back} pill={<span className="zh-new">{st.tabs.length} open</span>} />
      {st.tabs.length === 0 && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.doc}</div><h2>No tabs open</h2><p>Open a web address and it will wait here.</p></div>}
      <div className="sv-grid" data-testid="SV07-tabs">{st.tabs.map((t) => <div key={t.id} className={`zk-card sv-tab${t.priv ? " priv" : ""}`}><div className="sv-tabh"><button type="button" className="sv-tabt" onClick={() => { const c = classify(t.url); if (c.kind === "url") go(c.verdict === "ok" ? "SV02" : "SV09", { url: t.url }); else go("SV01"); }}>{t.priv ? "Private tab" : t.title}</button><button type="button" aria-label={`Close ${t.title}`} onClick={() => set((s) => closeTab(s, t.id))}>{ZI.x || "×"}</button></div><small>{t.priv ? "Not saved to history" : t.url.replace(/^https?:\/\//, "").slice(0, 28)}</small></div>)}</div>
      <div className="zh-two"><ZBtn onClick={() => go("SV01")}>New tab</ZBtn><ZBtn kind="sec" onClick={() => { set((s) => openTab(s, { url: "", host: "" }, true)); }}>Private tab</ZBtn></div>
      <div className="zk-card zk-list zv-grp"><Soon title="Restore session" sub="Restoring last night's tabs isn't available yet" /></div>
    </Page>
  );
}

// SV08 Collections ------------------------------------------------------------------------------------------------------
export function SV08({ go, back, say }) {
  const [st, set] = useSv(); const [cur, setCur] = useState(0); const [name, setName] = useState(""); const col = st.collections[Math.min(cur, st.collections.length - 1)];
  return (
    <Page id="SV08" bare>
      <Head title="Collections" onBack={back} pill={<Prev />} />
      <ZChips items={st.collections.map((c, i) => [String(i), `${c.name} · ${c.links.length}`])} value={String(cur)} onChange={(v) => setCur(Number(v))} />
      <form className="rowf" onSubmit={(e) => { e.preventDefault(); set((s) => newCollection(s, name)); setName(""); }}><input className="zk-input" aria-label="New collection name" placeholder="New collection" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} /><ZBtn full={false} disabled={!name.trim()}>Add</ZBtn></form>
      <div className="zh-sec2"><h2 style={{ fontSize: 19, fontWeight: 800 }}>{col.name}</h2></div>
      <div className="zk-card zk-list" data-testid="SV08-links">{col.links.map((l) => <button type="button" key={l.url} className="zk-row" onClick={() => go("SV02", { url: l.url })}><span className="zk-rt"><b>{l.title}</b><small>{l.url.replace(/^https?:\/\//, "").slice(0, 40)}</small></span><span className="zk-rch">{ZI.chev}</span></button>)}{!col.links.length && <p className="zv-none" style={{ border: 0 }}>Nothing saved here yet. Save a page from SmartView.</p>}</div>
      <ZNote icon={ZI.shield}>Kept on this device until you delete. Private to you. Spark reads these only when you ask.</ZNote>
      <ZBtn kind="sec" className="sv-del" onClick={() => { set((s) => ({ ...s, collections: EMPTY().collections })); setCur(0); say?.("Collections deleted."); }}>Delete all</ZBtn>
    </Page>
  );
}

// SV09 Unsafe -----------------------------------------------------------------------------------------------------------
export function SV09({ back, say, params, ctx }) {
  const c = classify(params?.url); const [reporting, setReporting] = useState(false);
  return (
    <Page id="SV09" bare>
      <Bar c={c} tabs={load().tabs.length} back={back} />
      <div className="zk-card sv-warn" data-testid="SV09-warn"><span className="zk-ric tile">{ZI.alert}</span><Prev /><small className="zq-kick" style={{ color: "#b42318" }}>{c.verdict === "blocked" ? "BLOCKED BY SMARTVIEW" : "SMARTVIEW WARNS"}</small><h1 className="zq-h">{c.verdict === "blocked" ? "SmartView won't open this" : "This page may not be safe"}</h1><code className="sv-host">{c.host || params?.url}</code></div>
      <div className="zk-card zk-list zv-grp">{c.reasons.map((r) => <div key={r.title} className="zk-row"><span className="zk-ric tile">{IC[r.icon] || ZI.alert}</span><span className="zk-rt"><b>{r.title}</b><small>{r.sub}</small></span></div>)}</div>
      <p className="sv-meta">{ZI.shield} These are on-device checks. A page that passes them can still be unsafe.</p>
      <ZBtn onClick={back}>Go back to safety</ZBtn>
      <ZBtn kind="sec" onClick={() => setReporting(true)}>Report this link</ZBtn>
      {reporting && <ReportLinkSheet ctx={ctx} url={c.url || params?.url} say={say} onClose={() => setReporting(false)} />}
    </Page>
  );
}

// SV10 Unsupported ------------------------------------------------------------------------------------------------------
export function SV10({ back, say, params, ctx }) {
  const c = classify(params?.url); const [reporting, setReporting] = useState(false);
  return (
    <Page id="SV10" bare>
      <Bar c={c} tabs={load().tabs.length} back={back} />
      <div className="zk-card"><div className="zh-center zv-center"><div className="zh-ico-c">{ZI.doc}</div><h1 className="zq-h" style={{ fontSize: 24 }}>This page needs features SmartView doesn't support yet</h1><p>{c.reasons[0]?.sub || "Your own browser can finish it safely."}</p><Prev /></div></div>
      <ZBtn onClick={() => openOut(c.url)}>Open in your browser</ZBtn>
      <ZBtn kind="sec" onClick={() => copy(c.url, say)}>Copy link</ZBtn>
      <ZBtn kind="sec" className="off" data-soon="1" aria-disabled="true">Ask Spark about it</ZBtn>
      <ZBtn kind="sec" onClick={() => setReporting(true)}>Report this link</ZBtn>
      {reporting && <ReportLinkSheet ctx={ctx} url={c.url || params?.url} say={say} onClose={() => setReporting(false)} />}
      <p className="sv-meta">{ZI.shield} Spark can't read this page yet, and it never pays for you.</p>
    </Page>
  );
}

// SV11 History ----------------------------------------------------------------------------------------------------------
export function SV11({ go, back, say }) {
  const [st, set] = useSv(); const day = (t) => new Date(t).toDateString() === new Date().toDateString() ? "TODAY" : "EARLIER";
  const groups = ["TODAY", "EARLIER"].map((g) => [g, st.history.filter((h) => day(h.at) === g)]).filter(([, l]) => l.length);
  return (
    <Page id="SV11" bare>
      <Head title="History" onBack={back} pill={<Prev />} />
      {groups.map(([g, list]) => <div key={g} className="zk-card zk-list zv-grp"><div className="zv-lab">{g}</div>{list.map((h) => <button type="button" key={h.url} className="zk-row" onClick={() => { const k = classify(h.url); go(k.verdict === "ok" ? "SV02" : "SV09", { url: h.url }); }}><span className="zk-ric tile">{(h.title || "?")[0].toUpperCase()}</span><span className="zk-rt"><b>{h.title}</b><small>{h.url.replace(/^https?:\/\//, "").slice(0, 36)}</small></span><span className="zh-time">{new Date(h.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span></button>)}</div>)}
      {!groups.length && <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.clock}</div><h2>No history</h2><p>{st.saveHistory ? "Pages you open will show here." : "History is turned off."}</p></div>}
      <div className="zk-card zk-list zv-grp" data-testid="SV11-switches">
        <div className="zk-row"><span className="zk-rt"><b>Save history</b></span><ZToggle on={st.saveHistory} onChange={(v) => set((s) => ({ ...s, saveHistory: v }))} label="Save history" /></div>
        <div className="zk-row"><span className="zk-rt"><b>Clear on exit</b></span><ZToggle on={st.clearOnExit} onChange={(v) => set((s) => ({ ...s, clearOnExit: v }))} label="Clear on exit" /></div>
      </div>
      <ZNote icon={ZI.eye}>Private tabs leave no history and Spark never reads them. Sites you visit can still see you.</ZNote>
      <div className="zk-card zk-list zv-grp"><Soon title="Site permissions" sub="Location and downloads per site · not available yet" /></div>
      <button type="button" className="zq-change sv-clear" onClick={() => { set((s) => ({ ...s, history: [] })); say?.("History cleared."); }}>{ZI.trash} Clear history</button>
    </Page>
  );
}

// SV12 Actions ----------------------------------------------------------------------------------------------------------
export function SV12({ back, params }) {
  const c = classify(params?.url); const rows = [["Add materials to Bag", "Shop · saved items you choose", "Shop"], ["Save course idea", "Learn · add to your Skill Journey", "Learn"], ["Share to Connect", "Connect · draft in Creator Studio", "Connect"], ["Ask a worker", "Work · a maker to finish the edges", "Work"]];
  return (
    <Page id="SV12" bare>
      <div className="zk-head"><div className="l"><button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><div className="t"><small className="zq-kick">FROM THIS PAGE</small><h1>{c.host || "This page"}</h1></div></div><div className="r"><Prev /></div></div>
      <div className="zk-card zk-list zv-grp" data-testid="SV12-actions">{rows.map(([t, s, d]) => <div key={t} className="zk-row off" data-soon="1" aria-disabled="true"><span className="zk-rt"><b>{t}</b><small>{s}</small><small>Allow SmartView to send this to {d}? · not available yet</small></span><ZToggle on={false} disabled label={`Allow SmartView to send this to ${d}`} /></div>)}</div>
      <ZNote icon={ZI.shield}>Nothing leaves SmartView until you allow it. Sending a page to another HOWDI area isn't available yet, so nothing is sent.</ZNote>
      <ZBtn onClick={back}>Continue</ZBtn>
    </Page>
  );
}

export const SCREENS = { SV01, SV02, SV03, SV04, SV05, SV06, SV07, SV08, SV09, SV10, SV11, SV12 };
