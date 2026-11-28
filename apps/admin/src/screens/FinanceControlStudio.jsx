import React, { useMemo, useState } from "react";
import { PageHead } from "../core.jsx";
import { holds } from "../live.js";
import { PREVIEW_FIXTURES } from "./financeStudioFixtures.js";
import "./finance-control-studio.css";
import { FinanceCouponManager, FinanceChargeManager } from "./FinanceManagement.jsx";

const PAGES = [
  ["F01", "Finance dashboard"], ["F02", "Rate cards"], ["F03", "Learn & Move"],
  ["F04", "Dynamic controls"], ["F05", "Simulator"], ["F06", "Approvals & audit"],
];

const CATEGORIES = [
  { pillar: "Connect", title: "Creator memberships & Boost", domains: ["CONNECT_CREATOR", "BOOST"], state: "Proposal only", detail: "Creator-owned income and HOWDI-owned Boost are distinct; no price or delivery feed is connected." },
  { pillar: "Shop", title: "Shop vendor commerce", domains: ["SHOP_VENDOR"], state: "Preview taxonomy", detail: "Vendor order commission and transaction-fee inputs are not loaded from an approved commercial contract." },
  { pillar: "Spark", title: "AI usage, credits & Studio", domains: ["SPARK_AI", "STUDIO"], state: "Proposal only", detail: "No verified usage meter, plan limit, hosting or royalty quote is connected." },
  { pillar: "Move", title: "Passenger rides & delivery", domains: ["RIDE", "DELIVERY"], state: "Preview taxonomy", detail: "The current preview samples are not an active fare, local legal profile, or delivery quote." },
  { pillar: "Move", title: "Freight & vehicle rental", domains: ["MOVE_FREIGHT", "MOVE_RENTAL"], state: "Preview taxonomy", detail: "Freight transport is separate from Work equipment hire; rental deposits stay outside the pricing subtotal." },
  { pillar: "Work", title: "Worker services & equipment hire", domains: ["WORK"], state: "Preview taxonomy", detail: "Agricultural equipment hire for farm work belongs to Work; rates and supplier contracts are not loaded." },
  { pillar: "Learn", title: "Courses, subscriptions & teaching", domains: ["LEARN_COURSE", "LEARN_SUBSCRIPTION", "LEARN_CLASS", "LEARN_TUTORING", "LEARN_BATCH"], state: "Preview taxonomy", detail: "Course access, class/session pricing and per-seat batches are separate models; no learner billing is connected." },
  { pillar: "Organisation", title: "Business OS, School & institute", domains: ["ORGANISATION", "SCHOOL"], state: "Preview taxonomy", detail: "Tenant-owned collections remain with the organisation's separately approved merchant arrangement." },
  { pillar: "HOWDI account", title: "Member · Plus · Premium", domains: ["HOWDI_ACCOUNT"], state: "Separate product", detail: "Canonical account plan identifiers are distinct from Creator subscriptions, Learn subscriptions and organisation plans." },
];

