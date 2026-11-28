import React, { useMemo, useState } from "react";
import { PageHead } from "../core.jsx";
import { COUPON_DOMAINS, COUPON_MEMBERSHIPS, COUPON_FEE_CODES, CHARGE_CATEGORIES, CHARGE_METHODS, CHARGE_BASES, CHARGE_BEARERS, TAX_STATUSES, globalFinancePermissions, validateCouponDraft, validateChargeDraft, toCouponDraftDto, toChargePolicyDraftDto, generateUniqueCouponCodes, localDraftRecord } from "./finance-management-logic.mjs";
import "./finance-management.css";

const CUSTOMER_GROUPS = [["ANY", "Any customer"], ["NEW", "New customer"], ["EXISTING", "Existing customer"]];
const FUNDERS = ["HOWDI", "VENDOR", "ORGANISATION", "CAMPAIGN_SPONSOR"];
const CHARGE_DOMAINS = ["SHOP_VENDOR", "WORK", "RIDE", "DELIVERY", "MOVE_FREIGHT", "MOVE_RENTAL", "LEARN_COURSE", "LEARN_CLASS", "LEARN_BATCH", "LEARN_SUBSCRIPTION", "SCHOOL", "ORGANISATION", "CONNECT_CREATOR", "HOWDI_ACCOUNT", "SPARK_AI", "STUDIO", "BOOST"];

const emptyCoupon = () => ({
  code: "", name: "", discountType: "FIXED", discountValue: "", maxDiscountMinor: "", currency: "", minimumOrderMinor: "",
  startAt: "", endAt: "", timeZone: "Asia/Kolkata", maxRedemptions: "", maxPerUser: "", maxPerOrder: "1",
  campaignBudgetMinor: "", allowStacking: false, stackingPolicyReference: "", fundingOwner: "HOWDI", fundingReference: "",
  customerEligibility: "ANY", firstQualifyingTransaction: false, memberships: [], customerSegments: "", userGroups: "",
  domains: [], productReferences: "", categoryReferences: "", partnerReferences: "", campaignReferences: "",
  country: "", state: "", city: "", serviceAreaReferences: "", paymentMethods: "", excludedProductReferences: "", excludedServiceReferences: "",
  waivableChargeCodes: [], mutuallyExclusiveWith: "", institutionFeeOnly: false, scopeReference: "", notes: "",
});
const emptyCharge = () => ({
  name: "", code: "", category: "PLATFORM_SERVICE_FEE", method: "FIXED", fixedAmountMinor: "", percentage: "", minimumMinor: "", maximumMinor: "",
  currency: "", calculationBasis: "", businessDomain: "", serviceCategory: "", productReferences: "", country: "", state: "", city: "", partnerScope: "",
  merchantReference: "", settlementOwnerReference: "", responsibleParty: "", taxStatus: "NOT_CONFIGURED", legalReference: "", providerReference: "", effectiveStart: "", effectiveEnd: "",
  tiers: [{ fromPaise: "0", toPaiseExclusive: "", method: "FIXED", fixedPaise: "", percentage: "" }], notes: "",
});

function ToggleList({ id, label, values, selected, onChange, disabled = false }) {
  const toggle = (value) => onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  return <fieldset id={id} tabIndex={-1} className="fm-check-list" disabled={disabled}><legend>{label}</legend><div>{values.map((value) => <label key={value}><input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)} /><span>{value}</span></label>)}</div></fieldset>;
}
function Field({ label, children, hint, error, className = "" }) {
  return <label className={`fm-field ${className}`}><span className="fm-label">{label}</span>{children}{hint ? <small className="fm-hint">{hint}</small> : null}{error ? <small className="fm-error">{error}</small> : null}</label>;
}
function Input({ value, onChange, disabled = false, ...props }) {
  return <input className="input" value={value ?? ""} onChange={(event) => onChange(event.target.value)} disabled={disabled} {...props} />;
}
function Select({ value, onChange, options, disabled = false, ...props }) {
  return <select className="input" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} {...props}>{options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>;
}
function ErrorList({ errors }) {
  if (!errors.length) return null;
  return <div className="fm-validation" role="alert"><b>Check these fields before adding the local draft</b><ul>{errors.map((error, index) => <li key={`${error.field}-${index}`}><a href={`#fm-${error.field}`}>{error.message}</a></li>)}</ul></div>;
}
function GrantGrid({ actions, permissions }) {
  return <div className="fm-grants" aria-label="Verified global finance permissions">{actions.map((action) => <div key={action}><code>{action}</code><b className={permissions[action] ? "is-granted" : ""}>{permissions[action] ? "Global grant present" : "Not granted"}</b></div>)}</div>;
}
function BlockedState({ title, detail }) {
  return <div className="card fm-blocked" role="status"><b>{title}</b><span>{detail}</span></div>;
}
function SessionNotice() {
  return <div className="fm-session-notice" role="note"><b>SESSION-ONLY WORKBENCH · NOT PERSISTED</b><span>Local drafts stay in this mounted page session. Nothing is saved to HOWDI, scheduled, approved, activated, or redeemable.</span></div>;
}
function emptyList(text) {
  return <div className="card fm-empty" role="status"><b>{text}</b><span>There are no matching local proposals in this page session.</span></div>;
}

