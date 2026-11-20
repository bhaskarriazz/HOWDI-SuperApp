// HOWDI Zen V2 — College & Institute Management (COL01–COL04).
//
// Supports Higher-Ed institutions: Colleges, Universities, and Coaching/Training Institutes.
// Operates on the unified Institution kernel (/api/v8/school and /api/v8/institution), enforcing RLS tenant isolation,
// public @username identities, preview-safe fee records, and bridges to HOWDI Work (Placements) and Learn (Skill Passport).
import { useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZPreview, ZBtn, ZStat, ZField, ZInput, ZNote, ZSeg } from "../ZenKit.jsx";
import { Empty, Loading, BackLink } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason } from "./SchoolShared.jsx";
import { rupees, MONEY_NOTE } from "./schoolApi.js";

const pct = (n) => (n == null ? "—" : `${n}%`);
const RecordsError = ({ error, onRetry }) => <><ZNote kind="err" icon={ZI.alert}>{reason(error)}</ZNote><ZBtn kind="sec" onClick={onRetry}>Try again</ZBtn></>;

// ---- COL01 College / Institute Console --------------------------------------------------------------------------------------
export function COL01({ go, back, depth, ctx }) {
  const s = useSchool(ctx);
  const kind = s.current?.kind || "college";
  const kindLabel = kind === "university" ? "University" : kind === "college" ? "College" : "Institute";

  return (
    <SchoolGate id="COL01" kicker={kindLabel.toUpperCase()} title={s.current ? s.current.name : kindLabel}
      sub={s.current ? `${s.current.role_label || "Dean / Administrator"} · Campus Space` : null}
      s={s} ctx={ctx} go={go} right={<ZPreview>Records only</ZPreview>}>
      {({ api, current }) => <CollegeDashboard key={api.space} api={api} current={current} kind={kind} go={go} back={back} depth={depth} />}
    </SchoolGate>
  );
}

function CollegeDashboard({ api, current, kind, go, back, depth }) {
  const r = useAsk(() => api.overview(), [api.space]);
  const classes = useAsk(() => api.classes(), [api.space]);
  if (r.loading) return <Loading rows={3} />;
  if (r.err) return <RecordsError error={r.err} onRetry={r.reload} />;

  const o = r.data;
  const a = o.attendance_today || {};
  const depts = classes.data?.classes || [];
  const deptCount = classes.loading || classes.err ? null : depts.length;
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
        <small className="zl-muted">{deptCount ?? "—"} {isCollege ? "department(s)" : "programme(s)"}</small>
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
          sub={`${deptCount == null ? "Records not loaded" : `${deptCount} configured`} · Session ${o.year || "not set"}`} chev onClick={() => go("COL02")} />
        <ZRow icon={ZI.calendar} title="Batches & timetable" sub="Weekly lecture schedules and lecture halls" chev onClick={() => go("COL03")} />
        <ZRow icon={ZI.card} title="Fee records" sub={`${rupees(o.fees?.open_amount)} open · ${rupees(o.fees?.recorded_amount)} recorded`} chev onClick={() => go("CA06")} />
      </ZList></ZSection>
      {classes.err && <RecordsError error={classes.err} onRetry={classes.reload} />}

      <ZSection title="Career & Skills Bridges"><ZList>
        <ZRow icon={ZI.briefcase} title="Campus Placements (HOWDI Work)" sub="Campus placement availability and Work services" chev onClick={() => go("COL04")} />
        <ZRow icon={ZI.award} title="My Skill Passport (HOWDI Learn)" sub="Your completed Learn courses and valid certificates" chev onClick={() => go("L06")} />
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
      {({ api }) => <Departments key={api.space} api={api} isCollege={isCollege} />}
    </SchoolGate>
  );
}

