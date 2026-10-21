import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, MoneyDisabled, when } from "../core.jsx";

export default function Campaigns() {
  const st = useLive("/api/admin/boosts?view=campaigns");
  const act = useAct(st.reload);
  const [reason, setReason] = useState("");
  const [selId, setSelId] = useState(null);
  const [refund, setRefund] = useState(null);
  const head = <PageHead kicker="BOOST · LIFECYCLE" title="Campaigns" />;
  const sv = stateView(st, { what: "campaigns", need: "boost.read" });
  if (sv) return <>{head}{sv}</>;
  const { items, counts } = st.data;
  const sel = items.find((c) => c.code === selId) || items[0];
  const go = async (action) => {
    const r = await act.run(`/api/admin/boosts/${sel.code}/state`, { method: "POST", body: { action, reason } }, action === "stop" ? "Campaign stopped." : action === "pause" ? "Campaign paused." : "Campaign resumed.");
    if (r.ok) { setReason(""); setRefund(r.data.refund || null); }
  };
  return (
    <>
      {head}
      <div className="cardsgrid">
        {[["Approved — Not Active", counts.approved], ["Paused", counts.paused], ["Stopped", counts.stopped]].map(([l, v]) => <div className="card stat" key={l}><div className="v">{v}</div><div className="l">{l}</div></div>)}
      </div>
      <p className="hint" style={{ margin: "10px 0 0" }}>No campaign is running: paid promotion activation does not exist yet, so approved requests are not delivered to anyone.</p>
      <div style={{ height: 20 }} />
      {items.length === 0 ? <EmptyState what="campaigns" hint="Approved boost requests appear here." /> : (
        <div className="split">
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="tbl" aria-label="Campaigns">
              <thead><tr><th>Campaign</th><th>Owner</th><th>Status</th><th className="r">Budget</th></tr></thead>
              <tbody>{items.map((c) => (
                <tr key={c.code} className={"rowbtn" + (sel && sel.code === c.code ? " rowsel" : "")} tabIndex={0} onClick={() => { setSelId(c.code); act.clear(); setRefund(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelId(c.code); } }} aria-label={"Open " + c.name}>
                  <td><div className="tname">{c.name}</div><div className="tsub">{c.code}</div></td><td>{c.owner}</td>
                  <td><span className="chip soft">{c.status === "approved" ? "Approved — Not Active" : c.status === "paused" ? "Paused" : "Stopped"}</span></td><td className="r">{c.budget}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {sel && (
            <div className="card"><div className="pad">
              <strong style={{ fontSize: 18 }}>{sel.name}</strong> <span className="dim">{sel.code}</span>
              <label className="fieldlbl" htmlFor="camp-reason">Reason (required to pause or stop)</label>
              <input id="camp-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Msg m={act.msg} />
              <div className="btnrow nw" style={{ marginTop: 16 }}>
                {sel.status === "paused"
                  ? <button className="btn primary" disabled={act.busy} onClick={() => go("resume")}>Resume</button>
                  : <button className="btn" disabled={act.busy || sel.status !== "approved"} onClick={() => go("pause")}>Pause</button>}
                <button className="btn danger" disabled={act.busy || sel.status === "stopped"} onClick={() => go("stop")}>Stop</button>
              </div>
              {(refund || sel.status === "stopped") && <div style={{ marginTop: 14 }}><MoneyDisabled what="Refunding unspent budget" /></div>}
            </div></div>
          )}
        </div>
      )}
    </>
  );
}
