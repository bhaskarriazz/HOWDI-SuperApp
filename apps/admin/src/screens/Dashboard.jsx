import React from "react";
import { href, useLive, PageHead } from "../core.jsx";
import { holds } from "../live.js";
import { countMetric, listMetric, serviceState } from "./dashboard-summary.js";

function useScopedLive(grants, action, path) {
  const allowed = holds(grants, action);
  const state = useLive(allowed ? path : null);
  return allowed ? state : { kind: "denied", data: null };
}

function Tile({ label, state, metric, route }) {
  const result = metric(state);
  return <div className="card stat" data-testid={`metric-${route}`} data-state={serviceState(state)}>
    <div className="v">{result.value}</div>
    <div className="l">{label}</div>
    <div className="hint" role="status">{result.detail || serviceState(state)}</div>
    {route && state.kind === "ok" && <a className="btn sm" href={href(route)}>Open queue</a>}
  </div>;
}

export default function Dashboard({ grants = [] }) {
  const users = useScopedLive(grants, "users.read.masked", "/api/admin/users?limit=1");
  const orgs = useScopedLive(grants, "verification.review", "/api/admin/v1/org/applications?status=applied");
  const connect = useScopedLive(grants, "content.moderate", "/api/admin/v8/reviews/reports?status=open");
  const work = useScopedLive(grants, "works.read", "/api/admin/batch-b/work/applications");
  const shop = useScopedLive(grants, "support.case.read", "/api/admin/batch-b/shop/support");
  const cases = useScopedLive(grants, "support.case.read", "/api/admin/v165c/support?status=OPEN");
  const learn = useScopedLive(grants, "roles.review", "/api/admin/v8/roles/applications?status=submitted");
  const move = useScopedLive(grants, "rides.read", "/api/admin/v8/rides/oversight");

  const services = [
    ["Users & Accounts", users], ["Organisation", orgs], ["Connect", connect],
    ["Work", work], ["Shop support", shop], ["Cases & Support", cases], ["Learn", learn], ["Move", move],
  ];
  const unavailable = services.filter(([, state]) => state.kind === "unavailable" || state.kind === "error");

  return <><PageHead kicker="ADMIN · OVERVIEW" title="Overview" />
    <section aria-labelledby="admin-queue-heading">
      <h2 className="opsection" id="admin-queue-heading">Operational queues</h2>
      <div className="cardsgrid">
        <Tile label="Customer accounts" state={users} metric={(s) => countMetric(s, (d) => d.count)} route="users" />
        <Tile label="Organisation applications" state={orgs} metric={(s) => countMetric(s, (d) => d.total ?? d.applications?.length)} route="orgs" />
        <Tile label="Open Connect reports" state={connect} metric={(s) => countMetric(s, (d) => d.counts?.open)} route="connect" />
        <Tile label="Worker applications" state={work} metric={(s) => listMetric(s, (d) => d.applications, (a) => ["new", "in_review"].includes(String(a.status).toLowerCase()), "latest 100")} route="work" />
        <Tile label="Open Shop support cases" state={shop} metric={(s) => listMetric(s, (d) => d.cases, null, "open cases")} route="shop" />
        <Tile label="Open Admin support cases" state={cases} metric={(s) => countMetric(s, (d) => d.count)} route="cases" />
        <Tile label="Submitted role applications" state={learn} metric={(s) => countMetric(s, (d) => d.counts?.submitted)} route="learn" />
        <Tile label="Driver applications awaiting review" state={move} metric={(s) => listMetric(s, (d) => d.applications, (a) => String(a.state).toLowerCase() === "submitted", "latest 100")} route="move" />
        <div className="card stat" data-testid="module-money-status"><div className="v">Off</div><div className="l">Money operations</div><div className="hint">Financial actions are disabled</div></div>
      </div>
    </section>
    <section className="card pad" aria-labelledby="admin-health-heading" style={{ marginTop: 20 }}>
      <h2 className="opsection" id="admin-health-heading">Service status and alerts</h2>
      {unavailable.length === 0
        ? <p className="hint" role="status">No permitted Admin service is currently reporting an outage.</p>
        : <ul className="hint" role="alert" data-testid="admin-service-alerts">{unavailable.map(([name, state]) => <li key={name}>{name}: {state.message || "service unavailable"}</li>)}</ul>}
      <div className="btnrow" aria-label="Admin module service status">
        {services.map(([name, state]) => <span className={`chip ${state.kind === "ok" ? "ok" : state.kind === "unavailable" || state.kind === "error" ? "danger" : "neutral"}`} key={name} data-testid={`service-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
          {name}: {serviceState(state)}
        </span>)}
      </div>
      <p className="hint">Queue counts use live, permission-checked Admin APIs. A “+” means the source endpoint reached its 100-row display limit. HPay and financial actions remain disabled.</p>
    </section>
  </>;
}
