// P01–P06 (Zen V2 HOWDI+). HOWDI+ is "coming soon": no plan price, checkout, pause/cancel or theme-entitlement API exists, so those are preview-only.
// Prices are shown as "Price to be announced" (the proof's [PRICE TBD]); nothing pretends a purchase or an upgrade happened.
// Real: current plan + history from GET /api/subscription/user/me (the existing account subscription endpoint).
import { useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZChips, ZBtn, ZLink, ZNote, ZPreviewBanner } from "../ZenKit.jsx";
import { Scr, Loading, Empty, SignIn } from "./common.jsx";
import { BridgeState, PlanComparison, useBridgeRead } from "./bridge/BridgeParts.jsx";
import { membershipRecordView, plansApi, planRows } from "./bridge/bridgeClient.mjs";

export function P01({ back, go }) {
  return (
    <Scr id="P01" title="Membership" onBack={back}>
      <div className="zk-hero" style={{ gap: 10 }}><small className="k" style={{ color: "#8FB0FF" }}>GLOBAL HOWDI MEMBERSHIP</small><h2 style={{ fontSize: 26 }}>Compare Member, Plus and Premium</h2><p style={{ opacity: .85, fontSize: 15, lineHeight: 1.45 }}>See the current server-published plan names, benefits and availability. Access is confirmed separately by HOWDI.</p></div>
      <ZNote kind="lock">Membership checkout and paid access are unavailable in this build. No payment or plan change can be made.</ZNote>
      <ZBtn onClick={() => go("P02")}>Compare memberships</ZBtn>
      <ZLink onClick={() => go("P04")}>View membership record</ZLink>
    </Scr>
  );
}

export function P02({ back, go, ctx }) {
  return (
    <Scr id="P02" title="Compare plans" onBack={back}>
      <p className="zsp-muted">Global HOWDI plans apply to the account. Role access, identity verification and Creator fan memberships are separate.</p>
      <PlanComparison ctx={ctx} onSelect={(plan) => go("P03", { planCode: plan.slug })} />
      <ZList><ZRow icon={ZI.card} title="Manage subscription record" sub="View server-returned status and billing activity" chev onClick={() => go("P04")} /></ZList>
    </Scr>
  );
}

const PAYMENT_FIXTURE_STATES = Object.freeze({
  pending: ["Pending", "Synthetic fixture only. A real provider result has not been received; no payment was started."],
  success: ["Success", "Synthetic fixture only. No payment was submitted and no membership or entitlement was created."],
  failure: ["Failure", "Synthetic fixture only. No provider was contacted and no charge or plan change occurred."],
  receipt: ["Receipt", "Synthetic receipt fixture only. It is not a financial receipt and cannot be used as proof of payment."],
});

function SyntheticPaymentState({ state }) {
  const item = PAYMENT_FIXTURE_STATES[state];
  if (!item) return null;
  return <ZNote kind="info" data-testid={`synthetic-payment-${state}`}><b>Synthetic payment UI fixture — not a real transaction</b><br />{item[0]}: {item[1]}</ZNote>;
}

