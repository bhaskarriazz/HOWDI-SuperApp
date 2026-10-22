// Campus (student + faculty) screens CA01–CA03, the Learn/Campus hub and L09 Live class.
// No campus / live-class backend exists yet: every screen is a clearly labelled local preview with sample data.
import { useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZPreview, ZPreviewBanner, ZBtn, ZHero, ZSeg, ZSearch, ZToggle, ZAvatar, ZProgress, ZNote } from "../ZenKit.jsx";
import { S, NOT_LIVE, BackLink } from "./shared.jsx";

// ---- CAHUB (entry point to the preview campus + school screens; not in the proofs) ------------------------------------------------------------
export function CAHUB({ go, back }) {
  return (
    <S id="CAHUB" title="Campus & school" sub="Preview screens" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Preview — campus and school tools aren't connected yet. Everything here is sample data; nothing is saved or sent.</ZPreviewBanner>
      <ZSection title="Student"><ZList>
        <ZRow icon={ZI.calendar} title="Campus today" sub="Timetable, assignment, exam mode" chev onClick={() => go("CA01")} />
        <ZRow icon={ZI.book} title="My school (student)" sub="Today's classes and homework" chev onClick={() => go("CA08")} />
      </ZList></ZSection>
      <ZSection title="Faculty"><ZList><ZRow icon={ZI.qr} title="Take attendance" sub="Live QR and roster fallback" chev onClick={() => go("CA03")} /></ZList></ZSection>
      <ZSection title="Guardian"><ZList><ZRow icon={ZI.users} title="School today" sub="Attendance, notices, fees" chev onClick={() => go("CA07")} /></ZList></ZSection>
      <ZSection title="School"><ZList>
        <ZRow icon={ZI.cap} title="School console" sub="Approvals, notices, quick actions" chev onClick={() => go("CA04")} />
        <ZRow icon={ZI.globe} title="Desktop console" sub="Wide-screen view" chev onClick={() => go("CAD1")} />
        <ZRow icon={ZI.settings} title="Set up your school" sub="Staff and student bulk upload" chev onClick={() => go("CA09")} />
      </ZList></ZSection>
      <ZSection title="More school screens"><ZList><ZRow icon={ZI.cap} title="New proposals" sub="Years, classes, subjects, student records and more" chev onClick={() => go("SCX00")} /></ZList></ZSection>
    </S>
  );
}

