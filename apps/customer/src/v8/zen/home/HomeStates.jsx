// G17 Offline · G18 Empty · G19 Loading — Zen V2 state templates (labelled Preview: they show how a pillar looks in that state).
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZList, ZPhoto, ZPreview, ZRow, ZSection } from "../ZenKit.jsx";
import { Page, Head, Skel } from "./homeShared.jsx";

// Cloud-off glyph (kit has no offline icon): same 24px stroke style as the kit icons.
const CLOUD_OFF = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18" /><path d="M7.5 7.6A5.5 5.5 0 0 0 7 18h10.5a3.5 3.5 0 0 0 1.6-.4" /><path d="M10 5.3A5.5 5.5 0 0 1 17.5 9a4 4 0 0 1 3.2 3.3" /></svg>;
const stamp = () => new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ").toLowerCase();
export function G17({ go, back, say }) {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => { const f = () => setOnline(navigator.onLine); window.addEventListener("online", f); window.addEventListener("offline", f); return () => { window.removeEventListener("online", f); window.removeEventListener("offline", f); }; }, []);
  return (
    <Page id="G17" bare>
      <div className="zk-root-head"><div><span className="zk-kick">CONNECT</span><h1>Your circle</h1></div><span style={{ display: "flex", gap: 8, alignItems: "center" }}><ZPreview>State preview</ZPreview><button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button></span></div>
      <div className="zh-offline" role="status"><i />{/* A1 G17: this screen is the offline state; when the device is actually online, say it's a preview instead of "back online". */}{online ? "Offline preview — you're connected right now" : "You're offline — showing saved content"}</div>
      <div className="zh-center"><div className="zh-ico-c">{CLOUD_OFF}</div><h2>No connection right now</h2><p>Nothing is lost. New posts will appear when you're back.</p></div>
      <div className="zh-two"><ZBtn onClick={() => (navigator.onLine ? say("You're online — pull Connect to refresh") : say("Still offline"))}>Try again</ZBtn><ZBtn kind="sec" style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => go("G14")}>Open saved</ZBtn></div>
      <ZSection><div className="zk-sec-h" style={{ justifyContent: "space-between", alignItems: "baseline" }}><h2>Saved on this phone</h2><small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>Updated {stamp()}</small></div><ZCard><small style={{ color: "var(--z-muted)" }}>Nothing is stored for offline reading on this phone yet.</small></ZCard></ZSection>
    </Page>
  );
}

export function G18({ back, ctx }) {
  return (
    <Page id="G18" bare>
      <Head title="Orders" onBack={back} right={<ZPreview>State preview</ZPreview>} />
      <div className="zh-center" style={{ paddingTop: 56 }}><div className="zh-ico-c">{ZI.bag}</div><h2>No orders yet</h2><p>When you buy something handmade, it shows up here — with the maker's note.</p></div>
      <ZBtn onClick={() => ctx.openArea("shop")}>Explore handmade</ZBtn>
      <ZBtn kind="sec" icon={ZI.spark} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)", fontSize: 14 }} onClick={() => ctx.openArea("spark")}>Ask Spark for gift ideas</ZBtn>
    </Page>
  );
}

export function G19({ back }) {
  return (
    <Page id="G19" bare>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><ZPreview>State preview</ZPreview></div>
      <div style={{ display: "grid", gap: 8 }}><Skel w={90} h={12} /><Skel w="60%" h={34} r={12} /></div>
      <div className="zk-chips"><Skel w={64} h={32} r={999} /><Skel w={90} h={32} r={999} /><Skel w={76} h={32} r={999} /><Skel w={100} h={32} r={999} /></div>
      <div role="status" aria-live="polite" style={{ display: "flex", gap: 10, alignItems: "center", color: "var(--z-ink2)", fontSize: 14 }}><span style={{ display: "grid", color: "var(--z-cobalt)" }}>{ZI.refresh}</span>Loading fresh picks...</div>
      <div className="zh-two">{[0, 1, 2, 3].map((i) => <ZCard key={i}><div style={{ display: "grid", gap: 8 }}><Skel h={128} r={12} /><Skel w="90%" /><Skel w="60%" /><Skel w="40%" h={12} /></div></ZCard>)}</div>
    </Page>
  );
}
