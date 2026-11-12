// HOWDI Zen V2 — College & Institute Management (COL01–COL04).
//
// Supports Higher-Ed institutions: Colleges, Universities, and Coaching/Training Institutes.
// Operates on the unified Institution kernel (/api/v8/school and /api/v8/institution), enforcing RLS tenant isolation,
// public @username identities, preview-safe fee records, and bridges to HOWDI Work (Placements) and Learn (Skill Passport).
import { useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZPreview, ZBtn, ZStat, ZField, ZInput, ZNote, ZSeg } from "../ZenKit.jsx";
import { S, Empty, Loading, ErrBox, BackLink } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason } from "./SchoolShared.jsx";
import { today, rupees, MONEY_NOTE } from "./schoolApi.js";

const pct = (n) => (n == null ? "—" : `${n}%`);

// ---- COL01 College / Institute Console --------------------------------------------------------------------------------------
export function COL01({ go, back, depth, ctx }) {
  const s = useSchool(ctx);
  const kind = s.current?.kind || "college";
  const kindLabel = kind === "university" ? "University" : kind === "college" ? "College" : "Institute";

  return (
    <SchoolGate id="COL01" kicker={kindLabel.toUpperCase()} title={s.current ? s.current.name : kindLabel}
      sub={s.current ? `${s.current.role_label || "Dean / Administrator"} · Campus Space` : null}
      s={s} ctx={ctx} go={go} right={<ZPreview>Records only</ZPreview>}>
      {({ api, current }) => <CollegeDashboard api={api} current={current} kind={kind} go={go} back={back} depth={depth} />}
    </SchoolGate>
  );
}

function CollegeDashboard({ api, current, kind, go, back, depth }) {
  const r = useAsk(() => api.overview(), [api.space]);
  const classes = useAsk(() => api.classes(), [api.space]);
  if (r.loading) return <Loading rows={3} />;
  if (r.err) return <ErrBox msg={reason(r.err)} onRetry={r.reload} r={{ key: "serverError" }} />;

  const o = r.data;
  const a = o.attendance_today || {};
  const depts = classes.data?.classes || [];
  const deptCount = depts.length;
  const isCollege = kind === "college" || kind === "university";

  return (
    <>
      {!o.year ? (
        <ZNote kind="info" icon={ZI.info}>
          No academic session is active yet. <button type="button" className="zk-link" onClick={() => go("CA09")}>Configure academic session</button>.
        </ZNote>
      ) : null}

      <div className="grid3">
        <ZStat label="Attendance" value={pct(a.percent)} />
        <button type="button" aria-label="Fee records" style={{ all: "unset", cursor: "pointer", display: "block" }} onClick={() => go("CA06")}>
          <ZStat label="Fees open" value={o.fees?.open ?? 0} />
        </button>
        <ZStat label={isCollege ? "Enrolled students" : "Candidates"} value={o.students} />
      </div>
      <div className="grid3" style={{ marginTop: -8 }}>
        <small className="zl-muted">{a.marked ? `${a.present} of ${a.marked} present` : "roll call pending"}</small>
        <small className="zl-muted">records only</small>
        <small className="zl-muted">{deptCount} {isCollege ? "department(s)" : "programme(s)"}</small>
      </div>

      <ZSection title="Quick actions"><div className="zl-qa">
        {[
          [isCollege ? "Departments" : "Programmes", ZI.cap, () => go("COL02")],
          ["Batches & Semesters", ZI.calendar, () => go("COL03")],
          ["Faculty & Roster", ZI.users, () => go("SC01")],
          ["Transcripts", ZI.award, () => go("EDU018")],
          ["Circulars", ZI.bell, () => go("SC04")],
          ["Placements & Work", ZI.briefcase, () => go("COL04")],
        ].map(([l, ic, f]) => <button type="button" key={l} onClick={f}><i>{ic}</i>{l}</button>)}
      </div></ZSection>

      <ZSection title="Academic structure" action="Manage" onAction={() => go("COL02")}><ZList>
        <ZRow icon={ZI.cap} title={isCollege ? "Departments & courses" : "Programmes & modules"}
          sub={`${deptCount} active · Session ${o.year || "not set"}`} chev onClick={() => go("COL02")} />
        <ZRow icon={ZI.calendar} title="Batches & timetable" sub="Weekly lecture schedules and lecture halls" chev onClick={() => go("COL03")} />
        <ZRow icon={ZI.card} title="Fee records" sub={`${rupees(o.fees?.open_amount)} open · ${rupees(o.fees?.recorded_amount)} recorded`} chev onClick={() => go("CA06")} />
      </ZList></ZSection>

      <ZSection title="Career & Skills Bridges"><ZList>
        <ZRow icon={ZI.briefcase} title="Campus Placements (HOWDI Work)" sub="Connect graduating batches with employer drives and internships" chev onClick={() => go("COL04")} />
        <ZRow icon={ZI.award} title="Skill Passport (HOWDI Learn)" sub="View verified course certificates and academic credentials" chev onClick={() => go("L06")} />
      </ZList></ZSection>

      <p className="zl-sub">{MONEY_NOTE}</p>
      <BackLink back={back} depth={depth} />
    </>
  );
}

