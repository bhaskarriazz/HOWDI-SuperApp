// School screens CA04–CA09 + CAD1 (principal console, admissions, fees, guardian, student, onboarding, desktop console).
// No school backend exists yet: every screen is a labelled local preview with sample data. HPay stays preview-only (no payment is executed).
import { useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZPreview, ZPreviewBanner, ZBtn, ZStat, ZProgress, ZSheet, ZCheck, ZNote, ZAvatar } from "../ZenKit.jsx";
import { S, NOT_LIVE, BackLink } from "./shared.jsx";

const PB = () => <ZPreviewBanner>Preview — school tools aren't connected yet. Sample data; nothing is saved or sent.</ZPreviewBanner>;
const Btn = ({ children, onClick }) => <button type="button" className="zl-rbtn" onClick={onClick}>{children}</button>;

// ---- CA04 School console -----------------------------------------------------------------------------------------------------------------
export function CA04({ go, back, depth, say }) {
  return (
    <S id="CA04" kicker="SCHOOL · PRINCIPAL" title="Good morning, Mr. Rao" right={<ZPreview />}>
      <PB />
      <button type="button" className="zl-chipsel" onClick={() => say(NOT_LIVE)}>Sri Sai High School {ZI.down}</button>
      <div className="grid3"><ZStat label="Attendance" value="94%" /><button type="button" aria-label="Fees due, open fees" style={{ all: "unset", cursor: "pointer", display: "block" }} onClick={() => go("CA06")}><ZStat label="Fees due" value="23" /></button><ZStat label="Notices" value="2" /></div>
      <div className="grid3" style={{ marginTop: -8 }}><small className="zl-muted">today</small><small className="zl-muted">families</small><small className="zl-muted">to send</small></div>
      <ZSection title="Approvals" action="2 waiting" onAction={() => {}}><ZList>
        <ZRow icon={ZI.calendar} title="Leave — Ms. Kavitha" sub="Fri 16 Oct · 1 day" right={<Btn onClick={() => say(NOT_LIVE)}>Review</Btn>} />
        <ZRow icon={ZI.car} title="Field trip — Class 8" sub="Kakatiya Fort · 24 Oct" right={<Btn onClick={() => say(NOT_LIVE)}>Review</Btn>} />
      </ZList></ZSection>
      <ZSection title="Quick actions"><div className="zl-qa">
        {[["Send notice", ZI.bell, () => say(NOT_LIVE)], ["Admissions", ZI.doc, () => go("CA05")], ["Staff", ZI.users, () => go("CA09")], ["Transport", ZI.car, () => say(NOT_LIVE)]].map(([l, ic, f]) => <button type="button" key={l} onClick={f}><i>{ic}</i>{l}</button>)}
      </div></ZSection>
      <p className="zl-sub">Your phone is enough. <button type="button" className="zk-link" style={{ fontWeight: 800 }} onClick={() => go("CAD1")}>Desktop console</button> is optional.</p>
      <BackLink back={back} depth={depth} />
    </S>
  );
}

// ---- CA05 Admissions ---------------------------------------------------------------------------------------------------------------------------
export function CA05({ back, say }) {
  const apps = [["AK", "Aditya K.", "Class 6 · applied 10 Oct", "New", "zk-pill"], ["SP", "Sravya P.", "Class 3 · Thu 15 Oct, 11 am", "Interview", "zk-pill line"], ["RV", "Rohan V.", "Class 8 · joins June 2027", "Admitted", "zk-pill solid"]];
  return (
    <S id="CA05" title="Admissions" onBack={back} right={<ZPreview />}>
      <PB />
      <ZSection title="Public page" action="Edit" onAction={() => say(NOT_LIVE)}>
        <ZCard><div className="zk-photo" style={{ aspectRatio: "3.3/1", marginBottom: 12, color: "var(--z-cobalt)", fontWeight: 700 }}>[Photo — school front gate]</div>
          <b style={{ fontSize: 18 }}>Sri Sai High School</b><p className="zl-sub" style={{ margin: "4px 0 12px", color: "var(--z-ink2)" }}>Hanamkonda · Classes 1–10 · English medium</p>
          <div className="rowf" style={{ justifyContent: "space-between" }}><ZPill className="zl-pillbig">Admissions open 2027–28</ZPill><span className="zl-muted">sri-sai.howdi.in</span></div></ZCard></ZSection>
      <ZSection title="Applications" action="Parents reached via HOWDI chat" onAction={() => {}}><ZList>
        {apps.map(([i, n, s, st, cls]) => <ZRow key={n} avatar={i} title={n} sub={s} right={<span className={cls} style={{ padding: "7px 14px", fontSize: 13, borderRadius: 999, display: "inline-block" }}>{st}</span>} onClick={() => say(NOT_LIVE)} />)}
      </ZList></ZSection>
      <ZBtn icon={ZI.share} onClick={() => say(NOT_LIVE)}>Share admissions link</ZBtn>
    </S>
  );
}

