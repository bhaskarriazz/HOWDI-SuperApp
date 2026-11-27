import React from "react";
import { EmptyState, href, PageHead, useLive } from "../core.jsx";
import { holds } from "../live.js";
import { dashboardMetric } from "./dashboard-metric.mjs";

// Each tile is one existing, permission-gated Admin read. Tiles are omitted
// when the current staff grant is absent; a role name never unlocks a request.
function Card({ label, st, pick, limit, to }) {
  let value, hint = "";
  if (!st) { value = "—"; hint = "No Admin service yet"; }
  else if (st.kind === "loading") { value = "…"; }
  else if (st.kind === "ok") {
    const metric = dashboardMetric(pick(st.data), limit);
    value = metric.value;
    hint = metric.hint || (limit && Array.isArray(pick(st.data)) ? "Latest records returned by the service." : "");
  } else {
    value = "—";
    hint = st.kind === "denied" ? "Access denied" : st.kind === "unavailable" ? "Unavailable" : "Needs attention";
  }
  return <a className="card stat dashboard-card" data-testid={`card-${label}`} href={href(to)} aria-label={`${label}: ${value}. Open ${label.toLowerCase()}`}>
    <div className="v" aria-hidden="true">{value}</div><div className="l">{label}</div>{hint && <div className="hint">{hint}</div>}
  </a>;
}

export default function Dashboard({ grants }) {
  const can = (action) => holds(grants, action);
  // Do not issue calls the current session is not allowed to make.
  const roles = useLive(can("roles.review") ? "/api/admin/v8/roles/applications?status=submitted" : null);
  const boost = useLive(can("boost.read") ? "/api/admin/boosts" : null);
  const subs = useLive(can("subscriptions.read") ? "/api/admin/subscriptions" : null);
  const safe = useLive(can("safety.read") ? "/api/admin/smartview" : null);
  const disputes = useLive(can("finance.read") ? "/api/shop/v162d/admin/queues" : null);
  const support = useLive(can("support.case.read") ? "/api/admin/v165c/support" : null);
  const audit = useLive(can("audit.read") ? "/api/admin/v165c/audit" : null);
  const learn = useLive(can("learn.read") ? "/api/admin/learn-earn/overview" : null);

  const sections = [
    { title: "Review and trust", tiles: [
      can("roles.review") && ["Role applications", roles, (d) => d?.counts?.submitted, "roles"],
      can("boost.read") && ["Boost approvals pending", boost, (d) => d?.counts?.pending, "boost"],
      can("safety.read") && ["Safety reports open", safe, (d) => d?.reports, "safety", 100],
    ] },
    { title: "Operations", tiles: [
      can("support.case.read") && ["Recent support items", support, (d) => d?.items, "x/support", 100],
      can("learn.read") && ["Learn courses", learn, (d) => d?.overview?.courses?.total, "x/learn"],
    ] },
    { title: "Finance and platform", tiles: [
      can("finance.read") && ["Open disputes", disputes, (d) => d?.disputes, "disputes", 100],
      can("subscriptions.read") && ["Subscription plans", subs, (d) => d?.plans, "subscriptions"],
      can("audit.read") && ["Recent audit events", audit, (d) => d?.audit, "x/audit", 100],
    ] },
  ].map((section) => ({ ...section, tiles: section.tiles.filter(Boolean) }));
  const available = sections.some((section) => section.tiles.length > 0);

  return <>
    <PageHead kicker="ADMIN · OVERVIEW" title="Overview" />
    {available ? sections.filter((section) => section.tiles.length > 0).map((section) => <section key={section.title} aria-label={`${section.title} dashboard`}>
      <div className="sectionlbl" style={{ margin: "18px 0 10px" }}>{section.title.toUpperCase()}</div>
      <div className="cardsgrid">
        {section.tiles.map(([label, state, pick, to, limit]) => <Card key={label} label={label} st={state} pick={pick} to={to} limit={limit} />)}
      </div>
    </section>) : <EmptyState what="overview services" hint="Your current staff permissions do not include a dashboard service." />}
    <div className="card" style={{ marginTop: 22 }}><div className="pad"><ul className="audit" style={{ margin: 0, paddingLeft: 18 }}>
      <li>Dashboard summaries use only services allowed by your current staff permissions. Unavailable services remain clearly marked.</li>
      <li>Moving, refunding or releasing money is disabled platform-wide.</li>
    </ul></div></div>
  </>;
}
