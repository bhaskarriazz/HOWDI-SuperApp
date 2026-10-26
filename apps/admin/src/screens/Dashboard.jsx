import React from "react";
import { useLive, PageHead } from "../core.jsx";
import { holds } from "../live.js";

function Tile({ label, state, value }) {
  const text = state?.kind === "ok" ? value(state.data) : state?.kind === "loading" ? "…" : state?.kind === "denied" ? "No access" : "Unavailable";
  return <div className="card stat"><div className="v">{text}</div><div className="l">{label}</div></div>;
}
export default function Dashboard({ grants }) {
  const users = useLive(holds(grants, "users.read.masked") ? "/api/admin/users?limit=1" : null);
  const orgs = useLive(holds(grants, "verification.review") ? "/api/admin/v1/org/applications?status=applied" : null);
  return <><PageHead kicker="ADMIN · OVERVIEW" title="Overview" />
    <div className="cardsgrid">
      <Tile label="Customer accounts" state={users} value={(d) => d.count ?? "—"} />
      <Tile label="Organisation applications" state={orgs} value={(d) => d.total ?? (d.applications || []).length} />
      <div className="card stat"><div className="v">Off</div><div className="l">Money operations</div><div className="hint">Financial actions are disabled</div></div>
    </div>
    <div className="card" style={{ marginTop: 20 }}><div className="pad"><b>Batch A workspace</b><p className="hint">Use Users &amp; Accounts for permission-filtered account lookup and Organisation review for the live verification queue. Actions remain unavailable where reviewer independence cannot be verified.</p></div></div>
  </>;
}
