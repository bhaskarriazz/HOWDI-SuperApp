// SP01–SP06 (Zen V2): Spark home, Ask, Voice, Snap, Review plan ("Moments"), What Spark uses.
// Real: first name (ctx.user), product lookups in Ask (GET /api/search, same endpoint as Ask HOWDI/global search), "Download my data" (GET /api/v8/me/export).
// Preview only (no Spark assistant / voice / vision / life-moments / privacy-preference APIs exist): sample plan, voice, snap, review, toggles.
import { useEffect, useState } from "react";
import { ZI, ZRow, ZList, ZCard, ZChips, ZBtn, ZLink, ZNote, ZPreview, ZPreviewBanner, ZToggle, ZCheck, ZPage } from "../ZenKit.jsx";
import { Scr, firstName, inr, PREVIEW_MSG, Loading, ErrorBox, Empty } from "./common.jsx";
import { consentGet, consentSet } from "./states.jsx"; // R05 consent (device-local, Preview)

const SAMPLE_PLAN = [
  { id: "k", t: "Crochet keychain by Lakshmi", s: "Shop · Hanamkonda", p: 249 },
  { id: "c", t: "Cake + decor", s: "Work · set up tomorrow, 6 pm", p: 600 },
  { id: "m", t: "Midnight wish", s: "Connect · you approve the text", p: 0 },
];

export function SP01({ go, ctx, say, back, depth }) {
  const [q, setQ] = useState(""); const name = firstName(ctx.user);
  const ask = (t) => { const v = String(t ?? q).trim(); if (v) go("SP02", { q: v }); };
  return (
    <Scr id="SP01" kicker="SPARK · YOUR PERSONAL AI" title={name ? `What can I do for you, ${name}?` : "What can I do for you?"} rootBack={depth === 1 && ctx.hasExit ? back : undefined}>
      <form className="zsp-ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <label><span>Ask anything</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Plan, explain, find or learn…" aria-label="Ask anything" /></label>
        <button type="button" className="zsp-sq" aria-label="Voice" onClick={() => go("SP03")}>{ZI.mic}</button>
        <button type="button" className="zsp-sq" aria-label="Snap a photo" onClick={() => go("SP04")}>{ZI.camera}</button>
      </form>
      <ZChips items={["Plan a birthday", "Explain this bill", "Find a plumber", "Learn a stitch"]} onChange={ask} />
      <section className="zk-sec">
        <div className="zk-sec-h"><h2>Coming up</h2><span className="rowf"><ZPreview /><button className="zk-link" onClick={() => go("SP05")}>Life moments</button></span></div>
        <ZList>
          <ZRow icon={ZI.heart} title="Ravi's birthday" sub="Tomorrow · a plan is ready to review" chev onClick={() => go("SP05")} />
          <ZRow icon={ZI.book} title="Arjun's science test" sub="Friday · 15-minute revision together" chev onClick={() => say("Preview — revision plans aren't connected yet")} />
        </ZList>
        <small className="zsp-muted">Sample moments — Spark doesn't read your contacts or calendar yet.</small>
      </section>
      <ZRow className="zk-card" icon={ZI.globe} title="Open SmartView" sub="Search the web inside HOWDI" chev onClick={() => say("SmartView isn't available here yet.")} />{/* R3-B R1: no blank navigation — SmartView is not in this build */}
      <ZLink onClick={() => go("SP06")} className="zsp-uses"><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>{ZI.shield}What Spark uses — you're in control</span></ZLink>
    </Scr>
  );
}

