import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { holds } from "../live.js";

export default function SmartViewSafety({ grants }) {
  const st = useLive("/api/admin/smartview");
  const act = useAct(st.reload);
  const tester = useAct(); // The POST evaluates without storing data.
  const canManage = holds(grants, "safety.manage");
  const actionsDisabled = !canManage || act.busy;
  const [url, setUrl] = useState(""); const [verdict, setVerdict] = useState(null);
  const [dom, setDom] = useState(""); const [why, setWhy] = useState("");
  const head = <PageHead kicker="SMARTVIEW · SAFETY" title="SmartView safety" />;
  const sv = stateView(st, { what: "SmartView safety", need: "safety.read" });
  if (sv) return <>{head}{sv}</>;
  const d = st.data;
  const test = async () => {
    if (!canManage || tester.busy || !url.trim()) return;
    const r = await tester.run("/api/admin/smartview/test", { method: "POST", body: { url } });
    setVerdict(r.ok ? r.data : null);
  };
  const post = (path, body, ok, method = "POST") => {
    if (actionsDisabled) return null;
    return act.run(path, { method, body }, ok);
  };
  return (
    <>
      {head}
      <p className="hint">Rules here are recorded and enforced when SmartView goes live. Right now they are used by the tester below{d.live ? "" : " only"}.</p>
      <div className="split">
        <div className="card"><div className="pad">
          <div className="sectionlbl">URL TESTER</div>
          <label className="fieldlbl" htmlFor="sv-url">Paste a link</label>
          <input id="sv-url" className="input" value={url} disabled={!canManage} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          <div className="btnrow" style={{ marginTop: 10 }}><button className="btn primary" disabled={!canManage || tester.busy || !url.trim()} onClick={test}>Test link</button></div>
          <Msg m={tester.msg} />
          {verdict && <p role="status" data-testid="sv-verdict" style={{ marginTop: 10, fontWeight: 600 }}><span className={"chip " + (verdict.blocked ? "danger" : "soft")}>{verdict.blocked ? "Blocked" : "OK"}</span> {verdict.verdict}</p>}
          <hr className="sep" />
          <div className="sectionlbl">RULES</div>
          {d.rules.map((r) => (
            <label className="checkline" key={r.key}><span>{r.label}</span>
              <input type="checkbox" checked={r.on} disabled={actionsDisabled} aria-label={r.label} onChange={() => post(`/api/admin/smartview/rules/${r.key}`, { on: !r.on }, "Rule updated.", "PUT")} /></label>
          ))}
          <div className="sectionlbl" style={{ marginTop: 16 }}>DOWNLOADS</div>
          <select className="input" aria-label="Download policy" value={d.downloads.value} disabled={actionsDisabled} onChange={(e) => post("/api/admin/smartview/settings/downloads", { value: e.target.value }, "Download policy updated.", "PUT")}>
            {d.downloads.options.map((o) => <option key={o}>{o}</option>)}
          </select>
        </div></div>
        <div className="card"><div className="pad">
          <div className="sectionlbl">BLOCK LIST</div>
          {d.blocked.length === 0 ? <p className="dim">No domains blocked.</p> : (
            <ul className="audit plain" aria-label="Block list">{d.blocked.map((b) => (
              <li key={b.domain}>{b.domain} · {b.kind} <button className="btn" disabled={actionsDisabled || why.trim().length < 5} title="Needs a reason below" onClick={() => post(`/api/admin/smartview/blocklist/${b.domain}/unblock`, { reason: why }, "Unblocked.")}>Unblock</button></li>
            ))}</ul>
          )}
          <label className="fieldlbl" htmlFor="sv-dom">Add a domain</label>
          <input id="sv-dom" className="input" value={dom} disabled={!canManage} onChange={(e) => setDom(e.target.value)} placeholder="example.com" />
          <label className="fieldlbl" htmlFor="sv-why">Reason (also required to unblock)</label>
          <input id="sv-why" className="input" value={why} disabled={!canManage} onChange={(e) => setWhy(e.target.value)} />
          <div className="btnrow" style={{ marginTop: 10 }}><button className="btn" disabled={actionsDisabled || !dom.trim() || why.trim().length < 5} onClick={async () => { const r = await post("/api/admin/smartview/blocklist", { domain: dom, reason: why }, "Domain blocked."); if (r?.ok) { setDom(""); setWhy(""); } }}>Block domain</button></div>
        </div></div>
        <div className="card" style={{ gridColumn: "1 / -1" }}><div className="pad">
          <div className="sectionlbl">USER REPORTS</div>
          {d.reports.length === 0 ? <EmptyState what="reports" hint="No open reports." /> : (
            <ul className="audit plain" aria-label="Open reports">{d.reports.map((r) => (
              <li key={r.code}>{r.code} · {r.domain} · "{r.quote}" · {r.reporter_label}{" "}
                <button className="btn danger" disabled={actionsDisabled} onClick={() => post(`/api/admin/smartview/reports/${r.code}/resolve`, { action: "block" }, "Domain blocked.")}>Block</button>{" "}
                <button className="btn" disabled={actionsDisabled} onClick={() => post(`/api/admin/smartview/reports/${r.code}/resolve`, { action: "dismiss" }, "Report dismissed.")}>Dismiss</button></li>
            ))}</ul>
          )}
          <div className="sectionlbl" style={{ marginTop: 16 }}>PROMPT REVIEWS</div>
          {d.prompts.length === 0 ? <p className="dim">No prompts flagged.</p> : (
            <ul className="audit plain" aria-label="Prompt reviews">{d.prompts.map((p) => (
              <li key={p.code}>{p.text} · {p.status}{p.status !== "Reviewed" && <> <button className="btn" disabled={actionsDisabled} onClick={() => post(`/api/admin/smartview/prompts/${p.code}/review`, { note: "Reviewed" }, "Marked reviewed.")}>Mark reviewed</button></>}</li>
            ))}</ul>
          )}
        </div></div>
      </div>
      <Msg m={act.msg} />
    </>
  );
}