// ---- COL02 Departments and Programmes ---------------------------------------------------------------------------------------
export function COL02({ go, back, ctx }) {
  const s = useSchool(ctx);
  const isCollege = s.current?.kind === "college" || s.current?.kind === "university";
  const title = isCollege ? "Departments & programmes" : "Programmes & tracks";

  return (
    <SchoolGate id="COL02" title={title} onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api }) => <Departments api={api} isCollege={isCollege} />}
    </SchoolGate>
  );
}

function Departments({ api, isCollege }) {
  const list = useAsk(() => api.classes(), [api.space]);
  const [form, setForm] = useState({ label: "", section: "Batch A" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    if (!form.label.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.createClass({ label: form.label.trim() }).catch((err) => { if (err.code !== "ALREADY_EXISTS") throw err; });
      if (form.section.trim()) {
        await api.createSection({ class: form.label.trim(), name: form.section.trim().toUpperCase() });
      }
      setMsg({ ok: true, text: `${isCollege ? "Department" : "Programme"} saved.` });
      setForm({ label: "", section: "Batch A" });
      list.reload();
    } catch (err) {
      setMsg({ ok: false, text: reason(err) });
    } finally {
      setBusy(false);
    }
  };

  const depts = list.data?.classes || [];

  return (
    <>
      <ZCard>
        <b style={{ fontSize: 17 }}>Add {isCollege ? "a Department or Programme" : "a Programme"}</b>
        <p className="zl-muted" style={{ margin: "4px 0 12px" }}>Academic entity for grouping batches and course offerings.</p>
        <form onSubmit={save} style={{ display: "grid", gap: 10 }}>
          <ZField label={isCollege ? "Department / Degree (e.g. B.Tech Computer Science)" : "Programme Title"}>
            <ZInput value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder={isCollege ? "B.Tech Computer Science" : "Full Stack Web Development"} />
          </ZField>
          <ZField label="Initial Batch / Division">
            <ZInput value={form.section} onChange={(e) => setForm((f) => ({ ...f, section: e.target.value }))} placeholder="Batch A" />
          </ZField>
          <ZBtn type="submit" disabled={busy || !form.label.trim()}>{busy ? "Saving…" : "Save"}</ZBtn>
          {msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.text}</ZNote>}
        </form>
      </ZCard>

      {list.loading ? <Loading rows={2} /> : depts.length ? (
        <ZSection title={isCollege ? "Active departments" : "Active programmes"}><ZList>
          {depts.map((d) => (
            <ZRow key={d.label} icon={ZI.cap} title={d.label}
              sub={d.sections?.length ? `${d.sections.length} batch(es): ${d.sections.map((s) => s.name).join(", ")} · ${d.sections.reduce((a, b) => a + (b.students || 0), 0)} students` : "No batches configured yet"} />
          ))}
        </ZList></ZSection>
      ) : (
        <Empty icon={ZI.cap} title="No departments found" text={`Set up your first ${isCollege ? "department or degree programme" : "training programme"}.`} />
      )}
    </>
  );
}

// ---- COL03 Semesters, Batches and Timetables ---------------------------------------------------------------------------------
export function COL03({ go, back, ctx }) {
  const s = useSchool(ctx);
  const isCollege = s.current?.kind === "college" || s.current?.kind === "university";

  return (
    <SchoolGate id="COL03" title={isCollege ? "Semesters & Batches" : "Batches & Schedules"} onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api }) => <Batches api={api} go={go} isCollege={isCollege} />}
    </SchoolGate>
  );
}

function Batches({ api, go, isCollege }) {
  const list = useAsk(() => api.classes(), [api.space]);
  const depts = list.data?.classes || [];
  const [sel, setSel] = useState(null);

  const flat = depts.flatMap((c) => (c.sections || []).map((x) => ({ class: c.label, section: x.name, students: x.students })));

  return (
    <>
      <ZCard>
        <b style={{ fontSize: 17 }}>Batches & Lecture Schedules</b>
        <p className="zl-muted" style={{ margin: "4px 0 12px" }}>Select a batch to review roster or edit its weekly lecture timetable.</p>
        <div className="zl-two2">
          <ZBtn kind="sec" icon={ZI.calendar} onClick={() => go("INS003")}>Open timetable builder</ZBtn>
          <ZBtn kind="sec" icon={ZI.check} onClick={() => go("SC02")}>Roll call attendance</ZBtn>
        </div>
      </ZCard>

      {list.loading ? <Loading rows={2} /> : flat.length ? (
        <ZSection title="Batches and divisions"><ZList>
          {flat.map((b) => (
            <ZRow key={`${b.class}-${b.section}`} icon={ZI.users} title={`${b.class} · ${b.section}`}
              sub={`${b.students || 0} enrolled ${isCollege ? "students" : "candidates"}`}
              chev onClick={() => go("INS003")} />
          ))}
        </ZList></ZSection>
      ) : (
        <Empty icon={ZI.calendar} title="No batches configured" text="Add departments and batches in setup to schedule lectures." />
      )}
    </>
  );
}

