import React, { useState } from "react";
import { useLive, PageHead, Loading, EmptyState, ErrorState } from "../core.jsx";

const qs = (q, status) => new URLSearchParams({ limit: "25", ...(q ? { q } : {}), ...(status ? { status } : {}) }).toString();
export default function UsersAccounts() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState("");
  const st = useLive(`/api/admin/users?${qs(q.trim(), status)}`);
  return <>
    <PageHead kicker="ADMIN · ACCOUNTS" title="Users & Accounts" />
    <div className="card"><div className="pad row" style={{ flexWrap: "wrap", gap: 10 }}>
      <input className="input" aria-label="Search users" placeholder="Name" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: "1 1 240px", width: "auto" }} />
      <select className="input" aria-label="Filter by account status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: "auto" }}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="inactive">Inactive</option></select>
      <span className="hint" aria-live="polite">{st.kind === "ok" ? `${st.data.count} accounts` : ""}</span>
    </div></div>
    {st.kind === "loading" ? <Loading what="accounts" /> : st.kind !== "ok" ? <ErrorState what="accounts" /> : !st.data.users.length ? <EmptyState what="accounts" hint="No matching accounts." /> :
      <div className="card" style={{ overflowX: "auto", marginTop: 12 }}><table className="tbl" aria-label="Users and accounts"><thead><tr><th>User</th><th>Account type</th><th>Status</th><th>Email</th><th>Phone</th></tr></thead><tbody>
        {st.data.users.map((u, index) => <tr key={`${u.created_at || "account"}-${index}`}><td>{u.display_name || "—"}</td><td>{u.account_type?.name || "—"}</td><td><span className="chip neutral">{u.account_status || "unknown"}</span></td><td>{u.email || "—"}</td><td>{u.phone || "—"}</td></tr>)}
      </tbody></table></div>}
    <p className="hint" style={{ marginTop: 10 }}>Contact details are masked unless your account has the separate users.read.pii permission. Internal identity and account-link identifiers are never shown.</p>
  </>;
}