export function P03({ back, go, ctx, params = {} }) {
  const read = useBridgeRead(ctx, (api) => plansApi(api).get());
  const catalog = read.status === "ok" ? planRows(read.data) : null;
  const selected = catalog?.plans.find((plan) => plan.slug === params.planCode) || null;
  return (
    <Scr id="P03" title="Checkout availability" onBack={back}>
      {read.status !== "ok" ? <BridgeState read={read} ctx={ctx} what="the membership catalog" /> : <>
        <ZPreviewBanner>Checkout is unavailable while MONEY_DISABLED=true. Nothing is charged and no plan is started.</ZPreviewBanner>
        {selected ? <ZCard data-testid="selected-membership-plan"><div className="zsp-head2"><b>{selected.name}</b><span className="zk-pill">{selected.price}</span></div>
          {selected.description ? <p>{selected.description}</p> : null}
          {selected.benefits.length ? <ul>{selected.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul> : <p className="zsp-muted">No benefits are listed for this plan in the current catalog.</p>}
        </ZCard> : <Empty icon="doc" title="Plan not selected" sub="Choose a canonical plan from the membership comparison." />}
        <ZNote kind="lock">The current API is catalog-only. There is no checkout, provider status, cancellation, renewal or receipt contract. No payment method was selected.</ZNote>
        {import.meta.env.DEV ? <SyntheticPaymentState state={params.fixtureState} /> : null}
        <ZBtn disabled aria-disabled="true">Checkout unavailable</ZBtn>
        <ZLink onClick={() => go("P04")}>View membership record</ZLink>
      </>}
    </Scr>
  );
}

function useSub(ctx) {
  return useBridgeRead(ctx, async (api) => {
    const d = await api("/api/subscription/user/me");
    if (d?.status && d.status !== "success") throw new Error(d.message || "Unable to load the membership record.");
    return d;
  });
}

export function P04({ back, go, ctx }) {
  const s = useSub(ctx); const record = s.data?.subscription ?? s.data?.membership ?? null; const view = membershipRecordView(record);
  const history = Array.isArray(s.data?.history) ? s.data.history : [];
  return (
    <Scr id="P04" title="Membership record" onBack={back}>
      {!ctx.user ? <SignIn ctx={ctx} what="your membership record" /> : s.status === "loading" ? <Loading /> : s.status !== "ok" ? <BridgeState read={s} ctx={ctx} what="your membership record" /> : <>
        {record ? <ZCard data-testid="membership-record"><small className="k" style={{ color: "#8FB0FF" }}>SERVER-RETURNED RECORD</small><h2>{view.planLabel}</h2>
          <p>Status reported by the subscription API: <b>{view.statusLabel}</b></p>
          {record.ends_at ? <p>End date reported by the server: {new Date(record.ends_at).toLocaleDateString("en-IN")}</p> : null}
          {typeof record.auto_renew === "boolean" ? <p>Auto-renew field returned: {record.auto_renew ? "On" : "Off"}</p> : null}
        </ZCard> : <Empty icon="doc" title="No membership record returned" sub="This response did not include a membership or subscription record." />}
        <ZNote kind="lock">This read-only subscription record is not a paid-entitlement check. Paid access is not confirmed here, and no membership benefits are unlocked by this screen.</ZNote>
        <ZList>
          <ZRow icon={ZI.sort} title="Compare membership plans" sub="Member · Plus · Premium" chev onClick={() => go("P02")} />
          <ZRow icon={ZI.doc} title="Billing activity" sub={`${history.length} server-returned record${history.length === 1 ? "" : "s"}`} chev onClick={() => go("P05")} />
        </ZList>
        <ZCard><b>Plan changes and renewal</b><p className="zsp-muted">Upgrade, downgrade, cancel and renewal controls are unavailable while billing is disabled.</p>
          <div className="zsp-btnrow"><ZBtn disabled aria-disabled="true">Renewal unavailable</ZBtn><ZBtn kind="sec" disabled aria-disabled="true">Cancel unavailable</ZBtn></div>
        </ZCard>
      </>}
    </Scr>
  );
}

export function P05({ back, ctx }) {
  const s = useSub(ctx); const history = Array.isArray(s.data?.history) ? s.data.history : [];
  return (
    <Scr id="P05" title="Billing activity" onBack={back}>
      {!ctx.user ? <SignIn ctx={ctx} what="your billing activity" /> : s.status === "loading" ? <Loading /> : s.status !== "ok" ? <BridgeState read={s} ctx={ctx} what="billing activity" />
        : !history.length ? <Empty icon="doc" title="No billing activity returned" sub="The current API returned no billing-history records. Invoice and receipt downloads are not available." />
        : <ZList>{history.slice(0, 100).map((h, i) => {
          const code = String(h.plan_code || "").toUpperCase();
          const name = ({ HOWDI_MEMBER: "HOWDI Member", HOWDI_PLUS: "HOWDI Plus", HOWDI_PREMIUM: "HOWDI Premium" })[code] || "Membership not confirmed";
          const action = typeof h.action === "string" && h.action.trim() ? h.action.replaceAll("_", " ") : "Activity";
          const date = h.created_at ? new Date(h.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date not provided";
          return <ZRow key={`${h.created_at || "event"}:${i}`} icon={ZI.doc} title={date} sub={`${name} · ${action}`} />;
        })}</ZList>}
      <ZNote kind="lock">This endpoint returns billing activity records only. It does not provide invoices, payment receipts, payment methods or billing-profile editing.</ZNote>
    </Scr>
  );
}

const PACKS = [["midnight", "Midnight", "#0D1A3A", "#2B3A63", "#1F5AF6"], ["sky", "Sky", "#E8EFFF", "#fff", "#1F5AF6"], ["paper", "Paper", "#fff", "#EEF2FA", "#22304F"]];
const ACC = [["Ink", "#0D1A3A"], ["Navy", "#1B3C9E"], ["Cobalt", "#1F5AF6"], ["Sky", "#8FB0FF"]];
export function P06({ back, say }) {
  const [pack, setPack] = useState("midnight"); const [acc, setAcc] = useState(2); const [tint, setTint] = useState(65); const [icon, setIcon] = useState("line"); const [dock, setDock] = useState("glass");
  return (
    <Scr id="P06" title="Theme preview" onBack={back} sub="This screen does not change your account theme.">
      <ZPreviewBanner>Preview only. These choices do not represent confirmed membership benefits and are not applied to the app.</ZPreviewBanner>
      <h2 className="zsp-h2">Theme pack</h2>
      <div className="zsp-packs">{PACKS.map(([k, t, bg, bar, ac]) => <button key={k} type="button" className="zsp-pack" aria-pressed={pack === k} onClick={() => setPack(k)}>
        <span className="pv" style={{ background: bg, border: bg === "#fff" ? "1px solid var(--z-line)" : 0 }}><i style={{ background: ac, width: "55%" }} /><i style={{ background: bar, height: 18 }} /><i style={{ background: ac, width: "30%" }} /></span>
        <span style={{ display: "flex", justifyContent: "space-between", padding: "0 4px 4px" }}>{t}{pack === k && <span style={{ color: "var(--z-cobalt)" }}>{ZI.check}</span>}</span></button>)}</div>
      <ZCard>
        <div className="zsp-head2"><b style={{ fontSize: 16 }}>Accent</b><b style={{ color: "var(--z-cobalt)", fontSize: 14 }}>{ACC[acc][0]}</b></div>
        <div className="zsp-sw" style={{ margin: "12px 0" }}>{ACC.map(([n, c], i) => <button key={n} type="button" aria-label={n} aria-pressed={acc === i} style={{ background: c }} onClick={() => setAcc(i)} />)}</div>
        <input type="range" min="0" max="100" value={tint} onChange={(e) => setTint(+e.target.value)} aria-label="Accent shade" style={{ width: "100%", accentColor: "var(--z-cobalt)" }} />
        <div className="zsp-head2 zsp-muted"><span>Ink</span><span>Sky</span></div>
      </ZCard>
      <ZCard>
        <div className="zsp-pair"><b>Icon style</b><ZChips items={[["line", "Line"], ["soft", "Soft"]]} value={icon} onChange={setIcon} /></div>
        <div className="zsp-pair"><b>Dock look</b><ZChips items={[["classic", "Classic"], ["glass", "Glass-light"]]} value={dock} onChange={setDock} /></div>
      </ZCard>
      <ZBtn onClick={() => say("Preview — HOWDI+ themes aren't live yet. Nothing was applied.")}>Apply</ZBtn>
    </Scr>
  );
}