const RATE_CARDS = [
  { group: "Shop", name: "Vendor order commission", domains: ["SHOP_VENDOR"], basis: "Vendor contract + eligible order basis", allocation: "Vendor / platform / processor allocation unverified" },
  { group: "Shop", name: "Business OS plan", domains: ["ORGANISATION"], basis: "Organisation contract reference", allocation: "Tenant-owned gateway; no HOWDI merchant routing implied" },
  { group: "Work", name: "Worker service & job", domains: ["WORK"], basis: "Per service / hour / day / week by approved policy", allocation: "Worker gross, commission and expenses are separate" },
  { group: "Work", name: "Agricultural equipment hire", domains: ["WORK"], basis: "Farm work hire: per acre / hour / day / season", allocation: "Equipment/labour hire is Work, not Move transport" },
  { group: "Learn", name: "Teacher 1:1 & group class", domains: ["LEARN_CLASS"], basis: "Per session / hour / day / week; group count is context", allocation: "Group class amount is not multiplied by participant count" },
  { group: "Learn", name: "Course, library & batch", domains: ["LEARN_COURSE", "LEARN_SUBSCRIPTION", "LEARN_BATCH", "LEARN_TUTORING"], basis: "One-time / month / year / per seat / hourly / daily / weekly", allocation: "Learner access, teacher gross, fees and tax are distinct" },
  { group: "Move", name: "Passenger ride & delivery", domains: ["RIDE", "DELIVERY"], basis: "Configured base, distance, time, waiting or delivery model", allocation: "Local regulatory profile and provider minimums unavailable" },
  { group: "Move", name: "Freight & agricultural transport", domains: ["MOVE_FREIGHT"], basis: "Base + distance / time / waiting / cargo weight", allocation: "Toll/parking requires evidence; no price is active" },
  { group: "Move", name: "Vehicle rental", domains: ["MOVE_RENTAL"], basis: "Hour / day / week / month + allowance/excess distance", allocation: "Refundable deposit is informational and excluded from subtotal" },
  { group: "Organisation", name: "School / institute collections", domains: ["SCHOOL", "ORGANISATION"], basis: "Issued obligation and organisation's own contract", allocation: "Merchant beneficiary and gateway ownership are not attested here" },
  { group: "Connect", name: "Creator subscription & Boost", domains: ["CONNECT_CREATOR", "BOOST"], basis: "Creator-owned membership vs HOWDI-owned Boost", allocation: "No creator payout, paid campaign or reach data" },
  { group: "HOWDI", name: "Global account plans", domains: ["HOWDI_ACCOUNT"], basis: "HOWDI_MEMBER / HOWDI_PLUS / HOWDI_PREMIUM; one period preview only", allocation: "No price or paid entitlement is approved" },
  { group: "Spark", name: "AI plans, credit packages & usage", domains: ["SPARK_AI"], basis: "Subscription period, package, request / minute / token block", allocation: "No provider rate, credits, capability or usage is activated" },
  { group: "Spark Studio", name: "Builder, deliverables, templates & royalties", domains: ["STUDIO"], basis: "Builder plan period or one-time deliverable/template", allocation: "No builder access, deliverable, designer royalty or settlement is activated" },
];

const PRODUCT_CARDS = [
  { pillar: "Learn", model: "Course purchase / bundle", domain: "LEARN_COURSE", unit: "ONE_TIME", rate: "pricePaise", guard: "One purchase unit; no client-entered amount." },
  { pillar: "Learn", model: "Learner library subscription", domain: "LEARN_SUBSCRIPTION", unit: "MONTHLY / YEARLY", rate: "monthlyPricePaise / yearlyPricePaise", guard: "One period preview; renewal is not executed." },
  { pillar: "Learn", model: "Teacher 1:1 class", domain: "LEARN_CLASS", unit: "SESSION / HOUR / DAY / WEEK", rate: "unitPricePaise", guard: "One learner; teacher gross differs from settlement owner." },
  { pillar: "Learn", model: "Teacher group class", domain: "LEARN_CLASS", unit: "SESSION / HOUR / DAY / WEEK", rate: "unitPricePaise × units", guard: "Participant count is context; it is not multiplied into per-class amount." },
  { pillar: "Learn", model: "Tutoring", domain: "LEARN_TUTORING", unit: "HOUR / DAY / WEEK", rate: "unitPricePaise × units", guard: "Payer/guardian relationship requires server verification." },
  { pillar: "Learn", model: "Batch / workshop / doubt session", domain: "LEARN_BATCH", unit: "SEAT", rate: "pricePerSeatPaise × seatCount", guard: "Explicit per-seat model; not the group-class model." },
  { pillar: "Move", model: "Passenger ride", domain: "RIDE", unit: "Distance / time / waiting", rate: "base + configured components", guard: "State/product fare cap and minimum partner share are required." },
  { pillar: "Move", model: "Courier / parcel delivery", domain: "DELIVERY", unit: "Delivery model + configured components", rate: "Server-selected model", guard: "No delivered service price is connected." },
  { pillar: "Move", model: "Goods / agricultural freight", domain: "MOVE_FREIGHT", unit: "Distance / time / waiting / weight", rate: "baseFarePaise + rate components", guard: "Freight transport; not agricultural machinery hire." },
  { pillar: "Move", model: "Vehicle rental", domain: "MOVE_RENTAL", unit: "HOUR / DAY / WEEK / MONTH", rate: "unitPricePaise + included mileage allowance + excess-distance treatment", guard: "Deposit and damage cap are separate informational values, never subtotal or authorization." },
];

const formatMoney = (paise) => {
  if (!Number.isSafeInteger(paise)) return "Unavailable";
  const negative = paise < 0;
  const value = Math.abs(paise);
  const whole = Math.floor(value / 100).toLocaleString("en-IN");
  return `${negative ? "−" : ""}₹${whole}.${String(value % 100).padStart(2, "0")}`;
};
const permissionLabel = (allowed) => allowed ? "Granted for this session" : "Not granted";