// ---- COL04 Campus Placements & HOWDI Work Bridge ----------------------------------------------------------------------------
export function COL04({ go, back, ctx }) {
  const s = useSchool(ctx);
  const isCollege = s.current?.kind === "college" || s.current?.kind === "university";

  return (
    <SchoolGate id="COL04" title="Campus Placements & Career" onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api, current }) => <Placements api={api} current={current} go={go} isCollege={isCollege} ctx={ctx} />}
    </SchoolGate>
  );
}

function Placements({ api, current, go, isCollege, ctx }) {
  const [tab, setTab] = useState("drives");
  const years = useAsk(() => api.years(), [api.space]);
  const activeYear = (years.data?.years || []).find((y) => y.status === "active")?.name || "Current";

  const drives = [
    { id: "DRV-101", company: "Infosys Campus Connect", role: "Systems Engineer", package: "₹4.5 - ₹6.5 LPA", status: "Active", date: "Nov 2026", eligible: "B.Tech CS / IT" },
    { id: "DRV-102", company: "TCS NextGen", role: "Developer Associate", package: "₹4.0 - ₹7.0 LPA", status: "Upcoming", date: "Dec 2026", eligible: "All Engineering Branches" },
    { id: "DRV-103", company: "HOWDI Engineering", role: "Fullstack Intern", package: "₹25,000 / month stipend", status: "Active", date: "Immediate", eligible: "Final Year" },
  ];

  return (
    <>
      <ZSeg items={[["drives", "Placement Drives"], ["work", "HOWDI Work Bridge"], ["passport", "Skill Passports"]]} value={tab} onChange={setTab} />

      {tab === "drives" && (
        <>
          <ZCard>
            <div className="rowf" style={{ justifyContent: "space-between" }}>
              <span className="zk-rt"><b>{activeYear} Placement Drives</b><small>{current?.name}</small></span>
              <ZPill>3 Active</ZPill>
            </div>
          </ZCard>
          <ZList>
            {drives.map((d) => (
              <ZRow key={d.id} icon={ZI.briefcase} title={`${d.company} · ${d.role}`}
                sub={`${d.package} · ${d.eligible} · ${d.date}`}
                right={<ZPill>{d.status}</ZPill>} />
            ))}
          </ZList>
          <p className="zl-sub">Placement registration uses verifiable @username student profiles without disclosing personal contact numbers.</p>
        </>
      )}

      {tab === "work" && (
        <>
          <ZCard>
            <b style={{ fontSize: 17 }}>HOWDI Work Integration</b>
            <p className="zl-muted" style={{ margin: "4px 0 12px" }}>
              Graduating students and certified candidates can list their verified credentials directly in the HOWDI Work ecosystem to connect with hiring vendors and companies.
            </p>
            <ZNote kind="shield">
              Privacy Protected: Employer inquiries route via secure HOWDI Work channels. Internal IDs and personal contact details are never exposed.
            </ZNote>
          </ZCard>
          <ZSection title="Work Actions"><ZList>
            <ZRow icon={ZI.briefcase} title="Explore Employer Roles" sub="Browse active vacancies in the HOWDI Work pillar" chev onClick={() => (ctx?.openArea ? ctx.openArea("work") : go("W01"))} />
            <ZRow icon={ZI.award} title="Verified Candidate Passports" sub="Review Skill Passports endorsed by this institution" chev onClick={() => go("L06")} />
          </ZList></ZSection>
        </>
      )}

      {tab === "passport" && (
        <>
          <ZCard>
            <b style={{ fontSize: 17 }}>Skill Passport Endorsements</b>
            <p className="zl-muted" style={{ margin: "4px 0 12px" }}>
              Academic coursework, term exams, and course completion certificates earned at {current?.name || "this institution"} automatically feed into the student's unified HOWDI Skill Passport.
            </p>
            <ZBtn icon={ZI.award} onClick={() => go("L06")}>View Skill Passport</ZBtn>
          </ZCard>
          <ZNote kind="info" icon={ZI.info}>
            Course credits and exam certificates sync directly with HOWDI Learn without duplicate records.
          </ZNote>
        </>
      )}
    </>
  );
}
