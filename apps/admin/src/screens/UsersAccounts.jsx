import React, { useState } from "react";
import { EmptyState, ErrorState, PageHead, stateView, useLive } from "../core.jsx";

const PAGE_SIZE = 25;
const LAST_OFFSET = 1_000_000;
const STATUSES = ["Active", "Pending", "Inactive", "Suspended", "Blocked", "Deactivated", "Deletion pending", "Deleted"];
const labelFor = (value) => value ? value[0] + value.slice(1).toLowerCase().replaceAll("_", " ") : "Unknown";

function AccountDetail({ accountRef, onClose }) {
  const detail = useLive(accountRef ? `/api/admin/users/ref/${encodeURIComponent(accountRef)}` : null);
  const history = useLive(accountRef ? `/api/admin/users/ref/${encodeURIComponent(accountRef)}/status-history` : null);
  const failed = stateView(detail, { what: "account details", need: "users.read.masked" });
  const historyState = stateView(history, { what: "status history", need: "users.read.masked" });
  if (failed) return <section className="card" data-testid="account-detail"><div className="pad">
    {failed}<button type="button" className="btn" onClick={onClose}>Close</button>
  </div></section>;
  const user = detail.data?.user;
  if (!user) return <section className="card" data-testid="account-detail"><div className="pad"><ErrorState what="account details" /></div></section>;
  return <section className="card" data-testid="account-detail" style={{ marginTop: 12 }}><div className="pad">
    <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
      <div><div className="sectionlbl">ACCOUNT DETAILS</div><h2 style={{ margin: "6px 0" }}>{user.display_name || "Unknown account"}</h2></div>
      <button type="button" className="btn" onClick={onClose}>Close</button>
    </div>
    <dl className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10 }}>
      <div><dt className="hint">@username</dt><dd>{user.public_handle || "—"}</dd></div>
      <div><dt className="hint">Account type</dt><dd>{user.account_type?.name || "—"}</dd></div>
      <div><dt className="hint">Status</dt><dd>{labelFor(user.account_status)}</dd></div>
      <div><dt className="hint">Email</dt><dd>{user.email || "—"}</dd></div>
      <div><dt className="hint">Phone</dt><dd>{user.phone || "—"}</dd></div>
    </dl>
    <div className="sectionlbl" style={{ marginTop: 12 }}>STATUS HISTORY</div>
    {historyState || (history.data?.history?.length ? <ul className="audit plain">{history.data.history.map((item, index) =>
      <li key={`${item.created_at || "status"}-${index}`}>{labelFor(item.previous_status)} → {labelFor(item.new_status)} · {item.created_at ? new Date(item.created_at).toLocaleString() : "—"}</li>)}</ul>
      : <EmptyState what="status history" />)}
  </div></section>;
}