function Departments({ api, isCollege }) {
  const list = useAsk(() => api.classes(), [api.space]);
  const [form, setForm] = useState({ label: "", section: "BATCHA" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    const label = form.label.trim();
    const section = form.section.trim().toUpperCase();
    if (busy || !label || label.length > 40 || (section && !/^[A-Z0-9]{1,8}$/.test(section))) return;
    setBusy(true);
    setMsg(null);
    let departmentSaved = false;
    try {
      await api.createClass({ label }).catch((err) => { if (err.code !== "ALREADY_EXISTS") throw err; });
      departmentSaved = true;
      if (section) {
        await api.createSection({ class: label, name: section }).catch((err) => { if (err.code !== "ALREADY_EXISTS") throw err; });
      }
      setMsg({ ok: true, text: `${isCollege ? "Department" : "Programme"}${section ? " and batch" : ""} saved.` });
      setForm({ label: "", section: "BATCHA" });
    } catch (err) {
      setMsg({ ok: false, text: `${departmentSaved ? `${isCollege ? "Department" : "Programme"} saved; batch not confirmed. ` : ""}${reason(err)}` });
    } finally {
      setBusy(false);
      if (departmentSaved) list.reload();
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
            <ZInput value={form.label} disabled={busy} maxLength={40} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder={isCollege ? "B.Tech Computer Science" : "Full Stack Web Development"} />
          </ZField>
          <ZField label="Initial Batch / Division">
            <ZInput value={form.section} disabled={busy} maxLength={8} onChange={(e) => setForm((f) => ({ ...f, section: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") }))} placeholder="BATCHA" />
            <small className="zl-muted">Optional batch code: up to 8 letters or digits.</small>
          </ZField>
          <ZBtn type="submit" disabled={busy || !form.label.trim()}>{busy ? "Saving…" : "Save"}</ZBtn>
          {msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.text}</ZNote>}
        </form>
      </ZCard>

      {list.loading ? <Loading rows={2} /> : list.err ? <RecordsError error={list.err} onRetry={list.reload} /> : depts.length ? (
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
      {({ api }) => <Batches key={api.space} api={api} go={go} isCollege={isCollege} />}
    </SchoolGate>
  );
}

function Batches({ api, go, isCollege }) {
  const list = useAsk(() => api.classes(), [api.space]);
  const depts = list.data?.classes || [];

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

      {list.loading ? <Loading rows={2} /> : list.err ? <RecordsError error={list.err} onRetry={list.reload} /> : flat.length ? (
        <ZSection title="Batches and divisions"><ZList>
          {flat.map((b) => (
            <ZRow key={`${b.class}-${b.section}`} icon={ZI.users} title={`${b.class} · ${b.section}`}
              sub={`${b.students || 0} enrolled ${isCollege ? "students" : "candidates"}`}
              chev onClick={() => go("INS003", { class: b.class, section: b.section })} />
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

  return (
    <SchoolGate id="COL04" title="Campus Placements & Career" onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api, current }) => <Placements key={api.space} current={current} go={go} ctx={ctx} />}
    </SchoolGate>
  );
}

function Placements({ current, go, ctx }) {
  const [tab, setTab] = useState("drives");
  // The institution kernel has no scoped placement-drive feed yet. Do not turn
  // academic-year data or global partner programmes into campus vacancies.
  const openWork = () => ctx.openZen ? ctx.openZen("work", "W01", { from: "COL04" }) : ctx.openArea?.("work");

  return (
    <>
      <ZSeg items={[["drives", "Placement Drives"], ["work", "HOWDI Work Bridge"], ["passport", "Skill Passports"]]} value={tab} onChange={setTab} />

      {tab === "drives" && (
        <>
          <ZCard>
            <div className="rowf" style={{ justifyContent: "space-between" }}>
              <span className="zk-rt"><b>Placement Drives</b><small>{current?.name}</small></span>
              <ZPill>Not connected</ZPill>
            </div>
          </ZCard>
          <Empty icon={ZI.briefcase} title="Campus placements are not available yet" text="Your institution's recruitment drives are not connected to HOWDI. You can still explore Work services and requests." action="Explore HOWDI Work" onAction={openWork} />
          <p className="zl-sub">HOWDI Work is separate from campus placements. Opening it does not register you for a recruitment drive or share your academic records.</p>
        </>
      )}

      {tab === "work" && (
        <>
          <ZCard>
            <b style={{ fontSize: 17 }}>HOWDI Work Integration</b>
            <p className="zl-muted" style={{ margin: "4px 0 12px" }}>
              Explore the existing HOWDI Work services and requests. Your institution's placement drives and academic records are not automatically transferred there.
            </p>
            <ZNote kind="shield">
              You choose what to share. Opening Work or your Skill Passport does not send your transcript, contact details or enrollment to an employer.
            </ZNote>
          </ZCard>
          <ZSection title="Work Actions"><ZList>
            <ZRow icon={ZI.briefcase} title="Explore HOWDI Work" sub="Open existing Work services and requests" chev onClick={openWork} />
            <ZRow icon={ZI.award} title="My Skill Passport" sub="Your Learn courses and certificates" chev onClick={() => go("L06")} />
          </ZList></ZSection>
        </>
      )}

      {tab === "passport" && (
        <>
          <ZCard>
            <b style={{ fontSize: 17 }}>My Skill Passport</b>
            <p className="zl-muted" style={{ margin: "4px 0 12px" }}>
              Your Skill Passport shows your own HOWDI Learn progress and valid course certificates. Academic results from {current?.name || "this institution"} remain in its report cards and transcripts.
            </p>
            <ZBtn icon={ZI.award} onClick={() => go("L06")}>View Skill Passport</ZBtn>
          </ZCard>
          <ZNote kind="info" icon={ZI.info}>
            Academic-to-Skill-Passport synchronization is not connected. Opening your passport does not import marks, credits or institutional endorsements.
          </ZNote>
        </>
      )}
    </>
  );
}