export default function FinanceControlStudio({ grants = [] }) {
  const [page, setPage] = useState("F01");
  const [couponDrafts, setCouponDrafts] = useState([]);
  const [chargeDrafts, setChargeDrafts] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [cardSearch, setCardSearch] = useState("");
  const [productFilter, setProductFilter] = useState("All");
  const [scenarioId, setScenarioId] = useState("ride");
  const [selectedRuleDomain, setSelectedRuleDomain] = useState("RIDE");
  const [selectedRuleScope, setSelectedRuleScope] = useState("KHM");
  const [weather, setWeather] = useState("SAFE");
  const [peak, setPeak] = useState(false);
  const [syntheticSignal, setSyntheticSignal] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState("");
  const canDraft = holds(grants, "finance.pricing.draft");
  const scenario = PREVIEW_FIXTURES.find((item) => item.id === scenarioId) || PREVIEW_FIXTURES[0];
  const categories = useMemo(() => CATEGORIES.filter((item) => categoryFilter === "All" || item.pillar === categoryFilter), [categoryFilter]);
  const rateCards = useMemo(() => RATE_CARDS.filter((item) => (categoryFilter === "All" || item.group === categoryFilter) && `${item.group} ${item.name} ${item.domains.join(" ")} ${item.basis}`.toLowerCase().includes(cardSearch.trim().toLowerCase())), [categoryFilter, cardSearch]);
  const productCards = useMemo(() => PRODUCT_CARDS.filter((item) => productFilter === "All" || item.pillar === productFilter), [productFilter]);

  return (
    <div className="fin-studio" data-testid="finance-control-studio" data-screen={page}>
      <PageHead kicker="FINANCE · COMMERCIAL STRATEGY · PREVIEW ONLY" title="Finance & Commercial Control Center">
        <span className="chip hold">MONEY_DISABLED=true</span>
      </PageHead>
      <div className="fin-synthetic-banner" role="note" data-testid="synthetic-fixture-banner">
        <b>SIMULATED SOURCE-TEST DATA</b>
        <span>Preview DTO examples only. No live revenue, approved rates, taxes, partner settlement, payment, or pricing rule is shown or changed.</span>
      </div>
      <nav className="fin-screen-nav" aria-label="Finance control screens">
        {PAGES.map(([id, label]) => <button type="button" key={id} className={page === id ? "active" : ""} aria-current={page === id ? "page" : undefined} onClick={() => setPage(id)}><span>{id}</span>{label}</button>)}
      </nav>
      <nav className="fin-extra-nav" aria-label="Finance management screens">
        {[["F07", "Coupon & promotion manager"], ["F08", "Charges & fee configuration"]].map(([id, label]) => <button type="button" key={id} className={page === id ? "active" : ""} aria-current={page === id ? "page" : undefined} onClick={() => setPage(id)}><span>{id}</span>{label}</button>)}
      </nav>
      {page === "F01" && <DashboardPage onOpen={setPage} />}
      {page === "F02" && <RateCardsPage filter={categoryFilter} setFilter={setCategoryFilter} query={cardSearch} setQuery={setCardSearch} items={rateCards} />}
      {page === "F03" && <LearnMovePage filter={productFilter} setFilter={setProductFilter} items={productCards} />}
      {page === "F04" && <DynamicControlsPage canDraft={canDraft} domain={selectedRuleDomain} setDomain={setSelectedRuleDomain} scope={selectedRuleScope} setScope={setSelectedRuleScope} weather={weather} setWeather={setWeather} peak={peak} setPeak={setPeak} signal={syntheticSignal} setSignal={setSyntheticSignal} effectiveDate={effectiveDate} setEffectiveDate={setEffectiveDate} />}
      {page === "F05" && <SimulatorPage scenario={scenario} scenarioId={scenarioId} setScenarioId={setScenarioId} />}
      {page === "F06" && <ApprovalsPage canDraft={canDraft} />}
      {page === "F07" && <FinanceCouponManager grants={grants} records={couponDrafts} setRecords={setCouponDrafts} />}
      {page === "F08" && <FinanceChargeManager grants={grants} records={chargeDrafts} setRecords={setChargeDrafts} />}
    </div>
  );
}