function PlanCard({ go }) {
  const [on, setOn] = useState({ k: true, c: true, m: true });
  const [consent, setConsent] = useState(() => consentGet().gift || "");
  useEffect(() => { if (consent === "once") consentSet("gift", null); }, [consent]); // "once" is used up by this plan card
  if (consent !== "always" && consent !== "once") return <ZCard className="zsp-plan"><div className="zsp-head2"><b style={{ color: "var(--z-cobalt)", display: "inline-flex", gap: 6, alignItems: "center" }}>{ZI.spark}Spark</b><ZPreview /></div>
    <p style={{ margin: "10px 0", fontSize: 15, lineHeight: 1.4 }}>{consent === "no" ? "You asked Spark not to use Ravi's shared interests or your orders, so there is no personal plan here." : "To suggest a gift plan, Spark would use Ravi's shared interests and your past orders. It asks first."}</p>
    <ZBtn kind="sec" onClick={() => go("R05", { feature: "gift", who: "Ravi", onAllow: (scope) => setConsent(scope) })}>{consent === "no" ? "Change my answer" : "See what Spark would use"}</ZBtn></ZCard>; // R05 consent gate before personal data is described
  const total = SAMPLE_PLAN.filter((x) => on[x.id]).reduce((a, x) => a + x.p, 0);
  return <>
    <ZCard className="zsp-plan">
      <div className="zsp-head2"><b style={{ color: "var(--z-cobalt)", display: "inline-flex", gap: 6, alignItems: "center" }}>{ZI.spark}Spark</b><ZPreview /></div>
      <p style={{ margin: "10px 0", fontSize: 15, lineHeight: 1.4 }}>Ravi loves handmade things — here is a warm plan that fits your budget.</p>
      <div className="zk-chips"><span className="zsp-src"><i>1</i>Ravi's shared interests</span><span className="zsp-src"><i>2</i>Local bakery listing</span></div>
      <p className="zsp-muted" style={{ marginTop: 10 }}>Sample plan — Spark's planning isn't connected yet, so nothing here is real.</p>
    </ZCard>
    <ZCard className="zsp-plan">
      <span className="zsp-kick">DO IT ON HOWDI</span>
      {SAMPLE_PLAN.map((x) => <div className="zsp-line" key={x.id}>
        <ZCheck checked={on[x.id]} onChange={(v) => setOn((o) => ({ ...o, [x.id]: v }))}><span className="t"><b>{x.t}</b><small>{x.s}</small></span></ZCheck>
        <em>{x.p ? inr(x.p) : "Free"}</em></div>)}
      <div className="zsp-line" style={{ color: "var(--z-muted)" }}><span className="t">Total · under your ₹1,000</span><em style={{ color: "var(--z-ink)", fontSize: 19 }}>{inr(total)}</em></div>
    </ZCard>
    <ZBtn onClick={() => go("SP05")} disabled={!Object.values(on).some(Boolean)}>Review plan</ZBtn>
  </>;
}

function Lookup({ q, ctx, go }) {
  const [st, setSt] = useState({ loading: true, error: "", items: [] }); const [n, setN] = useState(0);
  useEffect(() => {
    let live = true; setSt({ loading: true, error: "", items: [] });
    if (q.length < 2) { setSt({ loading: false, error: "", items: [] }); return undefined; }
    ctx.api(`/api/search?q=${encodeURIComponent(q.slice(0, 80))}&type=products&limit=4`).then((d) => live && setSt({ loading: false, error: "", items: d?.results || [] })).catch((e) => live && setSt({ loading: false, error: e.message || "Search failed", items: [] }));
    return () => { live = false; };
  }, [q, ctx, n]);
  return <ZCard>
    <div className="zsp-head2"><b style={{ color: "var(--z-cobalt)", display: "inline-flex", gap: 6, alignItems: "center" }}>{ZI.spark}Spark</b><ZPreview /></div>
    <p style={{ margin: "10px 0 6px", fontSize: 14.5, lineHeight: 1.45 }}>Spark's assistant isn't connected yet. Here is what HOWDI Shop has for this:</p>
    {st.loading ? <Loading /> : st.error ? <><ErrorBox message={st.error} onRetry={() => setN((x) => x + 1)} /><ZLink onClick={() => go("R06", { q, error: st.error })}>Other ways to get an answer</ZLink></>
      : !st.items.length ? <Empty icon="search" title="Nothing found in Shop" sub="Try different words." />
      : <div className="zk-list">{st.items.map((p, i) => <ZRow key={p.id || p.route || i} icon={ZI.bag} title={p.title || "Product"} sub={p.store?.name || p.category || "Shop"} right={p.price != null ? inr(p.price) : null} chev onClick={() => ctx.openArea?.("shop")} />)}</div>}
  </ZCard>;
}

