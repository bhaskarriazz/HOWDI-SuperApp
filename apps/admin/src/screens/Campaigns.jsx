import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, MoneyDisabled } from "../core.jsx";
import { adminSessionBoundary, holds } from "../live.js";

const states = { approved: "Approved — Not Active", paused: "Paused", stopped: "Stopped" };
const transitions = { pause: "paused", resume: "approved", stop: "stopped" };

export default function Campaigns({ grants, search = "" }) {
  const st = useLive("/api/admin/boosts?view=campaigns");
  const act = useAct(st.reload);
  const [draft, setDraft] = useState(null);
  const [selId, setSelId] = useState(null);
  const [actionCode, setActionCode] = useState(null);
  const canManage = holds(grants, "boost.manage");
  const boundary = adminSessionBoundary();
  const head = <PageHead kicker="BOOST · LIFECYCLE" title="Campaigns" />;
  const valid = Array.isArray(st.data?.items) && Object.keys(states).every((key) => Number.isSafeInteger(st.data.counts?.[key]) && st.data.counts[key] >= 0)
    && st.data.items.every((item) => item && /^BST-\d{1,8}$/.test(item.code) && Object.hasOwn(states, item.status)
      && [item.name, item.owner, item.budget].every((value) => typeof value === "string"));
  const state = st.kind === "ok" && !valid ? { kind: "error", message: "The Admin service returned an unexpected campaign list." } : st;
  const sv = stateView(state, { what: "campaigns", need: "boost.read" });
  if (sv) return <>{head}{sv}{["unavailable", "error", "invalid"].includes(state.kind) && <button type="button" className="btn" onClick={st.reload}>Retry</button>}</>;
  const { items, counts } = st.data;
  const needle = search.trim().toLowerCase();
  const rows = needle ? items.filter((item) => [item.name, item.owner, item.code].some((value) => value.toLowerCase().includes(needle))) : items;
  const sel = rows.find((c) => c.code === selId) || rows[0];
  const reason = draft?.code === sel?.code ? draft?.reason || "" : "";
  const select = (code) => { setSelId(code); setDraft(null); act.clear(); };
  const go = async (action) => {
    if (!canManage || act.busy || !sel || boundary == null || boundary !== adminSessionBoundary()) return;
    if (sel.status === "stopped" || (action === "pause" && sel.status !== "approved") || (action === "resume" && sel.status !== "paused")) return;
    const code = sel.code;
    setActionCode(code);
    const r = await act.run(`/api/admin/boosts/${code}/state`, { method: "POST", body: { action, reason: reason.trim() } },
      action === "stop" ? "Campaign stopped." : action === "pause" ? "Campaign paused." : "Campaign resumed.",
      (data) => data?.status === "success" && data.item?.code === code && data.item.status === transitions[action]);
    if (r.ok) setDraft((current) => current?.code === code ? null : current);
  };
  return (
    <>
      {head}
      <div className="cardsgrid">
        {Object.entries(states).map(([status, label]) => <div className="card stat" key={status}><div className="v">{counts[status]}</div><div className="l">{label}</div></div>)}
      </div>
      <p className="hint" style={{ margin: "10px 0 0" }}>No campaign is running: paid promotion activation does not exist yet, so approved requests are not delivered to anyone.</p>
      {(needle || items.length === 200) && <p className="hint">Search filters the latest {items.length} loaded {items.length === 1 ? "campaign" : "campaigns"}.</p>}
      <div style={{ height: 20 }} />
      {rows.length === 0 ? <EmptyState what={needle ? "matching campaigns" : "campaigns"} hint={needle ? "Try another name, owner or campaign code." : "Approved boost requests appear here."} /> : (
        <div className="split">
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="tbl" aria-label="Campaigns">
              <thead><tr><th>Campaign</th><th>Owner</th><th>Status</th><th className="r">Budget</th></tr></thead>
              <tbody>{rows.map((c) => (
                <tr key={c.code} className={"rowbtn" + (sel && sel.code === c.code ? " rowsel" : "")} tabIndex={0} onClick={() => select(c.code)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(c.code); } }} aria-label={"Open " + c.name}>
                  <td><div className="tname">{c.name}</div><div className="tsub">{c.code}</div></td><td>{c.owner}</td>
                  <td><span className="chip soft">{states[c.status]}</span></td><td className="r">{c.budget}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {sel && (
            <div className="card"><div className="pad">
              <strong style={{ fontSize: 18 }}>{sel.name}</strong> <span className="dim">{sel.code}</span>
              {!canManage && <p className="hint">Your access to campaigns is read only.</p>}
              <label className="fieldlbl" htmlFor="camp-reason">Reason (required to pause or stop)</label>
              <input id="camp-reason" className="input" value={reason} disabled={!canManage || act.busy || sel.status === "stopped"} maxLength={400} onChange={(e) => setDraft({ code: sel.code, reason: e.target.value })} />
              <Msg m={actionCode === sel.code ? act.msg : null} />
              <div className="btnrow" style={{ marginTop: 16 }}>
                {sel.status === "paused"
                  ? <button className="btn primary" disabled={!canManage || act.busy} onClick={() => go("resume")}>Resume</button>
                  : <button className="btn" disabled={!canManage || act.busy || sel.status !== "approved"} onClick={() => go("pause")}>Pause</button>}
                <button className="btn danger" disabled={!canManage || act.busy || sel.status === "stopped"} onClick={() => go("stop")}>Stop</button>
              </div>
              {sel.status === "stopped" && <div style={{ marginTop: 14 }}><MoneyDisabled what="Refunding unspent budget" /></div>}
            </div></div>
          )}
        </div>
      )}
    </>
  );
}
