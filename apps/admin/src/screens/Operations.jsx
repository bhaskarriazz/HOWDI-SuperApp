import React, { useState } from "react";
import { call, holds } from "../live.js";
import { EmptyState, ErrorState, PageHead, stateView, useLive } from "../core.jsx";

const cell = (v) => v == null || v === "" ? "—" : String(v);
function RowActions({ actions }) { return <div className="btnrow">{actions}</div>; }
function Notice({ value }) { return value ? <p className="auditline" role={value.bad ? "alert" : "status"}>{value.text}</p> : null; }
function Table({ label, headers, rows, render }) {
  if (!rows.length) return <EmptyState what={label} />;
  return <div className="card" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label={label}><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(render)}</tbody></table></div>;
}

export function ConnectOps() {
  const [status, setStatus] = useState("open"); const [note, setNote] = useState(""); const [msg, setMsg] = useState(null);
  const st = useLive(`/api/admin/v8/reviews/reports?status=${status}`);
  const act = async (item, decision) => {
    setMsg(null); const r = await call(`/api/admin/v8/reviews/reports/${item.public_key}/decide`, { method: "POST", body: { decision, note } });
    if (r.ok) { setMsg({ text: `Report ${r.data.status}.` }); setNote(""); st.reload(); } else setMsg({ bad: true, text: r.message || "The report decision was not recorded." });
  };
  return <><PageHead kicker="CONNECT · TRUST & SAFETY" title="Reported content" />
    <div className="tabs" role="tablist" aria-label="Report status">{["open", "kept", "hidden"].map((x) => <button key={x} role="tab" aria-selected={x === status} className={"tab" + (x === status ? " active" : "")} onClick={() => setStatus(x)}>{x[0].toUpperCase() + x.slice(1)}</button>)}</div>
    {stateView(st, { what: "reported reviews", need: "content.moderate" })}<Notice value={msg} />
    {st.kind === "ok" && <div className="opslist">{(st.data.items || []).length === 0 ? <EmptyState what="reports" /> : st.data.items.map((item) => <article className="card pad" key={item.public_key}>
      <div className="row spread"><div><span className="chip neutral">{item.public_key}</span><h2 className="opstitle">{cell(item.product)}</h2></div><span className="chip neutral">{item.status}</span></div>
      <p className="hint">{item.rating} / 5 · {cell(item.reason)} · {cell(item.at)}</p><blockquote className="opsquote">{cell(item.review)}</blockquote>
      {status === "open" && <><label className="fieldlbl" htmlFor={`note-${item.public_key}`}>Reviewer note</label><input className="input" id={`note-${item.public_key}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional moderation context" />
        <RowActions actions={<><button className="btn" onClick={() => act(item, "keep")}>Keep review</button><button className="btn danger" onClick={() => act(item, "hide")}>Hide review</button></>} /></>}
    </article>)}</div>}
  </>;
}

export function WorkOps({ grants = [] }) {
  const [tab, setTab] = useState("applications"); const st = useLive(`/api/admin/batch-b/work/${tab}`); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(null);
  const act = async (a, status) => { setBusy(a.id); const r = await call(`/api/admin/works/applications/${a.id}/status`, { method: "PUT", body: { status, reviewNote: status === "rejected" ? "Reviewed by authorised staff" : "" } }); setBusy(null); setMsg({ bad: !r.ok, text: r.ok ? `Application marked ${status}.` : r.message || "Update failed." }); if (r.ok) st.reload(); };
  return <><PageHead kicker="WORK · PROVIDER OPERATIONS" title="Worker verification and job oversight" />
    <div className="tabs" role="tablist" aria-label="Work operations">{[["applications", "Worker applications"], ["jobs", "Job oversight"]].map(([id, title]) => <button key={id} role="tab" aria-selected={tab === id} className={"tab" + (tab === id ? " active" : "")} onClick={() => setTab(id)}>{title}</button>)}</div>
    {stateView(st, { what: tab === "jobs" ? "work orders" : "worker applications", need: "works.read" })}<Notice value={msg} />
    {st.kind === "ok" && tab === "applications" && <Table label="Worker applications" headers={["Application", "Applicant", "Skill", "Location", "Experience", "Status", "Actions"]} rows={st.data.applications || []} render={(a) => <tr key={a.id}>
      <td data-l="Application">{cell(a.applicationCode)}</td><td data-l="Applicant">{cell(a.fullName)}</td><td data-l="Skill">{cell(a.claimedSkill)}</td><td data-l="Location">{cell(a.city)}{a.state ? `, ${a.state}` : ""}</td><td data-l="Experience">{cell(a.experienceYears)} years</td><td data-l="Status"><span className="chip neutral">{cell(a.status)}</span></td>
      <td data-l="Actions" className="noprefix">{holds(grants, "works.manage") && ["new", "in_review"].includes(a.status) ? <RowActions actions={<><button className="btn sm" disabled={busy === a.id} onClick={() => act(a, "in_review")}>Review</button><button className="btn primary sm" disabled={busy === a.id} onClick={() => act(a, "approved")}>Approve</button><button className="btn danger sm" disabled={busy === a.id} onClick={() => act(a, "rejected")}>Reject</button></>} /> : "—"}</td>
    </tr>} />}
    {st.kind === "ok" && tab === "jobs" && <Table label="Work order oversight" headers={["Work", "Title", "Service", "City", "Status", "Priority", "Schedule"]} rows={st.data.jobs || []} render={(j) => <tr key={j.workCode}><td data-l="Work">{cell(j.workCode)}</td><td data-l="Title">{cell(j.title)}</td><td data-l="Service">{cell(j.serviceName)}</td><td data-l="City">{cell(j.city)}</td><td data-l="Status"><span className="chip neutral">{cell(j.status)}</span></td><td data-l="Priority">{cell(j.priority)}</td><td data-l="Schedule">{cell(j.scheduleDate)}</td></tr>} />}
    <p className="hint">Approval creates a worker record with pending verification; it does not grant an active privileged role.</p></>;
}

export function ShopOps({ grants = [] }) {
  const [tab, setTab] = useState(() => holds(grants, "vendors.review") ? "vendors" : holds(grants, "catalog.read") || holds(grants, "catalog.write") ? "products" : holds(grants, "orders.read") ? "orders" : "support"); const [msg, setMsg] = useState(null); const [reason, setReason] = useState("");
  const path = tab === "vendors" ? "/api/admin/vendors/applications" : tab === "products" ? "/api/admin/batch-b/shop/products" : tab === "support" ? "/api/admin/batch-b/shop/support" : "/api/admin/batch-b/shop/orders";
  const st = useLive(path);
  const act = async (item, status, product = false) => {
    if (product && status !== "APPROVED" && reason.trim().length < 5) { setMsg({ bad: true, text: "Enter a moderation reason of at least 5 characters." }); return; }
    const p = product ? `/api/admin/batch-b/shop/products/${item.product_code}/moderation` : `/api/admin/vendors/applications/${item.id}/status`;
    const r = await call(p, { method: product ? "POST" : "PUT", body: product ? { status, reason: reason.trim() } : { status } });
    setMsg({ bad: !r.ok, text: r.ok ? `Update recorded: ${status}.` : r.message || "Update failed." }); if (r.ok) { setReason(""); st.reload(); }
  };
  return <><PageHead kicker="SHOP · CATALOGUE & SERVICE" title="Vendor and product oversight" />
    <div className="tabs" role="tablist" aria-label="Shop areas">{[["vendors", "Vendors"], ["products", "Products"], ["orders", "Orders"], ["support", "Support"]].map(([id, title]) => <button key={id} role="tab" aria-selected={tab === id} className={"tab" + (tab === id ? " active" : "")} onClick={() => { setTab(id); setMsg(null); }}>{title}</button>)}</div>
    {stateView(st, { what: `${tab} oversight`, need: tab === "vendors" ? "vendors.review" : tab === "orders" ? "orders.read" : tab === "support" ? "support.case.read" : "catalog.read" })}<Notice value={msg} />
    {st.kind === "ok" && tab === "vendors" && <Table label="Vendor applications" headers={["Application", "Business", "Category", "City", "Status", "Actions"]} rows={st.data.applications || []} render={(a) => <tr key={a.id}><td data-l="Application">{cell(a.applicationCode)}</td><td data-l="Business">{cell(a.businessName)}</td><td data-l="Category">{cell(a.category)}</td><td data-l="City">{cell(a.city)}</td><td data-l="Status"><span className="chip neutral">{cell(a.status)}</span></td><td data-l="Actions" className="noprefix">{holds(grants, "vendors.review") && ["new", "in_review"].includes(a.status) ? <RowActions actions={<><button className="btn sm" onClick={() => act(a, "in_review")}>Review</button><button className="btn primary sm" onClick={() => act(a, "approved")}>Approve</button><button className="btn danger sm" onClick={() => act(a, "rejected")}>Reject</button></>} /> : "—"}</td></tr>} />}
    {st.kind === "ok" && tab === "products" && <><div className="card pad"><label className="fieldlbl" htmlFor="shop-moderation-reason">Reason for rejecting or suspending a product</label><input id="shop-moderation-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 5 characters" /></div><Table label="Product moderation" headers={["Product", "Store", "Category", "Catalogue", "Review", "Actions"]} rows={st.data.products || []} render={(p) => <tr key={p.product_code}><td data-l="Product">{p.name} <small>{p.product_code}</small></td><td data-l="Store">{cell(p.store_name)}</td><td data-l="Category">{cell(p.category)}</td><td data-l="Catalogue"><span className="chip neutral">{cell(p.catalogue_status)}</span></td><td data-l="Review">{cell(p.moderation_status)}</td><td data-l="Actions" className="noprefix">{holds(grants, "catalog.write") && ["PENDING", "pending", null].includes(p.moderation_status) ? <RowActions actions={<><button className="btn primary sm" onClick={() => act(p, "APPROVED", true)}>Approve</button><button className="btn danger sm" onClick={() => act(p, "REJECTED", true)}>Reject</button></>} /> : "—"}</td></tr>} /></>}
    {st.kind === "ok" && tab === "orders" && <><Table label="Order oversight" headers={["Order", "Status", "Created", "Items", "Vendors"]} rows={st.data.orders || []} render={(o) => <tr key={o.order_number}><td data-l="Order">{cell(o.order_number)}</td><td data-l="Status"><span className="chip neutral">{cell(o.status)}</span></td><td data-l="Created">{cell(o.created_at)}</td><td data-l="Items">{cell(o.item_count)}</td><td data-l="Vendors">{cell(o.vendor_count)}</td></tr>} /><p className="hint">Read-only order oversight; customer contact and financial details are not returned.</p></>}
    {st.kind === "ok" && tab === "support" && <><Table label="Shop support cases" headers={["Case", "Order", "Issue", "Description", "Priority", "Status", "Opened"]} rows={st.data.cases || []} render={(c) => <tr key={c.case_code}><td data-l="Case">{cell(c.case_code)}</td><td data-l="Order">{cell(c.order_ref)}</td><td data-l="Issue">{cell(c.issue_type)}</td><td data-l="Description">{cell(c.description)}</td><td data-l="Priority">{cell(c.priority)}</td><td data-l="Status"><span className="chip neutral">{cell(c.status)}</span></td><td data-l="Opened">{cell(c.created_at)}</td></tr>} /><p className="hint">Read-only case oversight. Requester identity and financial details are not returned.</p></>}
    <p className="hint">Financial actions, refunds and payouts remain disabled.</p></>;
}

export function LearnOps() {
  const [role, setRole] = useState(""); const [reason, setReason] = useState(""); const [msg, setMsg] = useState(null);
  const st = useLive(`/api/admin/v8/roles/applications?status=submitted${role ? `&role=${encodeURIComponent(role)}` : ""}`);
  const act = async (a, decision) => { if (decision !== "approve" && reason.trim().length < 5) { setMsg({ bad: true, text: "Give a reason of at least 5 characters." }); return; } const r = await call(`/api/admin/v8/roles/applications/${a.public_key}/decide`, { method: "POST", body: { decision, reason } }); setMsg({ bad: !r.ok, text: r.ok ? `Decision recorded: ${decision}.` : r.message || "Decision failed." }); if (r.ok) { setReason(""); st.reload(); } };
  return <><PageHead kicker="LEARN · ACCOUNTS & VERIFICATION" title="Institute, school and teacher oversight" />
    <div className="tabs" role="tablist" aria-label="Education account type">{[["", "All roles"], ["teacher", "Teachers"], ["institute", "Institutes & Schools"]].map(([id, t]) => <button key={id || "all"} role="tab" aria-selected={role === id} className={"tab" + (role === id ? " active" : "")} onClick={() => setRole(id)}>{t}</button>)}</div>
    {stateView(st, { what: "Learn role applications", need: "roles.review" })}<Notice value={msg} />
    {st.kind === "ok" && <Table label="Education and professional applications" headers={["Applicant", "Role", "Submitted", "Required fields", "Actions"]} rows={st.data.items || []} render={(a) => <tr key={a.public_key}><td data-l="Applicant">{cell(a.applicant?.display_name || a.applicant?.legal_name)}</td><td data-l="Role">{cell(a.label)}</td><td data-l="Submitted">{cell(a.submitted_at)}</td><td data-l="Required fields">{(a.missing || []).length ? a.missing.join(", ") : "Complete"}</td><td data-l="Actions" className="noprefix">{<RowActions actions={<><button className="btn primary sm" onClick={() => act(a, "approve")}>Approve</button><button className="btn sm" onClick={() => act(a, "request_info")}>Request info</button><button className="btn danger sm" onClick={() => act(a, "reject")}>Reject</button></>} />}</td></tr>} />}
    {st.kind === "ok" && <div className="card pad"><label className="fieldlbl" htmlFor="learn-reason">Decision reason (required for reject or request info)</label><input id="learn-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Add review context" /></div>}
    <p className="hint">Approval activates only the requested role in the existing role-application workflow. Organisation approval remains blocked until independent reviewer identity is available.</p></>;
}

export function MoveOps() {
  const st = useLive("/api/admin/v8/rides/oversight");
  return <><PageHead kicker="MOVE · PROVIDER & REQUEST OVERSIGHT" title="Drivers and service requests" />{stateView(st, { what: "Move oversight", need: "rides.read" })}
    {st.kind === "ok" && <><Table label="Driver applications" headers={["Application", "Driver", "Vehicle", "Zone", "Status", "Availability"]} rows={st.data.applications || []} render={(a) => <tr key={a.code}><td data-l="Application">{cell(a.code)}</td><td data-l="Driver">{a.handle ? `@${a.handle}` : "—"}</td><td data-l="Vehicle">{cell(a.vehicle_class)}</td><td data-l="Zone">{cell(a.zone)}</td><td data-l="Status"><span className="chip neutral">{cell(a.state)}</span></td><td data-l="Availability">{a.available ? "Available" : "Unavailable"}</td></tr>} />
      <h2 className="opsection">Requests</h2><Table label="Move requests" headers={["Request", "Customer", "Driver", "Vehicle", "Scheduled", "Status"]} rows={st.data.requests || []} render={(r) => <tr key={r.code}><td data-l="Request">{cell(r.code)}</td><td data-l="Customer">{r.customer_handle ? `@${r.customer_handle}` : "—"}</td><td data-l="Driver">{r.driver_handle ? `@${r.driver_handle}` : "Unassigned"}</td><td data-l="Vehicle">{cell(r.vehicle_class)}</td><td data-l="Scheduled">{cell(r.scheduled_at)}</td><td data-l="Status"><span className="chip neutral">{cell(r.state)}</span></td></tr>} />
      <p className="hint">Read-only oversight omits pickup, destination, fare, payment and payout data. Driver decisions require an individually linked operator identity and remain unavailable until that safeguard is satisfied.</p></>}
  </>;
}