export function SP02({ back, go, params, ctx }) {
  const [turns, setTurns] = useState(() => (params.q ? [params.q] : [])); const [t, setT] = useState("");
  const send = (e) => { e.preventDefault(); const v = t.trim(); if (v.length < 1) return; setTurns((x) => [...x, v]); setT(""); };
  return (
    <Scr id="SP02" title="Ask Spark" onBack={back} foot={null}>
      {!turns.length && <Empty icon="spark" title="Ask Spark anything" sub="Plan, explain, find or learn — Spark shows you a plan first." />}
      {turns.map((q, i) => <div key={i} style={{ display: "contents" }}>
        <div className="zsp-bubble">{q}</div>
        {/birthday/i.test(q) ? <PlanCard go={go} /> : <Lookup q={q} ctx={ctx} go={go} />}
      </div>)}
      <form className="zsp-follow" onSubmit={send}>
        <button type="button" aria-label="Voice" onClick={() => go("SP03")}>{ZI.mic}</button>
        <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Ask a follow-up…" aria-label="Ask a follow-up" />
        <button className="go" type="submit" aria-label="Send">{ZI.send}</button>
      </form>
    </Scr>
  );
}

export function SP03({ back, replace, prevId }) {
  const [te, setTe] = useState(false);
  return (
    <div data-testid="SP03" className="zsp">
      <ZPage bare title="Spark voice">
        <div className="zsp-voice">
          <div className="zsp-vhead"><button className="zk-ib" aria-label="Close" onClick={back}>{ZI.x}</button>
            <button className="zsp-lang" onClick={() => setTe((v) => !v)} aria-label="Switch language">{te ? "తెలుగు" : "English"} <span style={{ color: "var(--z-cobalt)" }}>⇄</span> {te ? "English" : "తెలుగు"}</button></div>
          <div className="zk-chips" style={{ alignItems: "center" }}><span className="zsp-kick">SPARK VOICE</span><span className="zk-pill">Phase 2 — voice conversation</span><ZPreview /></div>
          <div className="zsp-rings" aria-hidden="true"><i /><i /><i /><i /><b>{ZI.mic}</b></div>
          <ZPreviewBanner>Voice isn't live yet — no microphone is used and nothing is recorded. This is how it will look.</ZPreviewBanner>
          <p className="zsp-trans">Plan something small for a birthday — maybe a cake <span>from the bakery near…</span></p>
          <p className="zsp-muted" style={{ fontSize: 13.5 }}>Spark shows you the plan first. Nothing is ordered or sent until you confirm.</p>
          <div className="zsp-vfoot"><ZBtn kind="sec" onClick={back}>End</ZBtn><ZBtn icon={ZI.edit} onClick={() => (prevId === "SP02" ? back() : replace("SP02", {}))}>Keyboard</ZBtn></div>
        </div>
      </ZPage>
    </div>
  );
}

export function SP04({ back, go, say }) {
  const [te, setTe] = useState(false);
  return (
    <Scr id="SP04" title="Your morning snap" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Photo understanding isn't connected yet. This is a sample snap — no photo is read or stored.</ZPreviewBanner>
      <div className="zsp-snap">[Photo — sunrise over a tulsi plant]<div className="chips"><span>Sunrise</span><span>Tulsi plant</span><span>Calm</span></div></div>
      <div className="zsp-quote">
        <div className="top"><small>YOUR QUOTE</small><div className="lang"><button className={!te ? "on" : ""} onClick={() => setTe(false)}>English</button><button className={te ? "on" : ""} onClick={() => setTe(true)}>తెలుగు</button></div></div>
        <h2>{te ? "“నెమ్మదైన ఉదయాలు బలమైన వేర్లను పెంచుతాయి.”" : "“Slow mornings grow the strongest roots.”"}</h2>
        <p>Spark · from what it sees in your photo</p>
      </div>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={() => say(PREVIEW_MSG)}>Send to someone</ZBtn><ZBtn kind="sec" onClick={() => say(PREVIEW_MSG)}>Save to my day</ZBtn></div>
      <ZBtn onClick={() => say("Preview — stickers from Spark aren't connected yet")}>Make a sticker</ZBtn>
      <ZNote kind="lock">Your photo stays on your account; nothing is posted unless you share it.</ZNote>
    </Scr>
  );
}

