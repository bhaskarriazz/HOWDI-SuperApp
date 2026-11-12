// Learn/Campus hub (CAHUB) and L09 Live class. L09 is still a clearly labelled local preview: no real-time session contract exists. CA01–CA03 now live in SchoolScreens.jsx on the School records.
import { useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZPreview, ZPreviewBanner, ZBtn, ZHero, ZSeg, ZSearch, ZToggle, ZAvatar, ZProgress, ZNote } from "../ZenKit.jsx";
import { S, NOT_LIVE, BackLink } from "./shared.jsx";

// ---- CAHUB (entry point to the preview campus + school screens; not in the proofs) ------------------------------------------------------------
export function CAHUB({ go, back }) {
  return (
    <S id="CAHUB" title="Campus & school" sub="School and campus" onBack={back}>
      <ZNote kind="info" icon={ZI.info}><span>These screens read your school's real records. Live classes (L09) are still a preview.</span></ZNote>
      <ZSection title="Student"><ZList>
        <ZRow icon={ZI.calendar} title="Campus today" sub="Timetable, homework, notes" chev onClick={() => go("CA01")} />
        <ZRow icon={ZI.book} title="My school (student)" sub="Today's classes and homework" chev onClick={() => go("CA08")} />
      </ZList></ZSection>
      <ZSection title="Faculty"><ZList><ZRow icon={ZI.qr} title="Teaching tools" sub="Attendance, homework, notes, timetable" chev onClick={() => go("CA03")} /></ZList></ZSection>
      <ZSection title="Guardian"><ZList><ZRow icon={ZI.users} title="School today" sub="Attendance, notices, fees" chev onClick={() => go("CA07")} /></ZList></ZSection>
      <ZSection title="School & K-12"><ZList>
        <ZRow icon={ZI.cap} title="School console" sub="Approvals, notices, quick actions" chev onClick={() => go("CA04")} />
        <ZRow icon={ZI.globe} title="Desktop console" sub="Wide-screen view" chev onClick={() => go("CAD1")} />
        <ZRow icon={ZI.settings} title="Set up your school" sub="Staff and student bulk upload" chev onClick={() => go("CA09")} />
      </ZList></ZSection>
      <ZSection title="College & Higher Education"><ZList>
        <ZRow icon={ZI.cap} title="College & Institute console" sub="Departments, semesters, faculty & placements" chev onClick={() => go("COL01")} />
        <ZRow icon={ZI.layers || ZI.cap} title="Departments & programmes" sub="Academic divisions & degrees" chev onClick={() => go("COL02")} />
        <ZRow icon={ZI.calendar} title="Batches & lecture schedules" sub="Lecture hall timetable & divisions" chev onClick={() => go("COL03")} />
        <ZRow icon={ZI.briefcase} title="Campus placements (HOWDI Work)" sub="Recruitment drives & verified profiles" chev onClick={() => go("COL04")} />
      </ZList></ZSection>
      <ZSection title="More institution screens"><ZList><ZRow icon={ZI.cap} title="New proposals" sub="Years, classes, subjects, student records and more" chev onClick={() => go("SCX00")} /></ZList></ZSection>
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