export function FinanceCouponManager({ grants = [], records = [], setRecords = () => {} }) {
  const permission = globalFinancePermissions(grants);
  const [draft, setDraft] = useState(emptyCoupon);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState([]);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [viewId, setViewId] = useState(null);
  const [viewMode, setViewMode] = useState("builder");
  const [compareId, setCompareId] = useState(null);
  const [batchCount, setBatchCount] = useState("5");
  const [generateError, setGenerateError] = useState("");
  const canCreate = permission["finance.coupon.create"];
  const canEdit = permission["finance.coupon.edit"];
  const visible = useMemo(() => records.filter((record) => {
    const values = record.values || {};
    const valid = validateCouponDraft(values).length === 0;
    return (statusFilter === "ALL" || (statusFilter === "INCOMPLETE" ? !valid : valid)) &&
      `${values.code || ""} ${values.fundingOwner || ""} ${(values.domains || []).join(" ")}`.toLowerCase().includes(search.trim().toLowerCase());
  }), [records, search, statusFilter]);

  if (!permission["finance.coupon.read"]) return <CouponPageHead><BlockedState title="Coupon access not granted" detail="This screen requires an explicit global finance.coupon.read grant. No role label is treated as permission." /></CouponPageHead>;

  const patch = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const setArray = (field) => (value) => patch(field, value);
  const setMultiFromInput = (field, value) => patch(field, value);
  const startEdit = (record) => {
    if (!canEdit) return;
    setDraft({ ...emptyCoupon(), ...record.values }); setEditingId(record.id); setErrors([]); setMessage(`Editing ${record.values.code} in this session only.`); setViewId(null); setViewMode("builder");
  };
  const resetForm = () => { setDraft(emptyCoupon()); setEditingId(null); setErrors([]); setMessage(""); };
  const saveDraft = (event) => {
    event.preventDefault(); setMessage("");
    if (editingId ? !canEdit : !canCreate) { setMessage("A matching explicit global create/edit grant is required."); return; }
    const validation = validateCouponDraft(draft);
    const normalizedCode = String(draft.code || "").trim().toUpperCase();
    if (records.some((record) => record.id !== editingId && String(record.values?.code || "").toUpperCase() === normalizedCode)) validation.push({ field: "code", message: "This code already exists in this session workbench." });
    setErrors(validation);
    if (validation.length) return;
    const next = localDraftRecord("COUPON", { ...draft, code: normalizedCode });
    if (editingId) {
      const existing = records.find((record) => record.id === editingId);
      const updated = { ...localDraftRecord("COUPON", { ...draft, code: normalizedCode }, { id: editingId }), localVersion: (existing?.localVersion || 1) + 1, createdAt: existing?.createdAt || new Date().toISOString() };
      setRecords(records.map((record) => record.id === editingId ? updated : record));
      setMessage("Local coupon draft updated in this session. No server save occurred.");
    } else {
      setRecords([next, ...records]);
      setMessage("Local coupon draft added to this session. It is not redeemable or server-confirmed.");
    }
    setDraft(emptyCoupon()); setEditingId(null);
  };
  const addBatch = () => {
    setGenerateError("");
    if (!canCreate) { setGenerateError("An explicit global finance.coupon.create grant is required."); return; }
    const count = Number(batchCount);
    try {
      const codes = generateUniqueCouponCodes(count, records.map((record) => record.values?.code));
      const batch = codes.map((code) => ({ ...localDraftRecord("COUPON", { ...emptyCoupon(), code }), batchLabel: "Local draft-code batch" }));
      setRecords([...batch, ...records]);
      setMessage(`${batch.length} non-redeemable local code drafts added. Complete and validate each before any protected workflow.`);
    } catch (error) { setGenerateError(error.message); }
  };
  const discard = (record) => {
    if (!window.confirm(`Discard the unsaved session draft ${record.values?.code || ""}?`)) return;
    setRecords(records.filter((item) => item.id !== record.id));
    if (viewId === record.id) setViewId(null);
    if (compareId === record.id) setCompareId(null);
    setMessage("Unsaved session draft discarded. No server record was changed.");
  };
  const viewRecord = records.find((record) => record.id === viewId);
  const compareRecord = records.find((record) => record.id === compareId);
  const activeForm = (editingId ? canEdit : canCreate);

  return <CouponPageHead>
    <header className="fm-title"><div><p className="fin-kicker">F07 · FINANCE COUPONS</p><h2>Coupon & promotion manager</h2><p>Create and validate local promotion proposals. Server eligibility, issuance, redemption, budget, audit and activation are not connected.</p></div><span className="chip hold">REDEMPTION DISABLED</span></header>
    <SessionNotice />
    <GrantGrid permissions={permission} actions={["finance.coupon.read", "finance.coupon.create", "finance.coupon.edit", "finance.coupon.review", "finance.coupon.approve", "finance.coupon.pause"]} />
    <nav className="fm-tabs" aria-label="Coupon manager views"><button type="button" className={viewMode === "builder" ? "active" : ""} onClick={() => { setViewMode("builder"); setViewId(null); }}>Draft builder</button><button type="button" className={viewMode === "review" ? "active" : ""} onClick={() => { setViewMode("review"); setViewId(records[0]?.id || null); }}>Local review</button></nav>
    {message ? <p className="fm-feedback" role="status" aria-live="polite">{message}</p> : null}
    {viewMode === "review" && viewRecord ? <section className="card fm-review" aria-labelledby="fm-coupon-review-title"><div className="fm-section-head"><div><p className="fin-kicker">LOCAL REVIEW · UNSAVED</p><h3 id="fm-coupon-review-title">{viewRecord.values.code || "Untitled local coupon"}</h3></div><span className="fin-state-chip">Not submitted</span></div><ReviewCoupon record={viewRecord} /><div className="fm-actions"><button className="btn" type="button" onClick={() => setCompareId(viewRecord.id)}>Compare with stored policy</button><button className="btn" type="button" disabled={!canEdit} onClick={() => startEdit(viewRecord)}>Edit local draft</button><button className="btn" type="button" onClick={() => discard(viewRecord)}>Discard session draft</button><button className="btn" type="button" disabled title="Protected coupon review API is unavailable">Submit for review · unavailable</button><button className="btn" type="button" disabled title="No distinct-checker approval API is available">Approve · unavailable</button><button className="btn" type="button" disabled title="Protected coupon pause API is unavailable">Pause · unavailable</button><button className="btn" type="button" disabled title="Protected coupon expiry API is unavailable">Expire · unavailable</button><button className="btn" type="button" disabled title="Protected coupon revocation API is unavailable">Revoke · unavailable</button><button className="btn" type="button" onClick={() => { setViewMode("builder"); setViewId(null); }}>Back to builder</button></div>{compareRecord ? <div className="fm-compare" role="status"><b>Stored coupon rule</b><span>Unavailable · no protected coupon read/version API is available.</span><b>Proposed local draft</b><span>{compareRecord.values.code} · {compareRecord.values.discountType} · no persistence or activation.</span></div> : null}<div className="fm-block-note"><b>Review/approval unavailable.</b> A local preview does not identify a separate checker, persist a review, or create an audit entry. No staff identity is assigned as maker or checker.</div></section>
      : viewMode === "review" ? <div>{emptyList("No local coupon draft to review")}<button className="btn" type="button" onClick={() => setViewMode("builder")}>Back to builder</button></div> : <div className="fm-coupon-layout">
        <form className="card fm-editor" onSubmit={saveDraft} aria-label="Local coupon draft editor">
          <div className="fm-section-head"><div><p className="fin-kicker">{editingId ? "EDIT SESSION DRAFT" : "NEW PROPOSAL"}</p><h3>{editingId ? "Edit local coupon draft" : "Coupon conditions"}</h3></div><span className="fin-state-chip">{activeForm ? "Edit enabled · local" : "No create/edit grant"}</span></div>
          <fieldset disabled={!activeForm} className="fm-fieldset">
            <div className="fm-form-grid fm-two">
              <Field label="Coupon code" error={fieldError(errors, "code")}><Input id="fm-code" autoComplete="off" maxLength={40} value={draft.code} onChange={(v) => patch("code", v.toUpperCase())} placeholder="e.g. LOCAL-SUMMER (draft only)" /></Field>
              <Field label="Coupon name" error={fieldError(errors, "name")}><Input id="fm-name" maxLength={120} value={draft.name} onChange={(v) => patch("name", v)} /></Field>
              <Field label="Discount type" error={fieldError(errors, "discountType")}><Select id="fm-discountType" value={draft.discountType} onChange={(v) => patch("discountType", v)} options={[["FIXED", "Fixed value"], ["PERCENT", "Percentage"], ["FEE_WAIVER", "Fee waiver · subject to policy"]]} /></Field>
              {draft.discountType !== "FEE_WAIVER" ? <Field label={draft.discountType === "PERCENT" ? "Discount percent" : "Discount amount · paise"} hint={draft.discountType === "PERCENT" ? "Maximum discount is required; percentage is converted to basis points for the API proposal." : "INR minor units are paise. No order calculation is performed here."} error={fieldError(errors, "discountValue")}><Input id="fm-discountValue" type="number" min="0" step={draft.discountType === "PERCENT" ? "0.01" : "1"} value={draft.discountValue} onChange={(v) => patch("discountValue", v)} /></Field> : null}
              {draft.discountType === "PERCENT" ? <Field label="Maximum discount · paise" error={fieldError(errors, "maxDiscountMinor")}><Input id="fm-maxDiscountMinor" type="number" min="1" step="1" value={draft.maxDiscountMinor} onChange={(v) => patch("maxDiscountMinor", v)} /></Field> : null}
              <Field label="Currency" hint="Codex contract currently accepts INR only; proposal amounts use paise." error={fieldError(errors, "currency")}><Select id="fm-currency" value={draft.currency} onChange={(v) => patch("currency", v)} options={[["", "Select currency"], ["INR", "INR · paise"]]} /></Field>
              <Field label="Minimum order · paise" error={fieldError(errors, "minimumOrderMinor")}><Input id="fm-minimumOrderMinor" type="number" min="0" step="1" value={draft.minimumOrderMinor} onChange={(v) => patch("minimumOrderMinor", v)} placeholder="Optional" /></Field>
              {draft.discountType === "FEE_WAIVER" ? <ToggleList id="fm-waivableChargeCodes" label="Allowed fee-waiver codes · proposal only" values={COUPON_FEE_CODES} selected={draft.waivableChargeCodes} onChange={setArray("waivableChargeCodes")} /> : null}
              <Field label="Starts at · local time" error={fieldError(errors, "startAt")}><Input id="fm-startAt" type="datetime-local" value={draft.startAt} onChange={(v) => patch("startAt", v)} /></Field>
              <Field label="Ends at · local time" error={fieldError(errors, "endAt")}><Input id="fm-endAt" type="datetime-local" value={draft.endAt} onChange={(v) => patch("endAt", v)} /></Field>
              <Field label="IANA time zone" hint="The server must interpret this zone before any activation." error={fieldError(errors, "timeZone")}><Input id="fm-timeZone" value={draft.timeZone} onChange={(v) => patch("timeZone", v)} placeholder="Asia/Kolkata" /></Field>
              <Field label="Campaign budget · paise" hint="Required by the Codex DTO. Proposal limit only; no budget is reserved." error={fieldError(errors, "campaignBudgetMinor")}><Input id="fm-campaignBudgetMinor" type="number" min="1" step="1" value={draft.campaignBudgetMinor} onChange={(v) => patch("campaignBudgetMinor", v)} /></Field>
            </div>
            <div className="fm-form-grid fm-three">
              <Field label="Overall redemption limit" error={fieldError(errors, "maxRedemptions")}><Input id="fm-maxRedemptions" type="number" min="1" value={draft.maxRedemptions} onChange={(v) => patch("maxRedemptions", v)} placeholder="Optional" /></Field>
              <Field label="Limit per user" error={fieldError(errors, "maxPerUser")}><Input id="fm-maxPerUser" type="number" min="1" value={draft.maxPerUser} onChange={(v) => patch("maxPerUser", v)} placeholder="Optional" /></Field>
              <Field label="Required limit per order · 1–100" error={fieldError(errors, "maxPerOrder")}><Input id="fm-maxPerOrder" type="number" min="1" max="100" step="1" value={draft.maxPerOrder} onChange={(v) => patch("maxPerOrder", v)} /></Field>
            </div>
            <div className="fm-form-grid fm-two">
              <Field label="Discount funding responsibility" error={fieldError(errors, "fundingOwner")}><Select id="fm-fundingOwner" value={draft.fundingOwner} onChange={(v) => patch("fundingOwner", v)} options={FUNDERS.map((funder) => [funder, funder.replaceAll("_", " ")])} /></Field>
              {draft.fundingOwner !== "HOWDI" ? <Field label="Funding party / campaign reference" error={fieldError(errors, "fundingReference")}><Input id="fm-fundingReference" value={draft.fundingReference} onChange={(v) => patch("fundingReference", v)} /></Field> : null}
              <Field label="Customer eligibility" error={fieldError(errors, "customerEligibility")}><Select id="fm-customerEligibility" value={draft.customerEligibility} onChange={(v) => patch("customerEligibility", v)} options={CUSTOMER_GROUPS} /></Field>
            </div>
            <label className="fm-inline-check"><input type="checkbox" checked={draft.firstQualifyingTransaction} onChange={(event) => patch("firstQualifyingTransaction", event.target.checked)} /><span>Propose first qualifying order rule <small>Server must establish first-order eligibility from authoritative records.</small></span></label>
            <ToggleList id="fm-memberships" label="Approved account plan criteria · proposal only" values={COUPON_MEMBERSHIPS} selected={draft.memberships} onChange={setArray("memberships")} />
            <div className="fm-form-grid fm-two">
              <Field label="Customer segment references" hint="Comma-separated public refs; server resolves them. These and the optional extra refs map to segmentRefs." error={fieldError(errors, "customerSegments")}><Input id="fm-customerSegments" value={draft.customerSegments} onChange={(v) => setMultiFromInput("customerSegments", v)} placeholder="No segment catalog connected" /></Field>
              <Field label="Additional segment references" hint="Merged into the API's segmentRefs collection; not a separate permission list." error={fieldError(errors, "userGroups")}><Input id="fm-userGroups" value={draft.userGroups} onChange={(v) => patch("userGroups", v)} /></Field>
            </div>
            <ToggleList id="fm-domains" label="Business/product eligibility · proposal only" values={COUPON_DOMAINS} selected={draft.domains} onChange={setArray("domains")} />
            <p className="fm-hint">Domain choices map to the backend's canonical coupon verticals: SHOP, WORK, MOVE, LEARN, ORGANISATION, CONNECT, SPARK, STUDIO, and BOOST. Product, service, category, and partner references narrow eligibility further. No Finance API is mounted.</p>
            <div className="fm-form-grid fm-two">
              <Field label="Product references" hint="Comma-separated server-owned product references."><Input id="fm-productReferences" value={draft.productReferences} onChange={(v) => patch("productReferences", v)} /></Field>
              <Field label="Category references" hint="Comma-separated category references."><Input id="fm-categoryReferences" value={draft.categoryReferences} onChange={(v) => patch("categoryReferences", v)} /></Field>
              <Field label="Vendor / partner references" hint="Comma-separated verified partner references."><Input id="fm-partnerReferences" value={draft.partnerReferences} onChange={(v) => patch("partnerReferences", v)} /></Field>
              <Field label="Campaign references" hint="Comma-separated approved campaign IDs."><Input id="fm-campaignReferences" value={draft.campaignReferences} onChange={(v) => patch("campaignReferences", v)} /></Field>
            </div>
            <div className="fm-form-grid fm-three">
              <Field label="Country code"><Input id="fm-country" maxLength={2} value={draft.country} onChange={(v) => patch("country", v.toUpperCase())} placeholder="Optional" /></Field>
              <Field label="State public reference"><Input id="fm-state" value={draft.state} onChange={(v) => patch("state", v.trim())} placeholder="Optional" /></Field>
              <Field label="City public reference"><Input id="fm-city" value={draft.city} onChange={(v) => patch("city", v.trim())} placeholder="Optional" /></Field>
            </div>
            <div className="fm-form-grid fm-two">
              <Field label="Eligible service references"><Input id="fm-serviceAreaReferences" value={draft.serviceAreaReferences} onChange={(v) => patch("serviceAreaReferences", v)} /></Field>
              <Field label="Eligible payment-method references" hint="Only provider-approved methods may be enforced."><Input id="fm-paymentMethods" value={draft.paymentMethods} onChange={(v) => patch("paymentMethods", v)} /></Field>
            </div>
            <div className="fm-form-grid fm-two">
              <Field label="Excluded product references"><Input id="fm-excludedProductReferences" value={draft.excludedProductReferences} onChange={(v) => patch("excludedProductReferences", v)} /></Field>
              <Field label="Excluded service references"><Input id="fm-excludedServiceReferences" value={draft.excludedServiceReferences} onChange={(v) => patch("excludedServiceReferences", v)} /></Field>
              <Field label="Optional scope reference"><Input id="fm-scopeReference" value={draft.scopeReference} onChange={(v) => patch("scopeReference", v)} /></Field>
              <Field label="Proposal notes"><Input id="fm-notes" maxLength={1000} value={draft.notes} onChange={(v) => patch("notes", v)} /></Field>
            </div>
            {draft.allowStacking ? <Field label="Approved stacking policy reference" error={fieldError(errors, "stackingPolicyReference")}><Input id="fm-stackingPolicyReference" value={draft.stackingPolicyReference} onChange={(v) => patch("stackingPolicyReference", v)} /></Field> : null}
            {draft.allowStacking ? <Field label="Mutually exclusive coupon public references"><Input id="fm-mutuallyExclusiveWith" value={draft.mutuallyExclusiveWith} onChange={(v) => patch("mutuallyExclusiveWith", v)} /></Field> : null}
            <label className="fm-inline-check"><input type="checkbox" checked={draft.institutionFeeOnly} onChange={(event) => patch("institutionFeeOnly", event.target.checked)} /><span>Restrict to institution fee obligations <small>Server still must verify institution authority, issued obligation and settlement ownership.</small></span></label>
            <label className="fm-inline-check"><input type="checkbox" checked={draft.allowStacking} onChange={(event) => patch("allowStacking", event.target.checked)} /><span>Propose stacking with other discounts <small>Default off. Backend must enforce non-stacking and approved exceptions.</small></span></label>
          </fieldset>
          <ErrorList errors={errors} />
          <div className="fm-actions"><button className="btn primary" type="submit" disabled={!activeForm}>{editingId ? "Update session draft" : "Add session draft"}</button>{editingId ? <button className="btn" type="button" onClick={resetForm}>Cancel edit</button> : null}</div>
          <div className="fm-block-note"><b>Not a coupon issue or approval.</b> This browser does not call any coupon API. No creation, edit, pause, budget reservation, redemption, expiry, revocation, or audit event reaches the server.</div>
        </form>
        <aside className="fm-side">
          <section className="card fm-panel"><div className="fm-section-head"><div><p className="fin-kicker">CODE BATCH</p><h3>Generate local draft codes</h3></div><span className="fin-state-chip">Never redeemable</span></div><div className="fm-batch-row"><Field label="Codes to generate"><Input id="fm-batchCount" type="number" min="1" max="100" value={batchCount} onChange={setBatchCount} /></Field><button className="btn" type="button" disabled={!canCreate} onClick={addBatch}>Add batch</button></div>{generateError ? <p className="fm-error" role="alert">{generateError}</p> : null}<p className="fm-hint">Generated `LOCAL-…` codes are placeholders, not reserved or registered coupon codes.</p></section>
          <section className="card fm-panel"><div className="fm-section-head"><div><p className="fin-kicker">SESSION WORKBENCH</p><h3>Local proposals</h3></div><span className="fin-state-chip">{records.length} total</span></div><div className="fm-filter-row"><Field label="Search local drafts"><Input type="search" value={search} onChange={setSearch} placeholder="Code, funder, domain" /></Field><Field label="Validation"><Select value={statusFilter} onChange={setStatusFilter} options={[["ALL", "All"], ["VALID", "Valid locally"], ["INCOMPLETE", "Needs fields"]]} /></Field></div>{visible.length ? <ul className="fm-record-list">{visible.map((record) => <CouponRecord key={record.id} record={record} onView={() => { setViewId(record.id); setViewMode("review"); }} onEdit={() => startEdit(record)} onDiscard={() => discard(record)} canEdit={canEdit} />)}</ul> : emptyList("No matching coupon drafts")}</section>
          <section className="card fm-panel"><div className="fm-section-head"><div><p className="fin-kicker">AUTHORITATIVE DATA</p><h3>Usage & budget</h3></div></div><div className="fm-unavailable-grid"><div><span>Redemption count</span><b>Unavailable</b></div><div><span>Budget consumed</span><b>Unavailable</b></div><div><span>Eligible customer count</span><b>Unavailable</b></div></div><p className="fm-hint">Only authenticated server-side evaluation can verify membership, first order, customer segment, location, usage, eligible charge components and campaign budget.</p></section>
        </aside>
      </div>}
  </CouponPageHead>;
}

