import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, IconLock, useAct, Msg, when } from "../core.jsx";

export default function Subscriptions({ grants }) {
  const st = useLive("/api/admin/subscriptions");
  const act = useAct(st.reload);
  const [sel, setSel] = useState("plus");
  const [draft, setDraft] = useState({}); // "feature:plan" -> 0|1
  const [reason, setReason] = useState("");
  const head = (
    <PageHead kicker="PLANS & ENTITLEMENTS" title="Subscriptions">
      <span className="pill static" role="note" aria-label="Locked: changes need founder approval"><IconLock width="16" height="16" /> Changes need founder approval</span>
    </PageHead>
  );
  const sv = stateView(st, { what: "subscriptions", need: "subscriptions.read" });
  if (sv) return <>{head}{sv}</>;
  const { plans, matrix, pending_changes: pend, subscribers, invoices } = st.data;
  if (plans.length === 0) return <>{head}<EmptyState what="plans" hint="No subscription plans yet." /></>;
  const selIdx = plans.findIndex((p) => p.slug === sel);
  const keys = Object.keys(draft);
  const canPropose = (grants || []).some((g) => g.action === "subscriptions.change.initiate");
  const send = async () => {
    for (const k of keys) {
      const [feature, plan] = k.split(":");
      const r = await act.run("/api/admin/subscriptions/changes", { method: "POST", body: { plan, feature, value: draft[k], reason } });
      if (!r.ok) return;
    }
    setDraft({}); setReason(""); act.run("/api/admin/subscriptions", {}, "Sent for founder approval. The live matrix is unchanged until it is approved and applied.");
  };
  const apply = (id) => act.run(`/api/admin/subscriptions/changes/${id}/apply`, { method: "POST", body: {} }, "Change applied.");
  return (
    <>
      {head}
      <div className="split subs">
        <div className="card planlist" role="group" aria-label="Plans">
          {plans.map((p) => <button key={p.slug} className={"planitem" + (sel === p.slug ? " sel" : "")} onClick={() => setSel(p.slug)} aria-pressed={sel === p.slug}><span className="pn">{p.name}</span><span className="pp">{p.price_label}</span></button>)}
        </div>
        <div className="card" style={{ overflow: "hidden" }}>
          <div className="mx">
            <table className="tbl" aria-label="Entitlement matrix">
              <thead><tr><th scope="col">Feature</th>{plans.map((p, i) => <th scope="col" key={p.slug} className={"c" + (i === selIdx ? " hl" : "")}>{p.name}</th>)}</tr></thead>
              <tbody>{matrix.map((r) => (
                <tr key={r.feature}><td>{r.label}</td>
                  {r.cells.map((c, i) => {
                    const k = r.feature + ":" + plans[i].slug; const locked = c === 2; const val = locked ? true : k in draft ? !!draft[k] : !!c;
                    return <td key={k} className="c"><input type="checkbox" checked={val} disabled={locked || !canPropose}
                      onChange={() => setDraft((d) => { const n = { ...d }; if ((val ? 0 : 1) === c) delete n[k]; else n[k] = val ? 0 : 1; return n; })}
                      aria-label={r.label + " on " + plans[i].name + (locked ? " (always included, locked)" : "")} /></td>;
                  })}</tr>
              ))}</tbody>
            </table>
          </div>
          <div className="mxfoot" style={{ flexWrap: "wrap", gap: 10 }}>
            <input className="input" style={{ flex: "1 1 220px" }} placeholder="Reason for the change" aria-label="Reason for the change" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button className="btn primary" style={{ height: 44 }} disabled={act.busy || !keys.length || reason.trim().length < 5 || !canPropose} onClick={send}>Send for founder approval</button>
          </div>
        </div>
      </div>
      <Msg m={act.msg} />
      <div className="card" style={{ marginTop: 16 }}><div className="pad">
        <div className="sectionlbl">PENDING CHANGES</div>
        {pend.length === 0 ? <p className="dim">No changes waiting.</p> : <ul className="audit plain" aria-label="Pending changes">{pend.map((x) => (
          <li key={x.id}>{x.feature} on {x.plan}: {x.from} → {x.to} · {x.status} · "{x.reason}"{" "}
            {x.status === "approved" && canPropose && <button className="btn" onClick={() => apply(x.id)} disabled={act.busy}>Apply</button>}</li>
        ))}</ul>}
        <hr className="sep" />
        <p className="hint">Subscribers: {subscribers.tracked ? "" : subscribers.note} Invoices: <span className="chip hold">HOLD</span> {invoices.note}</p>
      </div></div>
    </>
  );
}
