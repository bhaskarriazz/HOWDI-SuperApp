// Civic CV01–CV03. No civic backend exists yet: every issue / notice / update below is SAMPLE data inside Preview-labelled cards;
// submitting, "Me too" and reopening show an honest "preview" toast and never claim anything was sent.
import { useState } from "react";
import { S, PreviewTag, ZPreviewBanner, PREVIEW_MSG, SecH, RoleChip, RI } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZChips, ZSeg, ZArea, ZNote, ZPill, ZAvatar, ZTimeline } from "../ZenKit.jsx";

const CATS = ["Streetlight", "Garbage", "Water", "Road", "Drainage", "Other"];

export function CV01({ go, say, ctx }) {
  return <S id="CV01" kicker="CIVIC · YOUR WARD" title="Your neighbourhood">
    <RoleChip icon={ZI.shield} label="Civic volunteer" ctx={ctx} say={say} />
    <ZPreviewBanner>Civic reports aren't connected yet. Sample items are marked Preview; nothing is sent to a ward office.</ZPreviewBanner>
    <div className="navhero"><span className="ic">{ZI.flag}</span><span className="t"><b>Report an issue</b><small>Lights, water, roads, garbage</small></span><button onClick={() => go("CV02")}>Report</button></div>
    <SecH t="My reports" right={<PreviewTag>Preview · sample</PreviewTag>} />
    <ZList>
      <ZRow icon={RI.bulb} title="Streetlight out" sub="Reported Mon · 12 Me too" right={<ZPill className="">Scheduled</ZPill>} onClick={() => go("CV03")} />
      <ZRow icon={ZI.trash} title="Garbage not collected" sub="Reported Sat · Ward office" right={<ZPill>Seen</ZPill>} onClick={() => go("CV03")} />
    </ZList>
    <SecH t="Around your ward" right={<PreviewTag>Preview · sample</PreviewTag>} />
    <ZList>
      <ZRow icon={RI.drop} title={<><span className="kick" style={{ display: "block" }}>NOTICE · WARD</span>Water supply cut Thursday, 10–2</>} onClick={() => say(PREVIEW_MSG)} />
      <ZRow icon={RI.waves} title={<><span className="kick" style={{ display: "block" }}>VOLUNTEER</span>Lake clean-up · Sunday, 7 am</>} chev onClick={() => say(PREVIEW_MSG)} />
    </ZList>
    <p className="muted" style={{ display: "flex", gap: 8, alignItems: "center" }}>{ZI.shield}HOWDI Civic is non-partisan. No political campaigning.</p>
  </S>;
}

export function CV02({ back, say }) {
  const [cat, setCat] = useState("Streetlight"); const [txt, setTxt] = useState(""); const [vis, setVis] = useState("public");
  return <S id="CV02" title="Report an issue" onBack={back}>
    <ZPreviewBanner>Reports can't be submitted yet — this is a preview of the form.</ZPreviewBanner>
    <b style={{ fontSize: 14 }}>What needs fixing?</b>
    <ZChips items={CATS} value={cat} onChange={setCat} />
    <div className="pair">
      <button type="button" className="zk-card" onClick={() => say("Photo upload — preview, not connected yet")} style={{ border: "1.5px dashed var(--z-cobalt)", background: "var(--z-soft)", display: "grid", placeItems: "center", color: "var(--z-cobalt)", fontWeight: 700, fontSize: 13, gap: 6, textAlign: "center" }}>{ZI.camera}[Photo — add]</button>
      <ZCard><div className="zk-map" role="img" aria-label="Map preview" style={{ aspectRatio: "2.4/1", borderRadius: 12 }}><svg viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60h400M0 130h400M80 0v220M200 0v220M310 0v220" /></svg><i style={{ position: "absolute", left: "50%", top: "50%", width: 12, height: 12, borderRadius: 50, background: "var(--z-cobalt)", transform: "translate(-50%,-50%)", boxShadow: "0 0 0 6px rgba(31,90,246,.2)" }} /></div><b style={{ display: "block", marginTop: 8, fontSize: 15 }}>Your ward</b><small className="muted">Location needs your permission</small></ZCard>
    </div>
    <b style={{ fontSize: 14 }}>Describe it</b>
    <ZArea value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Lamp near the bus stop on Lane 4 has been off for a week." />
    <b style={{ fontSize: 14 }}>Who can see this?</b>
    <ZSeg items={[["public", "Share publicly"], ["ward", "Only ward office"]]} value={vis} onChange={setVis} />
    <p className="muted">Neighbours see the issue, never your number.</p>
    <ZBtn onClick={() => say("Preview — reports aren't sent yet")}>Submit report</ZBtn>
  </S>;
}

export function CV03({ back, say }) {
  return <S id="CV03" title="Track issue" onBack={back}>
    <ZPreviewBanner>Sample issue — live tracking isn't connected yet.</ZPreviewBanner>
    <ZCard><div className="minirow"><span className="zk-ric tile">{RI.bulb}</span><span className="zk-rt"><b>Streetlight out</b><small>Lane 4 · Ward</small></span><ZPill>Scheduled</ZPill></div><hr style={{ margin: "12px 0" }} />
      <div className="neigh"><span className="av3">{["R", "L", "S"].map((c) => <ZAvatar key={c} name={c} size={30} />)}</span><span className="muted" style={{ fontSize: 14, color: "var(--z-ink2)", marginLeft: 8 }}>+12 neighbours</span><span style={{ flex: 1 }} /><ZBtn full={false} kind="sec" icon={ZI.plus} style={{ minHeight: 42, padding: "8px 16px", color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => say("Me too — preview, not connected yet")}>Me too</ZBtn></div></ZCard>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Status & updates</h2>
    <ZCard><ZTimeline items={[{ done: true, title: "Reported", sub: "Mon · by you, with photo" }, { done: true, title: "Seen by ward office", sub: "Tue · “Electrical team informed.”" }, { now: true, title: "Work scheduled · Thu", sub: "Wed · “New lamp fitted Thu, by 6 pm.”" }, { title: "Resolved", sub: "You'll be asked to confirm the fix" }]} /></ZCard>
    <div className="pair"><ZBtn kind="sec" style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => say("Reopen — preview, not connected yet")}>Not fixed? Reopen</ZBtn><ZBtn onClick={back}>Done</ZBtn></div>
    <p className="muted">You can reopen for 7 days after it is marked resolved.</p>
  </S>;
}
