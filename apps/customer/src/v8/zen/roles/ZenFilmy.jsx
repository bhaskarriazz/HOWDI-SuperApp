// Filmy F01–F04. No casting/portfolio backend: sample casting calls, gigs, crew and files are Preview-labelled; apply/upload/message are honest previews.
import { useState } from "react";
import { S, PreviewTag, ZPreviewBanner, PREVIEW_MSG, SecH, RoleChip, userName, RI } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZChips, ZToggle, ZNote, ZPill, ZAvatar } from "../ZenKit.jsx";

const CALLS = [{ id: 1, kind: "SHORT FILM · PAID", role: "Lead — school teacher, 24–32", when: "18 Oct · Hyderabad" }, { id: 2, kind: "AD FILM · PAID", role: "Young mother, Telugu speaking", when: "22 Oct · Warangal" }];

export function F01({ go, say, ctx }) {
  const nm = userName(ctx).split(/\s+/)[0];
  return <S id="F01" title={nm ? `Lights on, ${nm}` : "Lights on"}>
    <RoleChip icon={ZI.calendar} label="Filmy role" ctx={ctx} say={say} />
    <ZPreviewBanner>Casting isn't connected yet. Sample calls and gigs are marked Preview.</ZPreviewBanner>
    <ZCard><div className="minirow"><ZAvatar name={nm || "A"} size={52} /><span className="zk-rt"><b style={{ fontSize: 16 }}>{userName(ctx) || "Your name"}</b><small>Add your roles and languages</small></span><button className="chipbtn" style={{ color: "var(--z-cobalt)", background: "var(--z-soft)", border: 0, borderRadius: 14 }} onClick={() => go("F02")}>Update my reel</button></div></ZCard>
    <SecH t="Casting calls for you" right={<PreviewTag>Preview · sample</PreviewTag>} />
    <div className="castgrid">{CALLS.map((c) => <ZCard key={c.id} onClick={() => go("F03", { call: c })}><span className="kick">{c.kind}</span><b>{c.role}</b><small>{c.when}</small></ZCard>)}</div>
    <SecH t="Crew gigs" right={<PreviewTag>Preview · sample</PreviewTag>} />
    <ZList><ZRow icon={ZI.mic} title="Telugu dubbing voice" sub="Crew gig · 2 days · Paid" chev onClick={() => say(PREVIEW_MSG)} /><ZRow icon={ZI.user} title="Event anchor" sub="Crew gig · 1 evening · Paid" chev onClick={() => say(PREVIEW_MSG)} /></ZList>
    <SecH t="Project circles" right={<PreviewTag>Preview · sample</PreviewTag>} />
    <ZList><ZRow icon={RI.film} title="Sample short film" sub="Short film · 6 crew · shoot 24 Oct" chev onClick={() => go("F04")} /></ZList>
  </S>;
}

export function F02({ back, say }) {
  const [roles, setRoles] = useState(["Actor"]); const [priv, setPriv] = useState(true);
  const all = ["Actor", "Dubbing", "Kuchipudi", "Anchoring"];
  return <S id="F02" title="My portfolio" onBack={back}>
    <ZPreviewBanner>Portfolio saving isn't connected yet — changes here stay on this screen.</ZPreviewBanner>
    <div className="reel"><button className="up" onClick={() => say("Reel upload — preview, not connected yet")}>{RI.upload}Upload new reel</button><span className="pb" aria-hidden="true">{ZI.play}</span><span className="cap">[Showreel]</span></div>
    <ZCard><span className="kick">ROLES & SKILLS</span><div style={{ marginTop: 10 }}><ZChips multi items={all} value={roles} onChange={(k) => setRoles((r) => r.includes(k) ? r.filter((x) => x !== k) : [...r, k])} /></div><p className="muted" style={{ marginTop: 12, color: "var(--z-ink2)", fontSize: 14 }}>Languages: add the languages you work in</p></ZCard>
    <ZCard><div className="tog"><span><b>Measurements</b><small>Optional · kept private</small></span><ZToggle on={priv} onChange={setPriv} label="Measurements" /></div><hr style={{ margin: "12px 0" }} /><p style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14, color: "var(--z-ink2)" }}><span style={{ color: "var(--z-cobalt)", display: "grid" }}>{ZI.lock}</span>Contact via HOWDI only · number hidden</p></ZCard>
    <SecH t="Credits" right={<PreviewTag>Preview · sample</PreviewTag>} />
    <ZList><ZRow title="Sample short film" sub="Short film · Lead" right={<span className="muted">2026</span>} /><ZRow title="Sample ad film" sub="Ad film · Supporting" right={<span className="muted">2025</span>} /></ZList>
  </S>;
}