function DashboardPage({ onOpen }) {
  const ride = PREVIEW_FIXTURES.find((item) => item.id === "ride").preview.breakdown;
  return <>
    <header className="fin-title-row"><div><p className="fin-kicker">F01 · FINANCE DASHBOARD</p><h2>Commercial overview</h2><p>Preview policy calculations are not revenue or settled earnings.</p></div><span className="chip neutral">Live finance feed · unavailable</span></header>
    <div className="fin-card-grid fin-kpis" aria-label="Preview-only finance summary">
      <Metric label="Recorded revenue" value="Not connected" sub="No live finance aggregate" />
      <Metric label="Commission" value={formatMoney(ride.commissionPaise)} sub="Ride source-test fixture only" />
      <Metric label="Partner net" value={formatMoney(ride.partnerNetBeforeTaxPaise)} sub="Proposed, pre-tax fixture output" />
      <Metric label="HOWDI margin" value={formatMoney(ride.howdiMarginBeforeTaxPaise)} sub="Proposed, pre-tax fixture output" />
    </div>
    <div className="fin-layout-two">
      <section className="card fin-panel" aria-labelledby="fin-revenue-heading">
        <div className="fin-panel-head"><div><p className="fin-kicker">REVENUE CATEGORIES</p><h3 id="fin-revenue-heading">All business pillars</h3></div><span className="chip neutral">No live revenue feed</span></div>
        <ul className="fin-category-list">
          {CATEGORIES.map((item) => <li key={item.title}><div><b>{item.pillar}</b><span>{item.title}</span></div><span className="fin-state-chip">{item.state}</span></li>)}
        </ul>
      </section>
      <section className="card fin-panel" aria-labelledby="fin-waterfall-heading">
        <div className="fin-panel-head"><div><p className="fin-kicker">ILLUSTRATIVE PREVIEW</p><h3 id="fin-waterfall-heading">Sample margin waterfall</h3></div><span className="chip hold">Synthetic RIDE</span></div>
        <p className="fin-note">Codex preview DTO source-test example, not a fare, actual revenue, or partner payout.</p>
        <BreakdownRows breakdown={ride} compact />
        <button className="btn" type="button" onClick={() => onOpen("F05")}>Open Finance Simulator</button>
      </section>
    </div>
    <p className="fin-footnote">No verified revenue, subscription entitlement, tax value, or settlement record is available on this screen.</p>
  </>;
}

function Metric({ label, value, sub }) {
  return <article className="card fin-metric"><span>{label}</span><b>{value}</b><small>{sub}</small></article>;
}

function RateCardsPage({ filter, setFilter, query, setQuery, items }) {
  return <>
    <header className="fin-title-row"><div><p className="fin-kicker">F02 · COMMISSION & RATE CARD MANAGER</p><h2>Rate cards by business</h2><p>Policy models and charge responsibilities; no approved values are loaded.</p></div><span className="chip hold">Read-only preview</span></header>
    <div className="fin-toolbar" role="group" aria-label="Rate card filters">
      <label className="fin-field"><span>Business area</span><select className="input" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter rate cards by business area"><option>All</option>{["Connect", "Shop", "Spark", "Move", "Work", "Learn", "Organisation", "HOWDI"].map((value) => <option key={value}>{value}</option>)}</select></label>
      <label className="fin-field fin-search"><span>Search rate cards</span><input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search domain or charge basis" /></label>
      <span className="fin-result-count" aria-live="polite">{items.length} preview models</span>
    </div>
    {items.length ? <div className="fin-rate-grid">{items.map((item) => <article className="card fin-rate-card" key={item.name}>
      <div className="fin-rate-title"><div><span className="fin-pillar-label">{item.group}</span><h3>{item.name}</h3></div><span className="fin-state-chip">{item.domains.length ? "DTO taxonomy" : "Proposal only"}</span></div>
      <dl><div><dt>Preview domain(s)</dt><dd>{item.domains.join(" · ") || "No current calculator domain"}</dd></div><div><dt>Charge basis</dt><dd>{item.basis}</dd></div><div><dt>Allocation boundary</dt><dd>{item.allocation}</dd></div></dl>
      <div className="fin-empty-value"><span>Configured rate</span><b>Unavailable</b><small>Finance contract / API not connected</small></div>
    </article>)}</div> : <div className="card fin-empty" role="status"><b>No matching rate card</b><span>Try another business filter or search phrase.</span></div>}
    <p className="fin-footnote">NG51/NG52 boundary: organisation-owned collections use each organisation's own approved merchant setup. This workspace does not configure tenant gateways.</p>
  </>;
}