// ---- CA06 Fees (HPay collection is HOLD: preview only) -----------------------------------------------------------------------------------------
export function CA06({ go, back, say }) {
  return (
    <S id="CA06" title="Fees" onBack={back} right={<span className="zl-muted">Term 2 · 2026–27</span>}>
      <PB />
      <ZCard><div className="zl-feehd"><div><small>Collected</small><div className="zl-fee">₹18,40,000</div></div><div style={{ textAlign: "right" }}><small>Still due</small><b style={{ fontSize: 19 }}>₹4,20,000</b></div></div>
        <ZProgress pct={81} className="" /><p className="zl-muted" style={{ margin: "8px 0 10px" }}>81% of ₹22,60,000 collected</p>
        <ZNote kind="info" icon={<span />}><b style={{ color: "var(--z-cobalt)" }}>Collect via HPay — preview, payments not live</b></ZNote></ZCard>
      <ZSection title="Due this term (23)" action="Visible to you and accounts only" onAction={() => {}}><ZList>
        <ZRow avatar="8B" title="Arjun's family" sub="₹12,500 · due 31 Oct" right={<Btn onClick={() => say("Preview — reminders aren't connected yet")}>Gentle reminder</Btn>} />
        <ZRow avatar="5A" title="Divya's family" sub="₹9,800 · 12 days late" right={<Btn onClick={() => say("Preview — reminders aren't connected yet")}>Gentle reminder</Btn>} />
        <ZRow avatar="2C" title="Karthik's family" sub="₹7,200 · instalment plan" right={<span className="zl-muted" style={{ fontWeight: 700 }}>Reminded</span>} />
      </ZList></ZSection>
      <p className="zl-sub">Reminders go privately to the guardian. Students never see fee status.</p>
      <div className="zl-two2"><ZBtn kind="sec" icon={ZI.download} onClick={() => say(NOT_LIVE)}>Export</ZBtn><ZBtn onClick={() => go("CA07")}>Guardian view</ZBtn></div>
    </S>
  );
}

// ---- CA07 Guardian: School today ---------------------------------------------------------------------------------------------------------------
export function CA07({ back, depth, say }) {
  const [sheet, setSheet] = useState(false);
  return (
    <S id="CA07" kicker="GUARDIAN" title="School today" right={<ZPreview />}>
      <PB />
      <ZCard><div className="rowf" style={{ justifyContent: "space-between" }}><ZRow avatar="A" title="Arjun · Class 8B" sub="Sri Sai High School" tile={false} className="" /><span className="zl-muted">Mon 12 Oct</span></div>
        <div className="grid2" style={{ marginTop: 10 }}>
          <div className="zk-stat" style={{ background: "var(--z-soft)", border: 0, flexDirection: "row", gap: 10, alignItems: "center" }}><span style={{ color: "var(--z-cobalt)" }}>{ZI.check}</span><span className="zk-rt"><b style={{ fontSize: 14.5 }}>Present</b><small>in by 8:52 am</small></span></div>
          <div className="zk-stat" style={{ background: "var(--z-soft)", border: 0, flexDirection: "row", gap: 10, alignItems: "center" }}><span style={{ color: "var(--z-cobalt)" }}>{ZI.book}</span><span className="zk-rt"><b style={{ fontSize: 14.5 }}>Homework 2</b><small>Maths, Science</small></span></div>
        </div></ZCard>
      <ZSection title="From school" action="Only teachers can message you" onAction={() => {}}><ZList>
        <ZRow icon={ZI.bell} title="PTM on Saturday" sub="17 Oct · 10 am–1 pm · Mr. Rao" right={<span className="zl-muted" style={{ fontWeight: 500 }}>Notice</span>} />
        <ZRow avatar="K" title="Ms. Kavitha · Maths" sub="Arjun did well in today's quiz." right={<span className="zl-muted" style={{ fontWeight: 500 }}>11:20</span>} />
      </ZList></ZSection>
      <ZList>
        <ZRow icon={ZI.card} title="Term 2 fee · ₹12,500" sub="Due 31 Oct · preview only" right={<button type="button" className="zk-btn pri" style={{ minHeight: 40, padding: "9px 22px" }} onClick={() => say("Preview — HPay payments aren't live yet. Nothing was charged.")}>Pay</button>} />
        <ZRow icon={ZI.shield} title="Who can contact Arjun" sub="Teachers and classmates only" chev onClick={() => setSheet(true)} />
      </ZList>
      {sheet && <ZSheet title="Who can contact Arjun" sub="Preview of the guardian privacy setting" onClose={() => setSheet(false)}><ZNote kind="shield">Only Arjun's teachers and classmates can message him. Strangers and other schools cannot. This setting isn't editable in the preview.</ZNote><ZBtn onClick={() => setSheet(false)}>Got it</ZBtn></ZSheet>}
      <BackLink back={back} depth={depth} />
    </S>
  );
}

