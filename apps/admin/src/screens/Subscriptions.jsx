import React, { useState } from "react";
import { useLive, PageHead, stateView } from "../core.jsx";

const moneyStatus = (plan) => plan.catalog_status === "AVAILABLE"
  ? "Included"
  : plan.catalog_status === "UNAVAILABLE" ? "Unavailable" : "Pricing not finalized";

export default function Subscriptions() {
  const st = useLive("/api/admin/subscriptions");
  const [selectedCode, setSelectedCode] = useState(null);
  const head = <PageHead kicker="MEMBERSHIP CATALOG" title="Subscriptions">
    <span className="pill static" role="note">Read-only · billing disabled</span>
  </PageHead>;
  const sv = stateView(st, { what: "subscriptions", need: "subscriptions.read" });
  if (sv) return <>{head}{sv}</>;

  const { plans = [], subscribers = {}, invoices = {} } = st.data;
  const counts = new Map((subscribers.counts || []).map((row) => [`${row.plan_code}:${row.status}`, row.count]));
  const selected = plans.find((plan) => plan.plan_code === selectedCode) || plans[0];
  return <>
    {head}
    <p className="hint">Paid subscription entitlements use the canonical HOWDI catalog. They do not grant organisation membership, roles, or capabilities.</p>
    {selected ? <div className="split subs">
      <div className="card planlist" role="group" aria-label="Canonical HOWDI membership plans">
        {plans.map((plan) => <button key={plan.plan_code} className={`planitem${selected.plan_code === plan.plan_code ? " sel" : ""}`}
          onClick={() => setSelectedCode(plan.plan_code)} aria-pressed={selected.plan_code === plan.plan_code}>
          <span className="pn">{plan.name}</span><span className="pp">{moneyStatus(plan)}</span>
        </button>)}
      </div>
      <section className="card" aria-label={`${selected.name} catalog details`}>
        <div className="pad">
          <div className="sectionlbl">{selected.plan_code}</div>
          <h2>{selected.name}</h2>
          <p>{selected.description}</p>
          <div className="sectionlbl">CATALOG BENEFITS</div>
          {selected.benefits?.length ? <ul>{selected.benefits.map((benefit, index) => <li key={`${index}:${benefit}`}>{benefit}</li>)}</ul> : <p className="dim">No benefits listed.</p>}
          <hr className="sep" />
          <div className="sectionlbl">RECORDED SUBSCRIPTIONS · AGGREGATE COUNTS</div>
          <ul aria-label={`${selected.name} aggregate subscription counts`}>
            {["ACTIVE", "PAUSED", "CANCELLED", "EXPIRED"].map((status) => <li key={status}>{status}: {counts.get(`${selected.plan_code}:${status}`) || 0}</li>)}
          </ul>
        </div>
      </section>
    </div> : <section className="card pad"><p className="dim">The canonical catalog is unavailable.</p></section>}
    <section className="card pad" aria-label="Subscription controls">
      <div className="sectionlbl">PURCHASE & BILLING</div>
      <p>{st.data.billing_available ? "Billing is available." : "Billing and purchases are disabled. No payment is collected or processed."}</p>
      <p>{subscribers.note || "Aggregate subscription counts only."}</p>
      <p>Legacy feature matrix: {st.data.legacy_feature_matrix?.state || "RETIRED"}; preserved records are not editable here.</p>
      <p className="hint">Invoices: <span className="chip hold">{invoices.state || "HOLD"}</span> {invoices.note}</p>
    </section>
  </>;
}