function LearnMovePage({ filter, setFilter, items }) {
  return <>
    <header className="fin-title-row"><div><p className="fin-kicker">F03 · LEARN & MOVE PRICING</p><h2>Product models and units</h2><p>Display the rate basis from the preview taxonomy without inventing prices.</p></div><span className="chip neutral">No approved rates supplied</span></header>
    <div className="fin-filter-tabs" role="group" aria-label="Filter product models"><button className={filter === "All" ? "active" : ""} aria-pressed={filter === "All"} onClick={() => setFilter("All")}>All models</button><button className={filter === "Learn" ? "active" : ""} aria-pressed={filter === "Learn"} onClick={() => setFilter("Learn")}>Learn</button><button className={filter === "Move" ? "active" : ""} aria-pressed={filter === "Move"} onClick={() => setFilter("Move")}>Move</button></div>
    <div className="fin-product-grid">{items.map((item) => <article className="card fin-product-card" key={item.model}>
      <div className="fin-product-title"><span className="fin-pillar-label">{item.pillar}</span><span className="fin-state-chip">{item.domain}</span></div><h3>{item.model}</h3>
      <dl><div><dt>Billing unit</dt><dd>{item.unit}</dd></div><div><dt>Preview rate field</dt><dd><code>{item.rate}</code></dd></div></dl>
      <p>{item.guard}</p><div className="fin-empty-value"><span>Rate configuration</span><b>Not connected</b></div>
    </article>)}</div>
    <div className="fin-two-notes"><p><b>Group classes:</b> units represent sessions/classes. Participant count is retained as context and is not multiplied into the class price.</p><p><b>Move rentals:</b> refundable deposits and possible damage caps are separate information, not the quote subtotal, deposit hold, damage claim, or authorization.</p></div>
  </>;
}

