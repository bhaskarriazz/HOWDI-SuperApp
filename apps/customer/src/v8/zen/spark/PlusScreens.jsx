// P01–P06 (Zen V2 HOWDI+). HOWDI+ is "coming soon": no plan price, checkout, pause/cancel or theme-entitlement API exists, so those are preview-only.
// Prices are shown as "Price to be announced" (the proof's [PRICE TBD]); nothing pretends a purchase or an upgrade happened.
// Real: current plan + history from GET /api/subscription/user/me (the existing account subscription endpoint).
import { useEffect, useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZInput, ZField } from "../ZenKit.jsx";
import { Scr, Loading, ErrorBox, Empty, SignIn, firstName, PREVIEW_MSG } from "./common.jsx";
import { PlanComparison } from "./bridge/BridgeParts.jsx";

const TBD = "Price to be announced";
const FEATS = [[ZI.doc, "Theme packs", "Midnight, Sky, Paper"], [ZI.heart, "Custom accent", "Pick your shade of blue"], [ZI.settings, "Icon styles", "Line or Soft icons"], [ZI.home, "Dock appearance", "Classic or Glass-light"]];

export function P01({ back, go }) {
  return (
    <Scr id="P01" title="HOWDI+" onBack={back}>
      <div className="zk-hero" style={{ gap: 10 }}><small className="k" style={{ color: "#8FB0FF" }}>HOWDI+ · COMING SOON</small><h2 style={{ fontSize: 26 }}>Make HOWDI feel like yours</h2><p style={{ opacity: .85, fontSize: 15, lineHeight: 1.45 }}>Calm theme packs, your own accent and a dock that fits your day.</p></div>
      <h2 className="zsp-h2">What HOWDI+ adds</h2>
      <div className="zsp-feat">{FEATS.map(([ic, t, s]) => <ZCard key={t}><span className="ic">{ic}</span><b>{t}</b><small>{s}</small></ZCard>)}</div>
      <ZNote kind="shield">Everyone keeps light, dark, high-contrast and HOWDI Blue — free.</ZNote>
      <ZBtn onClick={() => go("P02")}>See plans</ZBtn>
    </Scr>
  );
}

