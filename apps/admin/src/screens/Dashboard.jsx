import React from "react";
import { useLive, PageHead } from "../core.jsx";
import { holds } from "../live.js";
import { dashboardMetric } from "./dashboard-metric.mjs";

// Each card is its own real call. A card the signed-in person can't read, or whose service has no Admin API yet, says so — never a made-up number.
function Card({ label, st, pick, need, grants, limit }) {
  let v, sub = "";
  if (need && !holds(grants, need)) { v = "—"; sub = "No access"; }
  else if (!st) { v = "—"; sub = "No Admin service yet"; }
  else if (st.kind === "loading") { v = "…"; }
  else if (st.kind === "ok") { const metric = dashboardMetric(pick(st.data), limit); v = metric.value; sub = metric.hint; }
  else if (st.kind === "money") { v = "—"; sub = "Disabled"; }
  else { v = "—"; sub = st.kind === "denied" ? "No access" : "Unavailable"; }
  return (<div className="card stat" data-testid={"card-" + label}><div className="v">{v}</div><div className="l">{label}</div>{sub && <div className="hint">{sub}</div>}</div>);
}
export default function Dashboard({ grants }) {
  const roles = useLive(holds(grants, "roles.review") ? "/api/admin/v8/roles/applications?status=submitted" : null);
  const boost = useLive(holds(grants, "boost.read") ? "/api/admin/boosts" : null);
  const subs = useLive(holds(grants, "subscriptions.read") ? "/api/admin/subscriptions" : null);
  const safe = useLive(holds(grants, "safety.read") ? "/api/admin/smartview" : null);
  const disp = useLive(holds(grants, "finance.read") ? "/api/shop/v162d/admin/queues" : null);
  const r = holds(grants, "roles.review") ? roles : undefined;
  return (
    <>
      <PageHead kicker="ADMIN · OVERVIEW" title="Overview" />
      <div className="cardsgrid">
        <Card label="Boost approvals pending" grants={grants} need="boost.read" st={boost} pick={(d) => d?.counts?.pending} />
        <Card label="Approved — Not Active" grants={grants} need="boost.read" st={boost} pick={(d) => d?.counts?.approved} />
        <Card label="Open disputes" grants={grants} need="finance.read" st={disp} limit={100} pick={(d) => d?.disputes} />
        <Card label="Role applications" grants={grants} need="roles.review" st={r} pick={(d) => d?.counts?.submitted} />
        <Card label="Safety reports open" grants={grants} need="safety.read" st={safe} limit={100} pick={(d) => d?.reports} />
        <Card label="Subscription plans" grants={grants} need="subscriptions.read" st={subs} pick={(d) => d?.plans} />
      </div>
      <div className="sectionlbl" style={{ margin: "24px 0 10px" }}>NOTES</div>
      <div className="card"><div className="pad"><ul className="audit" style={{ margin: 0, paddingLeft: 18 }}>
        <li>Every figure is read live with your own permissions; a dash means you lack access or no Admin service exists yet.</li>
        <li>Moving, refunding or releasing money is disabled platform-wide.</li>
      </ul></div></div>
    </>
  );
}
