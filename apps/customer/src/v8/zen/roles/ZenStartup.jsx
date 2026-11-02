// Startup ST01–ST02 (People OS). No startup / hiring backend: digest, pipeline and candidates are SAMPLE data in Preview-labelled cards.
// "Post job" / "Hire from campus" jump to the real Work / Learn modules via ctx.openArea.
import { useState } from "react";
import { S, PreviewTag, ZPreviewBanner, PREVIEW_MSG, SecH, RoleChip, userName, RI } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZChips } from "../ZenKit.jsx";

const CANDS = [["SR", "Sample candidate 1", "Campus · sample", "interview", "Wed 11 am"], ["AR", "Sample candidate 2", "Referral · sample", "interview", "Thu 3 pm"], ["FA", "Sample candidate 3", "HOWDI Work", "interview", ""], ["PK", "Sample candidate 4", "HOWDI Work", "interview", ""], ["MK", "Sample candidate 5", "HOWDI Work", "applied", ""], ["TN", "Sample candidate 6", "Campus · sample", "applied", ""], ["VS", "Sample candidate 7", "Referral · sample", "offer", ""]];

export function ST01({ go, say, ctx }) {
  const nm = userName(ctx).split(/\s+/)[0];
  const cnt = (s) => CANDS.filter((c) => c[3] === s).length;
  return <S id="ST01" kicker="PEOPLE OS" title={nm ? `Good morning, ${nm}` : "Good morning"}>
    <RoleChip icon={ZI.edit} label="Founder" ctx={ctx} say={say} />
    <ZPreviewBanner>People OS isn't connected yet. Sample digest and hiring numbers are marked Preview.</ZPreviewBanner>
    <div className="dark-card"><div style={{ display: "flex", justifyContent: "space-between" }}><span className="k">TODAY'S SMART DIGEST</span><PreviewTag>Preview · sample</PreviewTag></div><h2>2 offers to sign, 1 laptop to return, payroll in 3 days</h2><div className="f"><small style={{ opacity: .8 }}>Start with the offers</small><button onClick={() => go("ST02", { tab: "offer" })}>Review</button></div></div>
    <ZCard><div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><b style={{ fontSize: 16 }}>Hiring · Frontend engineer</b><button className="zk-link" onClick={() => go("ST02")}>Pipeline</button></div>
      <div className="funnel"><div><b>{cnt("applied") + cnt("interview") + cnt("offer")}</b><small>Applied</small></div>{ZI.chev}<div><b>{cnt("interview")}</b><small>Interview</small></div>{ZI.chev}<div><b className="c">{cnt("offer")}</b><small>Offer</small></div></div><div style={{ marginTop: 6 }}><PreviewTag>Sample counts</PreviewTag></div></ZCard>
    <ZList>
      <ZRow icon={RI.userplus} title="Onboarding" sub="2 joining Monday · laptops ready" chev onClick={() => say(PREVIEW_MSG)} />
      <ZRow icon={RI.receipt} title="Expenses to approve" sub="Travel, software, team lunch" right={<span className="badge-n">3</span>} onClick={() => say(PREVIEW_MSG)} />
      <ZRow icon={ZI.briefcase} title="Contractors" sub="3 active · 1 invoice due Friday" chev onClick={() => say(PREVIEW_MSG)} />
    </ZList>
    <div className="quick3" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
      <button style={{ flexDirection: "row", justifyContent: "center", fontSize: 13 }} onClick={() => ctx.openArea?.("work")}>{ZI.plus}Post job</button>
      <button style={{ flexDirection: "row", justifyContent: "center", fontSize: 13 }} onClick={() => say(PREVIEW_MSG)}>{ZI.book}Expense</button>
      <button style={{ flexDirection: "row", justifyContent: "center", fontSize: 13 }} onClick={() => say(PREVIEW_MSG)}>{ZI.msg}Team</button>
    </div>
  </S>;
}

export function ST02({ back, say, ctx, params }) {
  const [tab, setTab] = useState(params?.tab || "interview");
  const n = (s) => CANDS.filter((c) => c[3] === s).length;
  const list = CANDS.filter((c) => c[3] === tab);
  return <S id="ST02" title="Frontend engineer" sub="Sample role · Full-time" onBack={back}>
    <ZPreviewBanner>Hiring pipeline isn't connected yet — candidates below are samples.</ZPreviewBanner>
    <ZChips items={[["applied", `Applied ${n("applied")}`], ["interview", `Interview ${n("interview")}`], ["offer", `Offer ${n("offer")}`]]} value={tab} onChange={setTab} />
    <ZCard pad={false}>{list.map(([i, nm, sub, , when]) => <div className="cand" key={nm}><span className="zk-ric av tile" style={{ width: 44, height: 44, fontSize: 14 }}>{i}</span><span className="zk-rt"><b>{nm}</b><small>{sub}</small></span>{tab === "interview" && <span className={`when${when ? "" : " soft"}`}>{when || "To schedule"}</span>}</div>)}</ZCard>
    <ZBtn icon={ZI.calendar} onClick={() => say("Scheduling — preview, not connected yet")}>Schedule interview</ZBtn>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Find more candidates</h2>
    <ZList><ZRow icon={ZI.briefcase} title="Post on HOWDI Work" sub="Reach local professionals" chev onClick={() => ctx.openArea?.("work")} /><ZRow icon={ZI.cap} title="Hire from campus" sub="Students with a Skill Passport" chev onClick={() => ctx.openArea?.("learn")} /></ZList>
  </S>;
}