const PLANS = {
  me: ["HOWDI+", ["Theme packs", "Accent & icons", "Dock appearance"]],
  creators: ["Creator", ["Benefits to be announced", "For people with a Creator workspace"]],
  business: ["Business OS", ["Benefits to be announced", "For sellers on HOWDI Shop"]],
};
export function P02({ back, go, say, ctx }) {
  const [tab, setTab] = useState("me"); const [name, feats] = PLANS[tab];
  return (
    <Scr id="P02" title="Compare plans" onBack={back}>
      <div className="zsp-seg3" role="tablist">{[["me", "For me"], ["creators", "For creators"], ["business", "For business"]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="zsp-plans">
        <div className="zsp-plan1"><span className="zk-pill" style={{ alignSelf: "flex-start" }}>Current</span><h3>Free</h3><span className="p">₹0, always</span><ul>{["Light, dark & System", "High-contrast", "Official HOWDI Blue"].map((x) => <li key={x}>{ZI.check}{x}</li>)}</ul></div>
        <div className="zsp-plan1 sel"><span className="zk-pill" style={{ alignSelf: "flex-start", background: "var(--z-cobalt)", color: "#fff" }}>Selected</span><h3>{name}</h3><span className="p">{TBD}</span><ul>{feats.map((x) => <li key={x}>{ZI.check}{x}</li>)}</ul></div>
      </div>
      <h2 className="zsp-h2">Feature comparison</h2>
      <PlanComparison ctx={ctx} />
      <div className="zk-sec-h"><h2 className="zsp-h2">Also planned</h2><small className="zsp-muted">Organisation · {TBD}</small></div>
      <div className="zk-card zk-list zsp-also">{[["Creator", "For people with a Creator workspace"], ["Business OS", "For sellers on HOWDI Shop"], ["Professional", "Eligibility to be confirmed"]].map(([t, s]) =>
        <div className="zk-row" key={t}><div className="top"><b>{t}</b><b style={{ fontSize: 13 }}>{TBD}</b></div><small>Benefits to be announced</small><small>{s}</small></div>)}</div>
      <ZBtn onClick={() => (tab === "me" ? go("P03") : say("Preview — this plan isn't available yet"))}>{`Choose ${name}`}</ZBtn>
    </Scr>
  );
}

export function P03({ back, go, ctx, say }) {
  const [cycle, setCycle] = useState("monthly"); const nm = firstName(ctx.user);
  return (
    <Scr id="P03" title="Checkout" onBack={back}>
      <ZPreviewBanner>Preview — HOWDI+ isn't on sale yet. Nothing is charged and no plan is started.</ZPreviewBanner>
      <ZCard>
        <div className="zsp-post"><span className="zk-ric tile">{ZI.doc}</span><div><b style={{ fontSize: 16 }}>HOWDI+</b><small className="zsp-muted" style={{ display: "block" }}>Theme packs · accent · icons · dock</small></div></div>
        <b style={{ display: "block", fontSize: 13.5, margin: "14px 0 8px" }}>Billing cycle</b>
        <ZChips items={[["monthly", "Monthly"], ["yearly", "Yearly"]]} value={cycle} onChange={setCycle} />
        <div className="zk-kv" style={{ borderTop: "1px solid var(--z-line)", marginTop: 14, paddingTop: 14 }}>
          <div><span style={{ color: "var(--z-ink)" }}>Due today</span><b style={{ fontSize: 15 }}>{TBD}</b></div>
          <div><span>Renews on</span><b>After you confirm</b></div>
        </div>
        <p className="zsp-muted" style={{ marginTop: 8 }}>Cancel anytime from My HOWDI. Light, dark, high-contrast and HOWDI Blue stay free.</p>
      </ZCard>
      <h2 className="zsp-h2">Pay with</h2>
      <ZRow className="zk-card" icon={ZI.card} title="HPay wallet" sub={`${nm ? nm + " · " : ""}auto-renew ${cycle}`} right={<span style={{ color: "var(--z-cobalt)" }}>Change</span>} onClick={() => say("Preview — HPay isn't connected yet")} />
      <ZPreview>Preview — payments not live</ZPreview>
      <small className="zsp-muted">You confirm before you pay</small>
      <ZBtn onClick={() => say("Preview — HOWDI+ can't be started yet. Nothing was charged.")}>Start HOWDI+</ZBtn>
      <ZLink onClick={() => go("P04")}>See how managing a plan will look</ZLink>
    </Scr>
  );
}

function useSub(ctx) {
  const [s, setS] = useState({ loading: !!ctx.user, error: "", sub: null, history: [] }); const [n, setN] = useState(0);
  useEffect(() => {
    if (!ctx.user) return undefined; let live = true; setS((x) => ({ ...x, loading: true, error: "" }));
    ctx.api("/api/subscription/user/me").then((d) => { if (!live) return; if (d?.status && d.status !== "success") throw new Error(d.message || "Unable to load subscription."); setS({ loading: false, error: "", sub: d?.subscription || {}, history: Array.isArray(d?.history) ? d.history : [] }); })
      .catch((e) => live && setS({ loading: false, error: e.message || "Unable to load subscription.", sub: null, history: [] }));
    return () => { live = false; };
  }, [ctx, n]);
  return { ...s, retry: () => setN((x) => x + 1) };
}
const planName = (c) => (!c || c === "free" ? "HOWDI Free" : String(c).replace(/[_-]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()));

export function P04({ back, go, ctx, say }) {
  const s = useSub(ctx); const code = s.sub?.plan_code || "free"; const paid = code !== "free"; const cyc = s.sub?.billing_cycle === "yearly" ? "Yearly" : "Monthly";
  return (
    <Scr id="P04" title="Your subscription" onBack={back}>
      {!ctx.user ? <SignIn ctx={ctx} what="your subscription" /> : s.loading ? <Loading /> : s.error ? <ErrorBox message={s.error} onRetry={s.retry} /> : <>
        <div className="zk-hero" style={{ gap: 6 }}><small className="k" style={{ color: "#8FB0FF" }}>CURRENT PLAN</small><div className="zsp-head2"><h2>{planName(code)}{paid ? ` · ${cyc}` : ""}</h2></div>
          <small style={{ opacity: .8 }}>{paid ? (s.sub?.auto_renew === false ? "Auto-renew is off" : "Renews automatically") : "HOWDI+ is coming soon"}</small></div>
        <ZList>
          <ZRow icon={ZI.sort} title="Change plan" sub="Upgrade or downgrade" chev onClick={() => go("P02")} />
          <ZRow icon={ZI.clock} title="Pause" sub="Take a break, keep your setup" right={<ZBtn kind="sec" full={false} onClick={(e) => { e.stopPropagation(); say(PREVIEW_MSG); }} style={{ minHeight: 40, padding: "8px 16px" }}>Pause</ZBtn>} />
          <ZRow icon={ZI.card} title="Payment method" sub="HPay wallet · billing history" chev onClick={() => go("P05")} />
        </ZList>
        {paid ? <>
          <ZCard><b style={{ fontSize: 15 }}>▾ What happens if I cancel</b><p style={{ marginTop: 8, fontSize: 14, lineHeight: 1.5 }}>Your plan stays on until the end of the period you paid for. After that you go back to Light, dark, System, high-contrast and HOWDI Blue — your posts, shop and HPay are not affected.</p></ZCard>
          <button className="zk-link" style={{ color: "var(--z-red)", fontSize: 15, textAlign: "left" }} onClick={() => say("Preview — cancelling isn't connected yet. Use My HOWDI account settings.")}>Cancel plan</button>
        </> : <ZNote>You're on the free plan, so there's nothing to cancel. Light, dark, System, high-contrast and HOWDI Blue are always free.</ZNote>}
      </>}
    </Scr>
  );
}

export function P05({ back, ctx, say }) {
  const s = useSub(ctx); const [addr, setAddr] = useState(""); const [gst, setGst] = useState("");
  return (
    <Scr id="P05" title="Billing history" onBack={back}>
      <h2 className="zsp-h2">Invoices</h2>
      {!ctx.user ? <SignIn ctx={ctx} what="your invoices" /> : s.loading ? <Loading /> : s.error ? <ErrorBox message={s.error} onRetry={s.retry} />
        : !s.history.length ? <Empty icon="doc" title="No invoices yet" sub="Invoices appear here after you start a paid plan." />
        : <ZList>{s.history.slice(0, 20).map((h, i) => <ZRow key={h.id || i} icon={ZI.doc} title={h.created_at ? new Date(h.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"} sub={`${h.plan_name || planName(h.plan_code)} · ${h.billing_cycle === "yearly" ? "Yearly" : "Monthly"}`}
          right={<button className="zk-ib" style={{ border: 0, background: "none", color: "var(--z-cobalt)" }} aria-label="Download invoice" onClick={() => say("Preview — invoice downloads aren't connected yet")}>{ZI.download}</button>} />)}</ZList>}
      <ZRow className="zk-card" icon={ZI.card} title="HPay wallet" sub="Payment method" right={<span style={{ color: "var(--z-cobalt)" }}>Change</span>} onClick={() => ctx.openArea?.("hpay")} />
      <ZCard>
        <div className="zsp-head2"><b style={{ fontSize: 17 }}>Billing details</b><small className="zsp-muted">Optional</small></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
          <ZField label="Billing address"><ZInput value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Street, city, state" /></ZField>
          <ZField label="GSTIN for business invoices"><ZInput value={gst} onChange={(e) => setGst(e.target.value.toUpperCase())} placeholder="Add GSTIN" maxLength={15} /></ZField>
        </div>
      </ZCard>
      <ZBtn onClick={() => say("Preview — billing details can't be saved yet")}>Save billing details</ZBtn>
    </Scr>
  );
}

const PACKS = [["midnight", "Midnight", "#0D1A3A", "#2B3A63", "#1F5AF6"], ["sky", "Sky", "#E8EFFF", "#fff", "#1F5AF6"], ["paper", "Paper", "#fff", "#EEF2FA", "#22304F"]];
const ACC = [["Ink", "#0D1A3A"], ["Navy", "#1B3C9E"], ["Cobalt", "#1F5AF6"], ["Sky", "#8FB0FF"]];
export function P06({ back, say }) {
  const [pack, setPack] = useState("midnight"); const [acc, setAcc] = useState(2); const [tint, setTint] = useState(65); const [icon, setIcon] = useState("line"); const [dock, setDock] = useState("glass");
  return (
    <Scr id="P06" title="What's unlocked" onBack={back} sub="Switch back to HOWDI Blue anytime.">
      <ZPreviewBanner>Preview — HOWDI+ isn't live, so these choices only change this preview and aren't applied to the app.</ZPreviewBanner>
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