function DirectoryResults({ path, page, setPage, onView }) {
  const state = useLive(path);
  const failed = stateView(state, { what: "accounts", need: "users.read.masked" });
  if (failed) return <>{failed}{state.kind !== "loading" && state.kind !== "denied" && <button type="button" className="btn" onClick={state.reload}>Retry</button>}</>;

  const { users, count } = state.data || {};
  if (!Array.isArray(users) || !Number.isSafeInteger(count) || count < 0) {
    return <><ErrorState what="accounts" /><button type="button" className="btn" onClick={state.reload}>Retry</button></>;
  }
  return <>
    {!users.length ? <EmptyState what="accounts" hint="No matching accounts on this page." /> :
      <div className="card" style={{ overflowX: "auto", marginTop: 12 }}>
        <table className="tbl" aria-label="Users and accounts">
          <thead><tr><th scope="col">User</th><th scope="col">@username</th><th scope="col">Account type</th><th scope="col">Status</th><th scope="col">Email</th><th scope="col">Phone</th><th scope="col">Details</th></tr></thead>
          <tbody>{users.map((user, index) => <tr key={`${user.created_at || "account"}-${index}`}>
            <td>{user.display_name || "—"}</td><td>{user.public_handle || "—"}</td><td>{user.account_type?.name || "—"}</td>
            <td><span className="chip neutral">{labelFor(user.account_status)}</span></td><td>{user.email || "—"}</td><td>{user.phone || "—"}</td>
            <td><button type="button" className="btn sm" disabled={!user.account_ref} onClick={() => onView(user.account_ref)}>View</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    <div className="btnrow" style={{ marginTop: 10 }}>
      <button type="button" className="btn" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <span className="hint" role="status">{users.length ? `${page * PAGE_SIZE + 1}–${page * PAGE_SIZE + users.length} of ${count}` : `${count} accounts`}</span>
      <button type="button" className="btn" disabled={(page + 1) * PAGE_SIZE >= Math.min(count, LAST_OFFSET + PAGE_SIZE)} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  </>;
}

function AccountStatusReviewQueue() {
  const state = useLive("/api/admin/users/status-review");
  const failed = stateView(state, { what: "account status review queue", need: "users.read.masked" });
  if (failed) return <section className="card"><div className="pad">{failed}{state.kind !== "loading" && state.kind !== "denied" && <button type="button" className="btn" onClick={state.reload}>Retry</button>}</div></section>;

  const { reviews, pending } = state.data || {};
  if (!Array.isArray(reviews) || !Number.isSafeInteger(pending) || pending < 0) {
    return <section className="card"><div className="pad"><ErrorState what="account status review queue" /><button type="button" className="btn" onClick={state.reload}>Retry</button></div></section>;
  }

  return <section className="card" style={{ marginTop: 14 }}>
    <div className="pad">
      <div className="sectionlbl">ACCOUNT STATUS REVIEW</div>
      <p className="hint">{pending} unresolved status record{pending === 1 ? "" : "s"}. Contact details are always masked here. This queue does not identify internal account or identity-link IDs.</p>
      {!reviews.length ? <EmptyState what="status review records" /> : <div style={{ overflowX: "auto" }}>
        <table className="tbl" aria-label="Account status review records">
          <thead><tr><th scope="col">User</th><th scope="col">Email</th><th scope="col">Phone</th><th scope="col">Observed status</th><th scope="col">Current status</th><th scope="col">Detected</th><th scope="col">Review state</th></tr></thead>
          <tbody>{reviews.map((review, index) => <tr key={`${review.detected_at || "review"}-${index}`}>
            <td>{review.display_name || "—"}</td><td>{review.email || "—"}</td><td>{review.phone || "—"}</td>
            <td>{labelFor(review.observed_status)}</td><td>{labelFor(review.current_status)}</td>
            <td>{review.detected_at ? new Date(review.detected_at).toLocaleString() : "—"}</td>
            <td><span className={`chip ${review.resolved_at ? "neutral" : "hold"}`}>{review.resolved_at ? `Resolved${review.resolved_status ? ` · ${labelFor(review.resolved_status)}` : ""}` : "Needs review"}</span></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  </section>;
}

export default function UsersAccounts() {
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [selectedRef, setSelectedRef] = useState(null);
  const query = new URLSearchParams({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const path = `/api/admin/users?${query}`;

  return <>
    <PageHead kicker="ADMIN · ACCOUNTS" title="Users & Identity" />
    <div className="card">
      <form className="pad row" style={{ flexWrap: "wrap", gap: 10 }} onSubmit={(event) => { event.preventDefault(); setQ(draft.trim()); setPage(0); }}>
        <input className="input" aria-label="Search users by name or public handle" placeholder="Name or @username" value={draft} maxLength={100}
          onChange={(event) => setDraft(event.target.value)} style={{ flex: "1 1 240px", width: "auto" }} />
        <button className="btn" type="submit">Search</button>
        <select className="input" aria-label="Filter by account status" value={status} style={{ width: "auto" }}
          onChange={(event) => { setStatus(event.target.value); setPage(0); }}>
          <option value="">All statuses</option>
          {STATUSES.map((item) => <option key={item} value={item.toUpperCase().replaceAll(" ", "_")}>{item}</option>)}
        </select>
      </form>
    </div>
    <DirectoryResults key={path} path={path} page={page} setPage={setPage} onView={setSelectedRef} />
    {selectedRef && <AccountDetail key={selectedRef} accountRef={selectedRef} onClose={() => setSelectedRef(null)} />}
    <AccountStatusReviewQueue />
    <p className="hint" style={{ marginTop: 10 }}>Contact details are masked unless you hold separate permission to read them. Internal identity and account-link identifiers are never shown.</p>
  </>;
}