function CouponRecord({ record, onView, onEdit, onDiscard, canEdit }) {
  const errors = validateCouponDraft(record.values || {});
  return <li><div className="fm-record-main"><b>{record.values?.code || "Untitled local code"}</b><span>{errors.length ? "Needs fields" : "Valid locally · not server checked"}</span><small>{(record.values?.domains || []).join(" · ") || "No domain selected"}</small></div><div className="fm-record-actions"><button type="button" className="btn sm" onClick={onView}>View</button><button type="button" className="btn sm" onClick={onEdit} disabled={!canEdit}>Edit</button><button type="button" className="btn sm" onClick={onDiscard}>Discard</button></div></li>;
}
function ReviewCoupon({ record }) {
  const value = record.values || {};
  const errors = validateCouponDraft(value);
  const fields = [
    ["Discount", `${value.discountType || "Unspecified"}${value.discountValue ? ` · ${value.discountValue}` : ""} ${value.currency || ""}`],
    ["Eligibility", `${value.customerEligibility || "Unspecified"}${value.firstQualifyingTransaction ? " · first transaction proposal" : ""}`],
    ["Membership criteria", (value.memberships || []).join(", ") || "None selected"],
    ["Business scope", (value.domains || []).join(", ") || "None selected"],
    ["Funding", `${value.fundingOwner || "Unspecified"}${value.fundingReference ? ` · ${value.fundingReference}` : ""}`],
    ["Validity", `${value.startAt || "Start missing"} to ${value.endAt || "End missing"} · ${value.timeZone || "Zone missing"}`],
    ["Limits", `Overall ${value.maxRedemptions || "unset"} · per user ${value.maxPerUser || "unset"} · per order ${value.maxPerOrder || "unset"}`],
    ["Local version / author", `LOCAL v${record.localVersion || 1} · current mounted staff session (not server-attributed)`],
    ["Local timestamps", `${record.createdAt || "Unavailable"} · last edited ${record.changedAt || "Unavailable"}`],
  ];
  return <><dl className="fm-review-facts">{fields.map(([label, detail]) => <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}</dl><div className="fm-validation fm-review-validation" role="status"><b>{errors.length ? `${errors.length} local validation issue${errors.length === 1 ? "" : "s"}` : "Local field validation passed"}</b><span>This is form validation only; it does not establish eligibility, enforce a discount cap, authorize funding, or approve a coupon.</span></div>{!errors.length ? <details className="fm-dto-preview"><summary>Codex contract-shaped coupon proposal · not sent</summary><pre>{JSON.stringify(toCouponDraftDto(value), null, 2)}</pre><small>The Codex source has no mounted HTTP draft route. No request, save, review, or approval occurred.</small></details> : null}</>;
}
function CouponPageHead({ children }) {
  return <div className="fm-screen" data-testid="finance-coupon-manager">{children}</div>;
}
function fieldError(errors, field) { return errors.find((error) => error.field === field)?.message; }

export function FinanceChargeManager({ grants = [], records = [], setRecords = () => {} }) {
  const permission = globalFinancePermissions(grants);
  const [draft, setDraft] = useState(emptyCharge);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState([]);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [viewId, setViewId] = useState(null);
  const [viewMode, setViewMode] = useState("builder");
  const [compareId, setCompareId] = useState(null);
  const canDraft = permission["finance.pricing.draft"];
  const canEdit = permission["finance.pricing.draft"];
  const visible = useMemo(() => records.filter((record) => {
    const value = record.values || {};
    const queryMatch = `${value.name || ""} ${value.code || ""} ${value.category || ""} ${value.businessDomain || ""}`.toLowerCase().includes(search.trim().toLowerCase());
    return queryMatch && (categoryFilter === "ALL" || value.category === categoryFilter);
  }), [records, search, categoryFilter]);

  if (!permission["finance.pricing.read"]) return <div className="fm-screen"><header className="fm-title"><div><p className="fin-kicker">F08 · FINANCE CHARGES</p><h2>Charges & fee configuration</h2></div></header><BlockedState title="Pricing access not granted" detail="This screen requires an explicit global finance.pricing.read grant. No role label is treated as permission." /></div>;
  const patch = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const startEdit = (record) => { if (!canEdit) return; setDraft({ ...emptyCharge(), ...record.values }); setEditingId(record.id); setErrors([]); setMessage(`Editing ${record.values.code} in this session only.`); setViewId(null); setViewMode("builder"); };
  const reset = () => { setDraft(emptyCharge()); setEditingId(null); setErrors([]); setMessage(""); };
  const patchTier = (index, field, value) => patch("tiers", draft.tiers.map((tier, row) => row === index ? { ...tier, [field]: value } : tier));
  const addTier = () => {
    const last = draft.tiers[draft.tiers.length - 1];
    const nextStart = Number(last?.toPaiseExclusive);
    if (!Number.isSafeInteger(nextStart) || nextStart <= Number(last?.fromPaise)) {
      setErrors([{ field: "tiers", message: "Set the current tier's exclusive end before adding another tier." }]);
      return;
    }
    patch("tiers", [...draft.tiers, { fromPaise: String(nextStart), toPaiseExclusive: "", method: "FIXED", fixedPaise: "", percentage: "" }]);
    setErrors([]);
  };
  const removeFinalTier = () => {
    if (draft.tiers.length <= 1) return;
    const tiers = draft.tiers.slice(0, -1).map((tier, index) => index === draft.tiers.length - 2 ? { ...tier, toPaiseExclusive: "" } : tier);
    patch("tiers", tiers); setErrors([]);
  };
  const save = (event) => {
    event.preventDefault(); setMessage("");
    if (!canDraft) { setMessage("An explicit global finance.pricing.draft grant is required."); return; }
    const validation = validateChargeDraft(draft);
    if (records.some((record) => record.id !== editingId && String(record.values?.code || "").toUpperCase() === String(draft.code || "").trim().toUpperCase())) validation.push({ field: "code", message: "A local proposal already uses this code." });
    setErrors(validation); if (validation.length) return;
    const values = { ...draft, code: String(draft.code).trim().toUpperCase() };
    if (editingId) {
      const existing = records.find((record) => record.id === editingId);
      const updated = { ...localDraftRecord("CHARGE", values, { id: editingId }), localVersion: (existing?.localVersion || 1) + 1, createdAt: existing?.createdAt || new Date().toISOString() };
      setRecords(records.map((record) => record.id === editingId ? updated : record));
      setMessage("Local charge proposal updated in this session. No server save occurred.");
    } else {
      setRecords([localDraftRecord("CHARGE", values), ...records]);
      setMessage("Local charge proposal added to this session only. No pricing policy was stored or activated.");
    }
    setDraft(emptyCharge()); setEditingId(null);
  };
  const record = records.find((item) => item.id === viewId);
  const compareRecord = records.find((item) => item.id === compareId);

  return <div className="fm-screen" data-testid="finance-charge-manager">
    <header className="fm-title"><div><p className="fin-kicker">F08 · FINANCE CHARGES</p><h2>Charges & fee configuration</h2><p>Prepare a local policy proposal for fees, commissions and provider/legal charge definitions. Nothing here is an approved rate.</p></div><span className="chip hold">NO LIVE POLICY</span></header>
    <SessionNotice />
    <GrantGrid permissions={permission} actions={["finance.pricing.read", "finance.pricing.draft", "finance.pricing.review", "finance.pricing.approve"]} />
    {message ? <p className="fm-feedback" role="status" aria-live="polite">{message}</p> : null}
    <nav className="fm-tabs" aria-label="Charge manager views"><button className={viewMode === "builder" ? "active" : ""} type="button" onClick={() => { setViewMode("builder"); setViewId(null); }}>Draft builder</button><button className={viewMode === "review" ? "active" : ""} type="button" onClick={() => { setViewMode("review"); setViewId(records[0]?.id || null); }}>Local review</button></nav>
    {viewMode === "review" && record ? <section className="card fm-review" aria-labelledby="fm-charge-review-title"><div className="fm-section-head"><div><p className="fin-kicker">LOCAL POLICY REVIEW · UNSAVED</p><h3 id="fm-charge-review-title">{record.values.name}</h3></div><span className="fin-state-chip">Local proposal</span></div><ReviewCharge record={record} /><div className="fm-actions"><button className="btn" type="button" disabled={!canEdit} onClick={() => startEdit(record)}>Edit proposal</button><button className="btn" type="button" onClick={() => setCompareId(record.id)}>Compare to active version</button><button className="btn" type="button" disabled title="Protected pricing review API is unavailable">Submit for review · unavailable</button><button className="btn" type="button" disabled title="Approval requires distinct authorized checker and protected workflow">Approve · unavailable</button><button className="btn" type="button" disabled title="Protected policy scheduling API is unavailable">Schedule · unavailable</button><button className="btn" type="button" disabled title="Protected policy pause API is unavailable">Pause · unavailable</button><button className="btn" type="button" disabled title="Protected policy retirement API is unavailable">Retire · unavailable</button><button className="btn" type="button" onClick={() => { setViewMode("builder"); setViewId(null); }}>Back to builder</button></div>{compareRecord ? <div className="fm-compare" role="status"><b>Persisted policy version</b><span>Unavailable · no protected policy read/version API is mounted.</span><b>Local proposal</b><span>{compareRecord.values.code} · not saved, scheduled, approved or effective.</span></div> : null}<div className="fm-block-note"><b>Protected actions stay unavailable.</b> Completed transactions cannot be changed retroactively. No staff identity is assigned as maker or checker.</div></section>
      : viewMode === "review" ? <div>{emptyList("No local charge proposal to review")}<button className="btn" type="button" onClick={() => setViewMode("builder")}>Back to builder</button></div> : <div className="fm-charge-layout">
        <form className="card fm-editor" onSubmit={save} aria-label="Local charge policy proposal editor">
          <div className="fm-section-head"><div><p className="fin-kicker">POLICY DRAFT · SESSION ONLY</p><h3>{editingId ? "Edit charge proposal" : "Charge definition"}</h3></div><span className="fin-state-chip">{canDraft ? "Draft grant present" : "Read only"}</span></div>
          <fieldset disabled={!canDraft} className="fm-fieldset">
            <div className="fm-form-grid fm-two">
              <Field label="Charge name" error={fieldError(errors, "name")}><Input id="fm-name" value={draft.name} onChange={(v) => patch("name", v)} maxLength={120} /></Field>
              <Field label="Unique charge code" error={fieldError(errors, "code")}><Input id="fm-code" value={draft.code} onChange={(v) => patch("code", v.toUpperCase())} maxLength={40} autoComplete="off" /></Field>
              <Field label="Charge category" error={fieldError(errors, "category")}><Select id="fm-category" value={draft.category} onChange={(v) => patch("category", v)} options={CHARGE_CATEGORIES.map((v) => [v, v.replaceAll("_", " ")])} /></Field>
              <Field label="Calculation method" error={fieldError(errors, "method")}><Select id="fm-method" value={draft.method} onChange={(v) => patch("method", v)} options={CHARGE_METHODS.map((v) => [v, v === "PERCENTAGE" ? "Percentage" : v === "TIERED" ? "Tiered" : "Fixed amount"])} /></Field>
              {draft.method === "FIXED" ? <Field label="Fixed amount · paise" hint="Proposal input only; does not imply a configured fee." error={fieldError(errors, "fixedAmountMinor")}><Input id="fm-fixedAmountMinor" type="number" min="0" step="1" value={draft.fixedAmountMinor} onChange={(v) => patch("fixedAmountMinor", v)} /></Field> : null}
              {draft.method === "PERCENTAGE" ? <Field label="Percentage" hint="Converted to integer basis points for the Codex DTO." error={fieldError(errors, "percentage")}><Input id="fm-percentage" type="number" min="0" max="100" step="0.01" value={draft.percentage} onChange={(v) => patch("percentage", v)} /></Field> : null}
              <Field label="Minimum · paise" error={fieldError(errors, "minimumMinor")}><Input id="fm-minimumMinor" type="number" min="0" value={draft.minimumMinor} onChange={(v) => patch("minimumMinor", v)} placeholder="Optional" /></Field>
              <Field label="Maximum · paise" error={fieldError(errors, "maximumMinor")}><Input id="fm-maximumMinor" type="number" min="0" value={draft.maximumMinor} onChange={(v) => patch("maximumMinor", v)} placeholder="Optional" /></Field>
              <Field label="Currency" hint="Codex contract currently accepts INR only; amounts use paise." error={fieldError(errors, "currency")}><Select id="fm-currency" value={draft.currency} onChange={(v) => patch("currency", v)} options={[["", "Select currency"], ["INR", "INR · paise"]]} /></Field>
              <Field label="Calculation basis" error={fieldError(errors, "calculationBasis")}><Select id="fm-calculationBasis" value={draft.calculationBasis} onChange={(v) => patch("calculationBasis", v)} options={[["", "Select contract basis"], ...CHARGE_BASES.map((v) => [v, v.replaceAll("_", " ")])]} /></Field>
              <Field label="Vertical scope" hint="Mapped to Codex scope.verticals." error={fieldError(errors, "businessDomain")}><Select id="fm-businessDomain" value={draft.businessDomain} onChange={(v) => patch("businessDomain", v)} options={[["", "Select a vertical"], ...CHARGE_DOMAINS.map((v) => [v, v.replaceAll("_", " ")])]} /></Field>
              <Field label="Service public references" hint="Comma-separated server-owned public refs." error={fieldError(errors, "serviceCategory")}><Input id="fm-serviceCategory" value={draft.serviceCategory} onChange={(v) => patch("serviceCategory", v)} placeholder="Optional service references" /></Field>
            </div>
            {draft.method === "TIERED" ? <fieldset className="fm-tier-editor"><legend>Contiguous amount tiers · paise</legend>{draft.tiers.map((tier, index) => <div className="fm-tier-row" key={index}>
              <Field label="From paise"><Input id={"fm-tier-from-" + index} type="number" min="0" value={tier.fromPaise} disabled={index > 0} onChange={(v) => patchTier(index, "fromPaise", v)} /></Field>
              <Field label={index === draft.tiers.length - 1 ? "To paise · leave blank for final tier" : "To paise · exclusive"}><Input id={"fm-tier-to-" + index} type="number" min="1" value={tier.toPaiseExclusive} onChange={(v) => patchTier(index, "toPaiseExclusive", v)} /></Field>
              <Field label="Tier calculation"><Select id={"fm-tier-method-" + index} value={tier.method} onChange={(v) => patchTier(index, "method", v)} options={[["FIXED", "Fixed paise"], ["PERCENTAGE", "Percentage"]]} /></Field>
              {tier.method === "FIXED" ? <Field label="Fixed paise"><Input id={"fm-tier-fixed-" + index} type="number" min="0" value={tier.fixedPaise} onChange={(v) => patchTier(index, "fixedPaise", v)} /></Field> : <Field label="Percentage"><Input id={"fm-tier-percent-" + index} type="number" min="0" max="100" step="0.01" value={tier.percentage} onChange={(v) => patchTier(index, "percentage", v)} /></Field>}
            </div>)}<div className="fm-actions"><button className="btn" type="button" onClick={addTier}>Add next tier</button>{draft.tiers.length > 1 ? <button className="btn" type="button" onClick={removeFinalTier}>Remove final tier</button> : null}</div><small className="fm-hint">Ranges must be contiguous, start at 0, and leave only the last upper bound open.</small></fieldset> : null}
            <div className="fm-section-subhead">Scope and responsibility</div>
            <div className="fm-form-grid fm-three">
              <Field label="Country code · required" error={fieldError(errors, "country")}><Input id="fm-country" value={draft.country} onChange={(v) => patch("country", v.toUpperCase())} maxLength={2} /></Field>
              <Field label="State public reference" error={fieldError(errors, "state")}><Input id="fm-state" value={draft.state} onChange={(v) => patch("state", v.trim())} /></Field>
              <Field label="City public reference" error={fieldError(errors, "city")}><Input id="fm-city" value={draft.city} onChange={(v) => patch("city", v.trim())} /></Field>
              <Field label="Eligible partner public references" hint="Comma-separated public refs."><Input id="fm-partnerScope" value={draft.partnerScope} onChange={(v) => patch("partnerScope", v)} /></Field>
              <Field label="Eligible product public references" hint="Comma-separated public refs."><Input id="fm-productReferences" value={draft.productReferences} onChange={(v) => patch("productReferences", v)} /></Field>
              <Field label="Charge bearer" error={fieldError(errors, "responsibleParty")}><Select id="fm-responsibleParty" value={draft.responsibleParty} onChange={(v) => patch("responsibleParty", v)} options={[["", "Select charge bearer"], ...CHARGE_BEARERS.map((v) => [v, v.replaceAll("_", " ")])]} /></Field>
              {["PARTNER", "MERCHANT"].includes(draft.responsibleParty) ? <><Field label="Merchant public reference" error={fieldError(errors, "merchantReference")}><Input id="fm-merchantReference" value={draft.merchantReference} onChange={(v) => patch("merchantReference", v)} /></Field><Field label="Settlement owner public reference" error={fieldError(errors, "settlementOwnerReference")}><Input id="fm-settlementOwnerReference" value={draft.settlementOwnerReference} onChange={(v) => patch("settlementOwnerReference", v)} /></Field></> : null}
            </div>
            <div className="fm-form-grid fm-two"><Field label="Tax configuration state" error={fieldError(errors, "taxStatus")}><Select id="fm-taxStatus" value={draft.taxStatus} onChange={(v) => patch("taxStatus", v)} options={TAX_STATUSES.map((v) => [v, v.replaceAll("_", " ")])} /></Field><Field label="Proposal notes"><Input id="fm-charge-notes" maxLength={1000} value={draft.notes} onChange={(v) => patch("notes", v)} /></Field></div>
            <div className="fm-form-grid fm-two">
              <Field label="Legal / tax public reference" hint="The UI cannot mark a legal reference verified." error={fieldError(errors, "legalReference")}><Input id="fm-legalReference" value={draft.legalReference} onChange={(v) => patch("legalReference", v)} /></Field>
              <Field label="Provider contract / rate reference" hint="Required for gateway and third-party provider costs; never infer ₹0." error={fieldError(errors, "providerReference")}><Input id="fm-providerReference" value={draft.providerReference} onChange={(v) => patch("providerReference", v)} /></Field>
              <Field label="Effective start · browser local time" error={fieldError(errors, "effectiveStart")}><Input id="fm-effectiveStart" type="datetime-local" value={draft.effectiveStart} onChange={(v) => patch("effectiveStart", v)} /></Field>
              <Field label="Effective end · optional browser local time" error={fieldError(errors, "effectiveEnd")}><Input id="fm-effectiveEnd" type="datetime-local" value={draft.effectiveEnd} onChange={(v) => patch("effectiveEnd", v)} /></Field>
            </div>
          </fieldset>
          <ErrorList errors={errors} />
          <div className="fm-actions"><button className="btn primary" type="submit" disabled={!canDraft}>{editingId ? "Update session proposal" : "Add session proposal"}</button>{editingId ? <button className="btn" type="button" onClick={reset}>Cancel edit</button> : null}</div>
          <div className="fm-block-note"><b>Legal/provider amounts are not activated here.</b> Proposed tax rates, processing fees, platform charges, partner allocations, commissions, cancellations and refunds require authoritative legal/contract data and protected review.</div>
        </form>
        <aside className="fm-side">
          <section className="card fm-panel"><div className="fm-section-head"><div><p className="fin-kicker">SESSION WORKBENCH</p><h3>Charge proposals</h3></div><span className="fin-state-chip">{records.length} local</span></div><div className="fm-filter-row"><Field label="Search proposals"><Input type="search" value={search} onChange={setSearch} placeholder="Name, code, domain" /></Field><Field label="Charge category"><Select value={categoryFilter} onChange={setCategoryFilter} options={[["ALL", "All categories"], ...CHARGE_CATEGORIES.map((v) => [v, v.replaceAll("_", " ")])]} /></Field></div>{visible.length ? <ul className="fm-record-list">{visible.map((item) => <ChargeRecord key={item.id} record={item} onView={() => { setViewId(item.id); setViewMode("review"); }} onEdit={() => startEdit(item)} canEdit={canEdit} onDiscard={() => { if (window.confirm(`Discard local proposal ${item.values?.code || ""}?`)) { setRecords(records.filter((record) => record.id !== item.id)); setMessage("Unsaved local proposal discarded."); } }} />)}</ul> : emptyList("No matching charge proposals")}</section>
          <section className="card fm-panel"><div className="fm-section-head"><div><p className="fin-kicker">PROTECTED SOURCES</p><h3>Unverified inputs</h3></div></div><div className="fm-unavailable-grid"><div><span>Tax/legal profile</span><b>Unavailable</b></div><div><span>Provider cost contract</span><b>Unavailable</b></div><div><span>Current policy version</span><b>Unavailable</b></div></div><p className="fm-hint">Fee ownership, partner/customer liability, merchant entity, tax treatment and schedule must be reviewed against authoritative sources before any protected action.</p></section>
          <section className="card fm-panel"><div className="fm-section-head"><div><p className="fin-kicker">AUDIT & CHECKER</p><h3>Change history</h3></div></div><div className="fm-block-note"><b>Server audit unavailable.</b> This component cannot record maker/checker identities, approval events, version hashes or changes applied to transactions.</div></section>
        </aside>
      </div>}
  </div>;
}

function ChargeRecord({ record, onView, onEdit, onDiscard, canEdit }) {
  return <li><div className="fm-record-main"><b>{record.values?.name || "Untitled charge"}</b><span>{record.values?.code || "No code"} · Local draft</span><small>{record.values?.category?.replaceAll("_", " ")} · {record.values?.businessDomain || "No business scope"}</small></div><div className="fm-record-actions"><button className="btn sm" type="button" onClick={onView}>View</button><button className="btn sm" type="button" onClick={onEdit} disabled={!canEdit}>Edit</button><button className="btn sm" type="button" onClick={onDiscard}>Discard</button></div></li>;
}
function ReviewCharge({ record }) {
  const value = record.values || {};
  const errors = validateChargeDraft(value);
  const vertical = Array.isArray(value.businessDomain) ? value.businessDomain.join(", ") : value.businessDomain;
  const calculation = value.method === "FIXED" ? "fixed " + (value.fixedAmountMinor || "—") + " paise" : value.method === "PERCENTAGE" ? (value.percentage || "—") + "% (" + Math.round(Number(value.percentage || 0) * 100) + " bps)" : value.method + " · " + (value.tiers?.length || 0) + " tiers";
  const items = [["Code / category", `${value.code} · ${value.category}`], ["Calculation", calculation], ["Basis / vertical", `${value.calculationBasis} · ${vertical || "none"}`], ["Scope", [value.country, value.state, value.city].filter(Boolean).join(" · ") || "No location scope"], ["Bearer / ownership", `${value.responsibleParty || "unset"} · merchant ${value.merchantReference || "n/a"} · settlement ${value.settlementOwnerReference || "n/a"}`], ["Tax and evidence", `${value.taxStatus} · legal ${value.legalReference || "unavailable"} · provider ${value.providerReference || "unavailable"}`], ["Effective window", `${value.effectiveStart || "start missing"} to ${value.effectiveEnd || "open"} · browser local time`], ["Local version / author", `LOCAL v${record.localVersion || 1} · current mounted staff session (not server-attributed)`], ["Local timestamps", `${record.createdAt || "Unavailable"} · last edited ${record.changedAt || "Unavailable"}`]];
  return <><dl className="fm-review-facts">{items.map(([label, detail]) => <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}</dl><div className="fm-validation fm-review-validation" role="status"><b>{errors.length ? `${errors.length} validation issue${errors.length === 1 ? "" : "s"}` : "Local proposal fields validated"}</b><span>Policy version, creator/reviewer/approver identities, audit history and effective configuration are unavailable from the current APIs.</span></div>{!errors.length ? <details className="fm-dto-preview"><summary>Codex contract-shaped charge proposal · not sent</summary><pre>{JSON.stringify(toChargePolicyDraftDto(value), null, 2)}</pre><small>The Codex source has no mounted HTTP draft route. No request, save, review, or approval occurred.</small></details> : null}</>;
}