function DynamicControlsPage({ canDraft, domain, setDomain, scope, setScope, weather, setWeather, peak, setPeak, signal, setSignal, effectiveDate, setEffectiveDate }) {
  const state = weather === "UNSAFE" ? "SUSPEND" : (peak || weather === "ADVERSE") && !signal ? "SIGNAL REQUIRED" : "PREVIEW ONLY";
  return <>
    <header className="fin-title-row"><div><p className="fin-kicker">F04 · DYNAMIC PRICING CONTROLS</p><h2>Condition and safety preview</h2><p>Controls change this browser-only view; they do not write or activate a pricing rule.</p></div><span className="chip hold">{canDraft ? "Draft permission present" : "Read-only access"}</span></header>
    <div className="fin-edit-banner" role="note">{canDraft ? "A draft grant allows local preview editing only; no Save or Publish API is connected." : "A platform-level finance.pricing.draft grant is required to edit local draft controls."}</div>
    <div className="fin-layout-two">
      <section className="card fin-panel" aria-labelledby="fin-rule-input-heading"><div className="fin-panel-head"><div><p className="fin-kicker">UNPERSISTED RULE PREVIEW</p><h3 id="fin-rule-input-heading">Proposed rule inputs</h3></div><span className="fin-state-chip">Local version v1</span></div>
        <label className="fin-field"><span>Domain</span><select className="input" value={domain} onChange={(event) => setDomain(event.target.value)} disabled={!canDraft}><option value="RIDE">Passenger ride · RIDE</option><option value="DELIVERY">Delivery · DELIVERY</option><option value="MOVE_FREIGHT">Freight · MOVE_FREIGHT</option><option value="MOVE_RENTAL">Vehicle rental · MOVE_RENTAL</option><option value="WORK">Worker service · WORK</option><option value="CONNECT_CREATOR">Creator membership · CONNECT_CREATOR</option><option value="HOWDI_ACCOUNT">HOWDI account plan · HOWDI_ACCOUNT</option><option value="SPARK_AI">Spark AI · SPARK_AI</option><option value="STUDIO">Spark Studio · STUDIO</option><option value="BOOST">Boost · BOOST</option></select></label>
        <label className="fin-field"><span>Location scope · preview only</span><select className="input" value={scope} onChange={(event) => setScope(event.target.value)} disabled={!canDraft}><option value="IN">Country · IN</option><option value="TG">State · TG (fixture)</option><option value="KHM">City · KHM (fixture)</option></select></label>
        <div className="fin-synthetic-scope"><b>Scope is unpersisted fixture context</b><span>{scope} — not an enabled service location or geographic price rule</span><small>Partner, service class, regulatory and vehicle scopes require trusted server-side policy data.</small></div>
        <label className="fin-field"><span>Proposed effective date (local only)</span><input className="input" type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} disabled={!canDraft} /></label>
        <fieldset className="fin-condition-group" disabled={!canDraft}><legend>Local test signal controls</legend><label className="fin-check"><input type="checkbox" checked={peak} onChange={(event) => setPeak(event.target.checked)} /><span>Peak demand signal <small>Synthetic test only</small></span></label><label className="fin-field"><span>Weather / road signal</span><select className="input" value={weather} onChange={(event) => setWeather(event.target.value)}><option value="SAFE">Safe</option><option value="ADVERSE">Adverse · test signal</option><option value="UNSAFE">Unsafe · suspend service</option></select></label><label className="fin-check"><input type="checkbox" checked={signal} onChange={(event) => setSignal(event.target.checked)} /><span>Simulate a trusted server signal <small>Test control only; the browser cannot attest this</small></span></label></fieldset>
      </section>
      <section className="card fin-panel" aria-labelledby="fin-rule-output-heading"><div className="fin-panel-head"><div><p className="fin-kicker">SAFE PREVIEW RESULT</p><h3 id="fin-rule-output-heading">Rule state</h3></div><span className={`fin-status ${state === "SUSPEND" ? "suspend" : ""}`}>{state}</span></div>
        <div className="fin-state-box"><b>{state === "SUSPEND" ? "Service must be suspended" : state === "SIGNAL REQUIRED" ? "Verified signal required" : "No active price change"}</b><p>{state === "SUSPEND" ? "Unsafe weather/road conditions result in a hold, not a surcharge." : state === "SIGNAL REQUIRED" ? "Peak/adverse adjustments require verified server-side signals; this preview will not apply one from browser input." : "This local fixture does not activate a service, rate, or effective date."}</p></div>
        <dl className="fin-facts"><div><dt>Regulatory maximum</dt><dd>Unavailable · verified jurisdiction/product catalog required</dd></div><div><dt>Partner minimum share</dt><dd>Unavailable · approved legal/profile source required</dd></div><div><dt>Surge precedence</dt><dd>Preview engine chooses the greater approved trigger; it does not add peak + weather.</dd></div><div><dt>Rule precedence</dt><dd>Legal rule → signed partner contract → exact scope → city → region → default.</dd></div></dl>
        <div className="fin-button-row"><button className="btn primary" disabled title="Draft persistence API is not connected">Save draft · unavailable</button><button className="btn" disabled title="Publishing is held">Publish · held</button></div>
      </section>
    </div>
  </>;
}