// ---- CA08 Student: My school -------------------------------------------------------------------------------------------------------------------
export function CA08({ back, depth, say }) {
  const [hw, setHw] = useState({});
  return (
    <S id="CA08" kicker="MY SCHOOL · CLASS 8B" title="Hi Arjun" sub="Only your teachers and classmates can message you." right={<ZPreview />}>
      <PB />
      <ZSection title="Today's classes"><ZList>
        {[["9:00", "Maths", "Ms. Kavitha", 1], ["10:00", "Science", "Mr. Naresh"], ["11:15", "Telugu", "Mrs. Padma"]].map(([t, n, s, now]) => <ZRow key={n} tile={false} icon={<span className={`zl-time${now ? " now" : ""}`} style={{ width: 52, fontSize: 14 }}>{t}</span>} title={n} sub={s} right={now ? <ZPill>Now</ZPill> : null} />)}
      </ZList></ZSection>
      <ZSection title="Homework" action="2 to do" onAction={() => {}}><ZCard pad={false}>
        {[["Maths · Exercise 4.2", "Tomorrow"], ["Science · Plant cell diagram", "Thu"]].map(([t, d], i) => <div key={t} className="zl-hw"><ZCheck checked={!!hw[i]} onChange={(v) => setHw((h) => ({ ...h, [i]: v }))}>{t}</ZCheck><span className="zl-muted">{d}</span></div>)}
      </ZCard></ZSection>
      <div className="zl-two2" style={{ gridTemplateColumns: "1.1fr 1fr" }}><ZBtn onClick={() => say(NOT_LIVE)}>Practice quiz</ZBtn><ZBtn kind="sec" onClick={() => say(NOT_LIVE)}>Ask a teacher</ZBtn></div>
      <BackLink back={back} depth={depth} />
    </S>
  );
}

// ---- CA09 Onboard school -----------------------------------------------------------------------------------------------------------------------
export function CA09({ back, say }) {
  const steps = [["School profile", "Done", "", "done"], ["Add staff — bulk upload", "Now", "", "cur"], ["Add students — bulk activation", "", "", ""], ["School web address", "Optional", "sri-sai.howdi.in or your own domain", ""], ["Go live", "", "", ""]];
  return (
    <S id="CA09" title="Set up your school" onBack={back} right={<span className="zl-muted">Step 2 of 5</span>}>
      <PB />
      <ZList className="zl-steplist">{steps.map(([t, r, sub, st], i) => <ZRow key={t} tile={false} icon={<span className={`zl-n ${st}`}>{st === "done" ? ZI.check : i + 1}</span>} title={<span style={{ fontWeight: st === "cur" ? 800 : 600 }}>{t}</span>} sub={sub} right={r ? <span style={{ color: st === "cur" ? "var(--z-cobalt)" : "var(--z-muted)", fontWeight: st ? 800 : 500, fontSize: 13 }}>{r}</span> : null} />)}</ZList>
      <ZCard><div className="rowf" style={{ justifyContent: "space-between", alignItems: "flex-start" }}><span className="zk-rt"><b style={{ fontSize: 17 }}>Upload staff list</b><small>CSV · name, role, subject, email</small></span><Btn onClick={() => say("Preview — template download isn't connected yet")}>{ZI.download} Template</Btn></div>
        <div className="zl-file" style={{ margin: "12px 0" }}><span className="ic">{ZI.doc}</span><span className="zk-rt" style={{ flex: 1 }}><b>sample-staff.csv</b><small>48 rows read (sample)</small></span><button type="button" className="zk-link" style={{ fontWeight: 800 }} onClick={() => say(NOT_LIVE)}>Replace</button></div>
        <div className="zl-nums"><div><b>46</b><small>ready to invite</small></div><div><b>2</b><small>need a fix</small></div><div><b>6</b><small>roles found</small></div></div></ZCard>
      <ZBtn onClick={() => say("Preview — no invitations were sent.")}>Invite 46 staff · next: students</ZBtn>
    </S>
  );
}