export function F03({ go, back, say, params }) {
  const c = params?.call || CALLS[0];
  return <S id="F03" title="Casting call" onBack={back}>
    <ZPreviewBanner>Sample call — applying isn't connected yet.</ZPreviewBanner>
    <ZCard><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span className="kick">{c.kind.split(" · ")[0]} · SAMPLE</span><ZPill kind="ok">Paid</ZPill></div><h2 style={{ fontSize: 22, margin: "6px 0 2px" }}>{c.role}</h2><p className="muted">Sample production house · Verified production house</p>
      <div className="castmeta"><div><small>Age range</small><b>24–32</b></div><div><small>Languages</small><b>Telugu</b></div><div><small>Audition</small><b>{c.when.split(" · ")[0]} · 11 am</b></div><div><small>Location</small><b>{c.when.split(" · ")[1]}</b></div></div></ZCard>
    <ZNote icon={ZI.shield}><span><b style={{ display: "block", color: "var(--z-ink)", fontSize: 14 }}>Safety notes</b>Verified production house · auditions only at public venues · never pay to audition.</span></ZNote>
    <ZCard><div className="minirow"><span className="zk-ric tile" style={{ width: 52, height: 52 }}>{ZI.play}</span><span className="zk-rt"><b>Your showreel</b><small>Sent with your application</small></span><button className="zk-link" onClick={() => go("F02")}>Change</button></div></ZCard>
    <ZBtn onClick={() => say("Applying — preview, not connected yet")}>Apply with reel</ZBtn>
    <ZBtn kind="ghost" icon={ZI.flag} style={{ color: "var(--z-ink)" }} onClick={() => say("Report — preview, not connected yet")}>Report this call</ZBtn>
  </S>;
}

export function F04({ back, say }) {
  const crew = [["R", "Ravi", "Director", "Confirmed"], ["P", "You", "Actor · Lead", "Confirmed"], ["A", "Anil", "DOP", "Invited"], ["S", "Sravani", "Makeup", "Invited"]];
  return <S id="F04" title="Sample short film" sub="Short film · Project circle · 6 crew" onBack={back}>
    <ZPreviewBanner>Sample project — project circles aren't connected yet.</ZPreviewBanner>
    <SecH t="Crew" right={<small className="muted">2 confirmed · 2 invited</small>} />
    <ZList>{crew.map(([i, n, r, s]) => <ZRow key={n} avatar={i} title={n} sub={r} right={<ZPill kind={s === "Confirmed" ? "" : "warn"} className="">{s}</ZPill>} />)}</ZList>
    <ZCard><div className="minirow"><span className="zk-ric tile">{ZI.calendar}</span><span className="zk-rt"><span className="kick">SCHEDULE · SHOOT DAY 1</span><b>Sat, 24 Oct · call time 6 am</b><small>Sample location</small></span></div></ZCard>
    <SecH t="Shared files" />
    <ZList><ZRow icon={RI.file} tile={false} title="Call sheet — Day 1" right={<span className="muted">New · PDF</span>} onClick={() => say("Files — preview, not connected yet")} /><ZRow icon={RI.file} tile={false} title="Script v3" right={<span className="muted">PDF</span>} onClick={() => say("Files — preview, not connected yet")} /></ZList>
    <ZBtn icon={ZI.msg} onClick={() => say("Messaging — preview, not connected yet")}>Message crew</ZBtn>
  </S>;
}