function SimulatorPage({ scenario, scenarioId, setScenarioId }) {
  const b = scenario.preview.breakdown;
  const p = scenario.preview.product;
  return <>
    <header className="fin-title-row"><div><p className="fin-kicker">F05 · FINANCE SIMULATOR</p><h2>Preview calculation</h2><p>Choose a committed source-test fixture; all inputs and outputs remain synthetic.</p></div><span className="chip hold">Not a quote · not payable</span></header>
    <div className="fin-simulator-top">
      <label className="fin-field"><span>Source-test scenario</span><select className="input" value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>{PREVIEW_FIXTURES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <div className="fin-dto-meta"><span><b>Preview state</b>{scenario.preview.state}</span><span><b>Policy</b>{scenario.preview.policyId} · v{scenario.preview.policyVersion} · {scenario.preview.domain}</span><span><b>Tax</b>{scenario.preview.taxStatus}</span></div>
    </div>
    <p className="fin-scenario-description">{scenario.description} Source: <code>{scenario.source}</code></p>
    <div className="fin-layout-two fin-simulator-layout">
      <section className="card fin-panel" aria-labelledby="fin-input-heading"><div className="fin-panel-head"><div><p className="fin-kicker">REQUEST DTO</p><h3 id="fin-input-heading">Synthetic input context</h3></div><span className="chip neutral">Fixture</span></div>
        <dl className="fin-facts"><div><dt>Domain / currency</dt><dd>{scenario.request.domain} · {scenario.request.currency}</dd></div><div><dt>Scope</dt><dd>{scenario.request.scope.countryCode}{scenario.request.scope.stateCode ? ` · ${scenario.request.scope.stateCode}` : ""}{scenario.request.scope.cityCode ? ` · ${scenario.request.scope.cityCode}` : ""}</dd></div><div><dt>Preview time</dt><dd>{scenario.request.at}</dd></div><div><dt>Product model</dt><dd>{p?.kind || "Domain components"} · {p?.billingUnit || "No product model"}</dd></div>{p?.units != null ? <div><dt>Units / participants</dt><dd>{p.units} units · {p.participantCount ?? "—"} participants (context only)</dd></div> : null}{p?.seatCount != null ? <div><dt>Seats</dt><dd>{p.seatCount} seats · per-seat model</dd></div> : null}{p?.rentalUnits != null ? <div><dt>Rental units / distance</dt><dd>{p.rentalUnits} units · {p.actualDistanceMeters / 1000} km actual</dd></div> : null}</dl>
        <div className="fin-party-list"><b>Party references · synthetic/unverified</b>{Object.entries(scenario.preview.parties || {}).map(([key, value]) => <span key={key}><small>{key === "settlementOwner" ? "Settlement owner proposal" : key}</small>{value.kind} · {value.publicRef}</span>)}</div>
        {scenario.preview.parties?.supplier?.kind === "TEACHER" && scenario.preview.parties?.settlementOwner?.kind === "INSTITUTION" ? <p className="fin-warning">Teacher as supplier and Institution as settlement-owner proposal are separate. The source fixture does not verify either account or their contractual relationship.</p> : null}
      </section>
      <section className="card fin-panel" aria-labelledby="fin-result-heading"><div className="fin-panel-head"><div><p className="fin-kicker">BREAKDOWN DTO</p><h3 id="fin-result-heading">Preview outputs</h3></div><span className="fin-status">PREVIEW_ONLY</span></div>
        <BreakdownRows breakdown={b} />
        {p?.refundableDepositPaise != null ? <div className="fin-separate-value"><span>Refundable deposit · informational, excluded from subtotal</span><b>{formatMoney(p.refundableDepositPaise)}</b><small>Not held, charged, or authorized.</small></div> : null}
        {p?.potentialDamageLiabilityCapPaise != null ? <div className="fin-separate-value"><span>Potential damage-liability cap · informational only</span><b>{formatMoney(p.potentialDamageLiabilityCapPaise)}</b><small>Not a charge, claim, hold, or authorization.</small></div> : null}
        <div className="fin-unavailable-pair"><div><span>Tax lines</span><b>Unavailable</b><small>Legal tax profile required</small></div><div><span>Final payable</span><b>Unavailable</b><small>finalTotalPaise: null</small></div></div>
      </section>
    </div>
    {scenario.preview.product?.kind === "TEACHER_GROUP_CLASS" ? <div className="fin-warning" role="note">Per source DTO: `unitPricePaise × units` prices the class/session. Participant count is not multiplied into that amount. A `LEARN_BATCH` is separately per-seat.</div> : null}
    {scenario.preview.product?.payerPolicy?.authorization === "SERVER_RELATIONSHIP_CHECK_REQUIRED" ? <div className="fin-warning" role="note">Guardian relationship state is a fixture field; only a protected server relationship check can verify it.</div> : null}
    <details className="fin-dto-details"><summary>Inspect synthetic policy, request and preview DTO</summary><pre>{JSON.stringify({ policy: scenario.policy, request: scenario.request, preview: scenario.preview }, null, 2)}</pre></details>
  </>;
}

function BreakdownRows({ breakdown, compact = false }) {
  const owns = (key) => Object.prototype.hasOwnProperty.call(breakdown, key);
  const providerCostUnavailable = breakdown.providerCostStatus === "UNCONFIGURED" || breakdown.gatewayCostBearer === "UNCONFIGURED" || breakdown.gatewayCostPaise == null;
  const providerCost = providerCostUnavailable ? null : breakdown.gatewayCostPaise;
  const providerMeta = providerCostUnavailable ? "provider cost unconfigured" : compact ? breakdown.gatewayCostBearer : `bearer: ${breakdown.gatewayCostBearer || "unspecified"}`;
  const rows = [
    { label: "Customer subtotal before tax", value: breakdown.customerSubtotalBeforeTaxPaise },
    { label: "Supplier / teacher gross", value: breakdown.supplierGrossPaise },
    { label: breakdown.platformCommissionPaise != null ? "Platform commission" : "HOWDI commission", value: breakdown.platformCommissionPaise ?? breakdown.commissionPaise, meta: breakdown.commissionMode },
  ];
  if (!compact && owns("partnerGrossEarningsPaise")) rows.push({ label: "Partner gross earnings", value: breakdown.partnerGrossEarningsPaise });
  if (!compact && owns("customerFeePaise")) {
    const beneficiary = breakdown.customerFeeBeneficiary;
    rows.push({ label: "Customer fee", value: breakdown.customerFeePaise,
      meta: beneficiary ? `beneficiary: ${beneficiary.kind} · ${beneficiary.publicRef}` : "no fee beneficiary · zero fee" });
  }
  rows.push({ label: "Customer platform fee", value: breakdown.platformFeePaise });
  if (!compact && owns("discountPaise")) rows.push({ label: "Discount", value: breakdown.discountPaise, meta: `funded by: ${breakdown.discountFundedBy || "unavailable"}`, negative: true });
  rows.push({ label: compact ? "Gateway cost · proposed bearer" : "Gateway / provider cost", value: providerCost, meta: providerMeta });
  rows.push({ label: "Partner net before tax", value: breakdown.partnerNetBeforeTaxPaise });
  rows.push({ label: "HOWDI margin before tax", value: breakdown.howdiMarginBeforeTaxPaise,
    meta: breakdown.providerCostStatus === "UNCONFIGURED" ? "unavailable while provider costs are unconfigured" : undefined });
  return <dl className={`fin-breakdown ${compact ? "compact" : ""}`}>{rows.map(({ label, value, meta, negative }) => <div key={label}><dt>{label}{meta ? <small> · {meta}</small> : null}</dt><dd>{negative && Number.isSafeInteger(value) && value > 0 ? `−${formatMoney(value)}` : formatMoney(value)}</dd></div>)}</dl>;
}

function ApprovalsPage({ canDraft }) {
  return <>
    <header className="fin-title-row"><div><p className="fin-kicker">F06 · APPROVALS & AUDIT</p><h2>Version review and control history</h2><p>Maker/checker is shown as an unavailable governance state until a protected API exists.</p></div><span className="chip hold">No finance mutations</span></header>
    <div className="fin-access-grid" aria-label="Finance permission state"><div><span>finance.pricing.read</span><b>Granted for this page session</b></div><div><span>finance.pricing.draft</span><b>{permissionLabel(canDraft)}</b></div><div><span>Maker/checker API</span><b>Unavailable</b></div></div>
    <div className="fin-layout-two">
      <section className="card fin-panel" aria-labelledby="fin-diff-heading"><div className="fin-panel-head"><div><p className="fin-kicker">DRAFT RULE COMPARISON</p><h3 id="fin-diff-heading">Candidate vs stored version</h3></div><span className="fin-state-chip">Preview only</span></div>
        <div className="fin-diff-grid"><div><b>Stored / currently effective</b><span>Unavailable · no rule-version API</span></div><div><b>Candidate</b><span>Source-test fixture only · DRAFT v1</span></div></div>
        <ul className="fin-change-list"><li><span>Charge components</span><b>Unverified fixture values</b></li><li><span>Tax profile</span><b>Unavailable</b></li><li><span>Partner contract & settlement owner</span><b>Not verified</b></li><li><span>Effective date</span><b>Preview input only · not scheduled</b></li></ul>
        <p className="fin-footnote">No comparison is made against an active rate, quote or customer booking because no persisted policy API is connected.</p>
      </section>
      <section className="card fin-panel" aria-labelledby="fin-makers-heading"><div className="fin-panel-head"><div><p className="fin-kicker">FOUR-EYES CONTROL</p><h3 id="fin-makers-heading">Maker / checker</h3></div><span className="chip neutral">No reviewer identities loaded</span></div>
        <div className="fin-reviewer-row"><span><b>Maker</b>Staff assignment unavailable</span><span><b>Checker</b>Distinct reviewer required</span></div>
        <div className="fin-audit-unavailable" role="status"><b>Approval history unavailable</b><span>No protected approval/audit endpoint is connected. This is not an assertion that no prior approvals exist.</span></div>
        <div className="fin-button-row"><button className="btn" disabled title="No review API is connected">Request review · unavailable</button><button className="btn" disabled title="Approval API is not connected">Approve · unavailable</button><button className="btn primary" disabled title="Publishing is held">Publish · held</button></div>
      </section>
    </div>
    <p className="fin-footnote">Access is based on explicit platform grants, not the staff role label. No self-approval or role-based financial authority is inferred by this UI.</p>
  </>;
}