export function SP05({ back, say }) {
  return (
    <Scr id="SP05" title="Review plan" onBack={back}>
      <ZPreviewBanner>Sample plan — Spark doesn't create plans yet. Nothing will be ordered, sent or paid.</ZPreviewBanner>
      <div className="zk-card" style={{ background: "var(--z-soft)", display: "flex", gap: 12, alignItems: "center" }}>
        <span className="zk-ric" style={{ background: "var(--z-card)" }}>{ZI.heart}</span>
        <div><span className="zsp-kick">LIFE MOMENT</span><b style={{ display: "block", fontSize: 17 }}>Ravi's birthday — tomorrow</b><small className="zsp-muted">Sample moment</small></div>
      </div>
      <ZCard>
        {[["Crochet keychain by Lakshmi", "Shop · delivered tomorrow noon", "₹249"], ["Cake + decor", "Work · tomorrow, 6 pm", "₹600"]].map(([t, s, p]) =>
          <div className="zsp-line" key={t}><span className="t"><b>{t}</b><small>{s}</small></span><em>{p}</em><button className="zsp-edit" onClick={() => say("Preview — editing isn't connected yet")}>Edit</button></div>)}
        <div className="zsp-line" style={{ borderBottom: 0, paddingBottom: 0 }}><span className="t"><b>Midnight wish</b><small>Message to Ravi · 12:00 am</small></span><em>Free</em><button className="zsp-edit" onClick={() => say("Preview — editing isn't connected yet")}>Edit</button></div>
        <p style={{ background: "var(--z-soft)", borderRadius: 14, padding: "12px 14px", fontSize: 14, lineHeight: 1.45, marginTop: 8 }}>"Happy birthday, Ravi! Every stitch of this year should carry a good memory."</p>
      </ZCard>
      <ZCard>
        <div className="zsp-head2"><span className="t" style={{ display: "flex", flexDirection: "column" }}><b>Pay ₹849 with HPay</b><small className="zsp-muted">HPay payments aren't live</small></span><span className="zsp-pill-amt">HPay</span></div>
        <div style={{ marginTop: 10 }}><ZPreview>Preview — payments not live</ZPreview></div>
      </ZCard>
      <b style={{ fontSize: 13.5 }}>Nothing happens until you tap Confirm.</b>
      <div className="zsp-btnrow"><ZBtn kind="sec" onClick={back}>Change something</ZBtn><ZBtn onClick={() => say("Preview — nothing was ordered, sent or paid")}>Confirm plan</ZBtn></div>
    </Scr>
  );
}

const USES = [
  ["Birthdays from contacts on HOWDI", "Only people already on HOWDI", true], ["What friends choose to share", "Interests they made visible to you", true],
  ["Your purchases", "Orders on HOWDI Shop and Work", true], ["Your searches", "Off — Spark won't learn from them", false],
  ["Location for nearby help", "Area only, never shared", true],
];
export function SP06({ back, ctx, say }) {
  const [on, setOn] = useState(USES.map((u) => u[2]));
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    setBusy(true);
    try {
      const d = await ctx.api("/api/v8/me/export");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" })); a.download = "howdi-my-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    } catch (e) { say(e.message || "Couldn't prepare your data"); } finally { setBusy(false); }
  };
  return (
    <Scr id="SP06" title="What Spark uses" onBack={back}>
      <ZPreviewBanner>Preview — these choices aren't saved yet because Spark doesn't learn from your data yet.</ZPreviewBanner>
      <ZList>
        {USES.map(([t, s], i) => <ZRow key={t} tile={false} title={t} sub={s} right={<ZToggle on={on[i]} label={t} onChange={(v) => setOn((a) => a.map((x, j) => (j === i ? v : x)))} />} />)}
        <ZRow tile={false} title="Photos — only when you snap" sub="Needed to answer a snap" right={<span style={{ display: "inline-flex", gap: 8, alignItems: "center", color: "var(--z-muted)" }}>{ZI.lock}<ZToggle on label="Photos — only when you snap" disabled /></span>} />
      </ZList>
      <ZNote kind="shield"><b>Spark never posts, sends or pays on its own.</b></ZNote>
      <div className="zsp-btnrow"><ZBtn kind="sec" disabled={busy} onClick={download}>{busy ? "Preparing…" : "Download my data"}</ZBtn><ZBtn kind="danger" className="zsp-clear" onClick={() => say("Preview — Spark doesn't store a memory yet, so there is nothing to clear")}>Clear Spark memory</ZBtn></div>
    </Scr>
  );
}
