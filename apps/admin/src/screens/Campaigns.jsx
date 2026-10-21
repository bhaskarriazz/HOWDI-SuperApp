import React from "react";
import { useLive, PageHead, stateView, EmptyState } from "../core.jsx";

export default function Campaigns() {
  const st = useLive("/api/v1/vibes/admin/commerce/campaign-dashboard");
  const head = <PageHead kicker="VIBE · BRAND CAMPAIGNS" title="Campaigns" />;
  const sv = stateView(st, { what: "campaigns", need: "vibes.admin.read" });
  if (sv) return <>{head}{sv}</>;
  const { summary, campaigns } = st.data.dashboard;
  return (
    <>
      {head}
      <div className="cardsgrid">
        {[["Campaigns", summary.campaigns], ["Active", summary.active], ["Applications", summary.applications], ["Deliverables approved", summary.approved + " / " + summary.deliverables]].map(([l, v]) => (
          <div className="card stat" key={l}><div className="v">{v}</div><div className="l">{l}</div></div>
        ))}
      </div>
      <div style={{ height: 20 }} />
      {campaigns.length === 0 ? <EmptyState what="campaigns" /> : (
        <div className="card" style={{ overflowX: "auto" }}>
          <table className="tbl" aria-label="Campaigns">
            <thead><tr><th>Campaign</th><th>Status</th><th>Applications</th><th>Deliverables</th><th className="r">Budget</th></tr></thead>
            <tbody>{campaigns.map((c) => (
              <tr key={c.id}><td><div className="tname">{c.title}</div><div className="tsub">{c.campaign_code}</div></td>
                <td><span className="chip soft">{c.status}</span></td><td>{c.applications}</td><td>{c.deliverables}</td>
                <td className="r">{c.budget == null ? "—" : c.currency + " " + c.budget}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="hint" style={{ marginTop: 14 }}>Read-only here. Creating campaigns, invites and anything that moves money is not available from this screen.</p>
    </>
  );
}