// ---- L09 Live class ---------------------------------------------------------------------------------------------------------------------------
export function L09({ back, say }) {
  return (
    <S id="L09" title="Live class" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Preview — live classes aren't connected yet. Sample class and questions.</ZPreviewBanner>
      <div className="zl-video" role="img" aria-label="Live video preview" style={{ aspectRatio: "2.3/1" }}><span className="tag"><i />LIVE</span><span className="cap" style={{ justifyContent: "center", bottom: "auto" }}>[Live video — teacher's hands]</span></div>
      <ZRow avatar="S" title="Crochet doubts" sub={<>Sample teacher · <b style={{ color: "var(--z-cobalt)" }}>Live now</b></>} tile={false} />
      <ZCard pad={false}><div style={{ padding: "14px 14px 4px", display: "flex", justifyContent: "space-between" }}><b>Questions</b><span className="zl-muted">3 asked</span></div>
        <div className="zk-list" style={{ border: 0 }}>
          {[["A", "Asha", "My last round goes loose. Why?"], ["L", "Lakshmi", "Which yarn for a summer bag?"], ["M", "Meena", "Can I use a 3.5 mm hook?"]].map(([i, n, q]) => <ZRow key={n} avatar={i} title={<span style={{ fontWeight: 500 }}><b>{n}</b> — {q}</span>} />)}
        </div></ZCard>
      <ZBtn icon={ZI.hand} onClick={() => say(NOT_LIVE)}>Raise hand</ZBtn>
      <p className="zl-muted rowf" style={{ gap: 8 }}>{ZI.lock} Members only — just this class sees questions</p>
    </S>
  );
}

// ---- CA01 Campus today -------------------------------------------------------------------------------------------------------------------------
export function CA01({ go, back, depth, ctx, say }) {
  const [tab, setTab] = useState("today");
  const rows = [["9:00", "AM", "Data Structures", "Lecture · Room A-204 · Dr. Prasad", "Now", 1], ["11:00", "AM", "DBMS Lab", "Lab 3 · till 1:00 pm · Batch B2", "2 hrs"], ["2:30", "PM", "Discrete Maths", "Tutorial · Room B-110", "1 hr"]];
  return (
    <S id="CA01" kicker="CAMPUS" title="Today" sub="Sample student · sample college" right={<button type="button" className="zl-rbtn rowf" style={{ gap: 8, padding: "11px 14px", borderRadius: 14 }} onClick={() => say(NOT_LIVE)}>{ZI.qr}<b>Campus ID</b></button>}>
      <ZPreviewBanner>Preview — campus isn't connected yet. Timetable and assignment below are sample data.</ZPreviewBanner>
      <ZSeg items={[["today", "Today"], ["acad", "Academics"], ["career", "Career"], ["life", "Campus life"]]} value={tab} onChange={setTab} />
      {tab === "today" ? <>
        <ZSection title="Timetable" action="Mon, 12 Oct" onAction={() => say(NOT_LIVE)}><ZList>
          {rows.map(([t, ap, n, s, r, now]) => <ZRow key={n} tile={false} icon={<span className={`zl-time${now ? " now" : ""}`}>{t}<small>{ap}</small></span>} title={n} sub={s} right={now ? <ZPill>Now</ZPill> : <span style={{ color: "var(--z-muted)", fontWeight: 500 }}>{r}</span>} />)}
        </ZList></ZSection>
        <ZHero kick="ASSIGNMENT · DUE TOMORROW, 11:59 PM" title="DS Assignment 3 — Linked lists" sub="Dr. Prasad · submit as PDF or code" action="Submit" onAction={() => say(NOT_LIVE)} />
        <ZRow className="zk-card" icon={ZI.clock} title="Exam Mode" sub="Mid-sems from 19 Oct · quiet the noise" chev onClick={() => go("CA02")} />
      </> : <ZCard className="zl-empty"><b>{tab === "career" ? "Career" : tab === "acad" ? "Academics" : "Campus life"}</b><p>Preview — this tab isn't built yet.</p>{tab === "career" && <ZBtn kind="sec" full={false} onClick={() => ctx.openArea("work")}>Open Work</ZBtn>}</ZCard>}
      <BackLink back={back} depth={depth} />
    </S>
  );
}

// ---- CA02 Exam mode ----------------------------------------------------------------------------------------------------------------------------
export function CA02({ back, say }) {
  const [q, setQ] = useState("");
  const notes = [["Unit 3 — Trees and traversals", "Dr. Prasad · PDF · 14 pages"], ["Hashing — quick summary", "Dr. Prasad · PDF · 2 pages"], ["Mid-sem paper, 2025", "CSE department · with solutions"]].filter(([t]) => t.toLowerCase().includes(q.toLowerCase()));
  return (
    <S id="CA02" title="Exam Mode" onBack={back} right={<button type="button" className="zk-link" onClick={back}>Exit exam mode</button>}>
      <ZPreviewBanner>Preview — exam mode doesn't pause real notifications yet. Sample exam and notes.</ZPreviewBanner>
      <ZNote kind="info" icon={ZI.clock}><span><b style={{ fontSize: 14.5 }}>Notifications paused until 6 pm</b><br />Faculty notices still reach you.</span></ZNote>
      <ZHero kick="NEXT EXAM" title="Data Structures — Mid-sem" className="zl-hero-sm" sub="Mon 19 Oct · 10:00 am · Hall 2"><div className="zl-count">{[["06", "days"], ["21", "hours"], ["40", "minutes"]].map(([v, l]) => <div key={l}><b>{v}</b><small>{l}</small></div>)}</div></ZHero>
      <ZSection title="Notes Finder" action="Shared by faculty" onAction={() => {}}>
        <ZSearch value={q} onChange={setQ} placeholder="Search notes, e.g. AVL trees" />
        {notes.length ? <ZList>{notes.map(([t, s]) => <ZRow key={t} icon={ZI.doc} title={t} sub={s} chev onClick={() => say(NOT_LIVE)} />)}</ZList> : <ZCard><p className="zl-muted">No notes match “{q}”.</p></ZCard>}
      </ZSection>
      <ZBtn onClick={() => say(NOT_LIVE)}>Start practice quiz · 15 questions</ZBtn>
    </S>
  );
}

// ---- CA03 Attendance (faculty) -----------------------------------------------------------------------------------------------------------------
export function CA03({ back, say }) {
  const [roster, setRoster] = useState(true); const [m, setM] = useState({ 0: "p", 2: "a" });
  const people = [["SK", "Sai Kumar", "21CS2041"], ["NR", "Navya Reddy", "21CS2047"], ["AK", "Arif Khan", "21CS2052"]];
  return (
    <S id="CA03" title="Attendance" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Preview — attendance isn't connected yet. Sample class and students.</ZPreviewBanner>
      <ZCard><b style={{ fontSize: 17 }}>CSE-B · Data Structures</b><p className="zl-muted">Mon 12 Oct · 9:00 am · Room A-204</p>
        <div className="zl-qr-live"><div className="box"><span aria-hidden="true">{ZI.qr}</span>[QR — live]</div>
          <div className="cnt"><small>Live count</small><b>38 / 64</b><span style={{ fontSize: 15 }}>present</span><ZProgress pct={59} /><small>QR changes every 15 s, so it works only in this room.</small></div></div></ZCard>
      <ZCard><div className="rowf" style={{ justifyContent: "space-between" }}><span className="zk-rt"><b>Roster fallback</b><small>Mark students without a phone by hand</small></span><ZToggle on={roster} onChange={setRoster} label="Roster fallback" /></div>
        {roster && <div style={{ marginTop: 10 }}>{people.map(([i, n, id], k) => <div key={id} className="zl-rrow"><ZAvatar name={i} size={40} /><span className="zk-rt"><b>{n}</b><small>{id}</small></span>
          <div className="zl-pa"><button type="button" className={m[k] === "p" ? "on" : ""} aria-pressed={m[k] === "p"} onClick={() => setM((x) => ({ ...x, [k]: "p" }))}>Present</button><button type="button" className={m[k] === "a" ? "on abs" : ""} aria-pressed={m[k] === "a"} onClick={() => setM((x) => ({ ...x, [k]: "a" }))}>Absent</button></div></div>)}</div>}
      </ZCard>
      <ZBtn onClick={() => say("Preview — not connected yet. Attendance was not saved.")}>Close attendance</ZBtn>
    </S>
  );
}