// ---- CAD1 Desktop console ----------------------------------------------------------------------------------------------------------------------
export function CAD1({ go, back, say }) {
  const cls = [["6A", "Ms. Lavanya", "38 / 40", 95], ["6B", "Mr. Srinivas", "36 / 40", 90], ["7A", "Ms. Swapna", "41 / 42", 98], ["7B", "Mr. Naresh", "35 / 41", 85, 1], ["8A", "Mrs. Padma", "40 / 42", 95], ["8B", "Ms. Kavitha", "39 / 42", 93], ["9A", "Mr. Rajesh", "37 / 38", 97], ["10A", "Ms. Anitha", "44 / 45", 98]];
  return (
    <S id="CAD1" wide bare title="Good morning, Mr. Rao" className="zl-cad1">
      {/* R3 V2/V3 — page-local head: eyebrow + greeting; actions wrap under the title below 700px. In-page school switcher + console search
          (≥1024px) stand in for the proof's desktop sidebar/top bar, which is proof exception PX-01 (the global shell and six-item dock stay). */}
      <div className="zl-chead">
        <div className="t"><button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><div><span className="zk-kick">INSTITUTION CONSOLE · MON 12 OCT</span><h1>Good morning, Mr. Rao</h1></div></div>
        <div className="tools" aria-label="Console tools (preview)"><button type="button" className="zl-switch" onClick={() => say(NOT_LIVE)}>Sri Sai High School {ZI.down}</button><label className="zl-csearch">{ZI.search}<input placeholder="Search students, staff, classes" aria-label="Search students, staff, classes (preview)" onKeyDown={(e) => { if (e.key === "Enter") say(NOT_LIVE); }} /></label></div>
        <div className="acts"><ZPreview /><ZBtn kind="sec" full={false} style={{ minHeight: 44 }} onClick={() => go("CA05")}>Admissions</ZBtn><ZBtn full={false} style={{ minHeight: 44 }} onClick={() => say(NOT_LIVE)}>Send notice</ZBtn></div>
      </div>
      <PB />
      <div className="zl-d4">{[["Attendance today", "94%", "310 of 330 students"], ["Fees collected", "₹18,40,000", "81% of term 2 · 23 due"], ["Admissions 2027–28", "37", "12 new · 5 interviews"], ["Staff present", "46 / 48", "1 on leave · 1 late"]].map(([a, b, c]) => <div key={a} className="zk-stat" style={{ padding: 16 }}><small style={{ fontSize: 13 }}>{a}</small><b>{b}</b><small>{c}</small></div>)}</div>
      <div className="zl-dcols">
        <ZCard><div className="rowf" style={{ justifyContent: "space-between", marginBottom: 6 }}><b style={{ fontSize: 17 }}>Attendance by class</b><span className="zl-muted">Updated 9:40 am</span></div>
          <div className="zl-tblwrap" role="region" aria-label="Attendance by class table" tabIndex={0}><table className="zl-tbl"><thead><tr><th>Class</th><th>Class teacher</th><th>Present</th><th>Attendance</th><th /></tr></thead><tbody>
            {cls.map(([c, t, p, pc, chk]) => <tr key={c}><td><b>{c}</b></td><td>{t}</td><td>{p}</td><td><span className="bar"><ZProgress pct={pc} /><span>{pc}%</span></span></td><td>{chk ? <button type="button" onClick={() => say(NOT_LIVE)}>Check in</button> : null}</td></tr>)}
          </tbody></table></div></ZCard>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <ZCard><div className="rowf" style={{ justifyContent: "space-between", marginBottom: 6 }}><b style={{ fontSize: 17 }}>Notices</b><button type="button" className="zk-link" onClick={() => say(NOT_LIVE)}>All notices</button></div>
            <ZRow icon={ZI.bell} title="PTM on Saturday, 17 Oct" sub="All guardians · sent 8:30 am" right={<span className="zl-muted" style={{ fontWeight: 500 }}>Sent</span>} className="" />
            <ZRow icon={ZI.calendar} title="Dussehra holidays" sub="20–24 Oct · draft" right={<button type="button" className="zk-btn pri" style={{ minHeight: 36, padding: "6px 18px", fontSize: 13.5 }} onClick={() => say(NOT_LIVE)}>Send</button>} className="" /></ZCard>
          <ZCard><div className="rowf" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 17 }}>Approvals</b><span className="zl-muted">2 waiting</span></div>
            {[["Leave — Ms. Kavitha", "Fri 16 Oct · 1 day · Maths cover set"], ["Field trip — Class 8", "Kakatiya Fort · Sat 24 Oct · 42 students"]].map(([t, s]) => <div key={t} className="zl-apv"><b>{t}</b><small className="zl-muted">{s}</small><div className="zl-two2"><ZBtn kind="sec" onClick={() => say(NOT_LIVE)}>Decline</ZBtn><ZBtn onClick={() => say("Preview — nothing was approved.")}>Approve</ZBtn></div></div>)}</ZCard>
        </div>
      </div>
    </S>
  );
}
