// School screens SC01–SC05 — the day-to-day tools the approved frame set does not cover yet.
//
//   SC01 Students and the roster import     SC02 Take attendance        SC03 Results (enter, review, approve, publish)
//   SC04 Notices                            SC05 Join with a code
//
// These tools use the existing Zen V2 composition and current Founder implementation authorization.
// School membership and operation permissions remain server-authoritative.
import { useEffect, useRef, useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZBtn, ZNote, ZField, ZInput, ZArea, ZSeg, ZSearch, ZSheet, ZRadio } from "../ZenKit.jsx";
import { S, Empty, Loading, ErrBox, BackLink } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason, OneTimeCode, useStudentPages } from "./SchoolShared.jsx";
import { today, initials, claimInvite, previewInvite, requestContactCode } from "./schoolApi.js";
import { ATTENDANCE_OPTIONS, attendanceMarksPayload, parseAttendanceReceipt } from "./schoolAttendance.mjs";
import { assessmentYearMatches, changedMarksPayload, marksSnapshotMatches, parseAssessments, parseAssessmentCreateReceipt, parseEnteredMarksReceipt, parseMarksSnapshot, parseResultsTransitionReceipt } from "./schoolResults.mjs";

const Btn = ({ children, onClick, disabled }) => <button type="button" className="zl-rbtn" onClick={onClick} disabled={disabled}>{children}</button>;

// ---- SC01 Students and roster import -------------------------------------------------------------------------------------------------------
export function SC01({ back, go, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="SC01" title="Students" onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api }) => <Students api={api} go={go} />}
    </SchoolGate>
  );
}

function Students({ api, go }) {
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState(null);
  const [imp, setImp] = useState(null);
  const list = useStudentPages(api);
  const rows = (list.data?.students || []).filter((s) => !q || `${s.name} ${s.admission_no} ${s.class || ""} ${s.section || ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <ZSearch value={q} onChange={setQ} placeholder="Search this page by name, admission number or class" />
      <div className="zl-two2">
        <ZBtn kind="sec" icon={ZI.doc} onClick={() => setImp({ step: "paste" })}>Import a list</ZBtn>
        <ZBtn kind="sec" icon={ZI.users} onClick={() => go("CA09")}>Classes</ZBtn>
      </div>
      {list.loading ? <Loading rows={3} /> : list.err ? <ErrBox msg={reason(list.err)} onRetry={list.reload} r={{ key: "serverError" }} />
        : !rows.length ? <Empty icon={ZI.users} title={q ? "Nobody matches that" : "No students yet"}
          text={q ? "Try a different name or admission number." : "Import a list to add the roster. Nothing is sent to anyone until you hand out the codes."}
          action={q ? null : "Import a list"} onAction={() => setImp({ step: "paste" })} />
          : <ZList>{rows.map((st) => (
            <ZRow key={st.admission_no} avatar={initials(st.name)} title={st.name}
              sub={`${st.admission_no} · ${st.class || "no class"} ${st.section || ""} · ${statusWord(st.status)}`}
              chev onClick={() => setSheet(st.admission_no)} />
          ))}</ZList>}
      <div className="zl-two2"><ZBtn kind="sec" disabled={!list.canPrev} onClick={list.previous}>Previous page</ZBtn><ZBtn kind="sec" disabled={!list.canNext} onClick={list.next}>Next page</ZBtn></div>
      <p className="zl-sub">Page {list.pageNumber}. Search filters the displayed page.</p>
      {rows.length ? <p className="zl-sub">{rows.length} student{rows.length === 1 ? "" : "s"} on this page. A student can only activate their account after a guardian has confirmed their link.</p> : null}
      {sheet ? <StudentSheet api={api} no={sheet} onClose={() => { setSheet(null); list.reload(); }} /> : null}
      {imp ? <ImportSheet api={api} state={imp} setState={setImp} onClose={() => { setImp(null); list.reload(); }} /> : null}
    </>
  );
}
const statusWord = (s) => ({ roster: "on the roster", invited: "code handed out", active: "active", left: "left" }[s] || s);

function StudentSheet({ api, no, onClose }) {
  const r = useAsk(() => api.student(no), [api.space, no]);
  const [code, setCode] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState({ name: "", relation: "guardian", contact: "" });
  const [adding, setAdding] = useState(false);
  const run = async (fn) => { setBusy(true); setErr(null); try { const out = await fn(); r.reload(); return out; } catch (e) { setErr(reason(e)); return null; } finally { setBusy(false); } };
  const st = r.data;
  return (
    <ZSheet title={st ? st.name : no} sub={st ? `${st.admission_no} · ${st.class || ""} ${st.section || ""}` : " "} onClose={onClose}>
      {r.loading ? <Loading rows={2} /> : r.err ? <ErrBox msg={reason(r.err)} onRetry={r.reload} r={{ key: "serverError" }} /> : (
        <>
          {err ? <ZNote kind="err" icon={ZI.alert}>{err}</ZNote> : null}
          {code ? <OneTimeCode code={code.code} name={code.name} onDone={() => setCode(null)} /> : null}
          <ZSection title="Guardians">
            {st.guardians.length ? <ZList>{st.guardians.map((g) => (
              <ZRow key={g.code} avatar={initials(g.name)} title={g.name} sub={`${g.relation} · ${g.status === "active" ? "confirmed" : g.status === "proposed" ? "waiting to confirm" : g.status}`}
                right={g.status !== "withdrawn" ? <Btn disabled={busy} onClick={() => run(() => api.revokeGuardian(g.code))}>End</Btn> : null} />
            ))}</ZList> : <ZNote kind="info" icon={ZI.info}>No guardian is linked yet. A student cannot activate their account until one confirms.</ZNote>}
          </ZSection>

          {adding ? (
            <ZCard>
              <b>Add a guardian</b>
              <ZField label="Name"><ZInput value={add.name} onChange={(e) => setAdd((a) => ({ ...a, name: e.target.value }))} placeholder="Full name" /></ZField>
              <ZField label="Relation">
                <ZRadio items={[["mother", "Mother"], ["father", "Father"], ["guardian", "Guardian"]]} value={add.relation} onChange={(v) => setAdd((a) => ({ ...a, relation: v }))} />
              </ZField>
              <ZField label="Mobile number" hint="Used once to match the guardian’s own HOWDI account. HOWDI stores only a one-way hash of it, never the number.">
                <ZInput value={add.contact} onChange={(e) => setAdd((a) => ({ ...a, contact: e.target.value }))} inputMode="numeric" placeholder="98765 43210" />
              </ZField>
              <div className="zl-two2">
                <ZBtn kind="sec" onClick={() => setAdding(false)}>Cancel</ZBtn>
                <ZBtn disabled={busy} onClick={async () => {
                  const out = await run(() => api.addGuardian(no, add));
                  if (out) { setCode({ code: out.invite_code, name: add.name }); setAdding(false); setAdd({ name: "", relation: "guardian", contact: "" }); }
                }}>Add and get a code</ZBtn>
              </div>
            </ZCard>
          ) : <ZBtn kind="sec" icon={ZI.plus} onClick={() => setAdding(true)}>Add a guardian</ZBtn>}

          <ZBtn disabled={busy || st.status === "active"} onClick={async () => {
            const out = await run(() => api.inviteStudent(no));
            if (out) setCode({ code: out.invite_code, name: st.name });
          }}>{st.status === "active" ? "Student already has their account" : "Get the student’s own code"}</ZBtn>
          <p className="zl-sub">The student’s code only works once a guardian has confirmed. Nobody is ever given a password.</p>
        </>
      )}
    </ZSheet>
  );
}

// Paste a list (CSV or tab-separated, straight out of a spreadsheet), check what came back, fix or skip, then hand out the codes.
function ImportSheet({ api, state, setState, onClose }) {
  const [kind, setKind] = useState("student");
  const [text, setText] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const job = state.job || null;
  const rows = state.rows || [];
  const created = state.created || null;

  const parse = () => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const cells = lines.map((l) => l.split(/\t|,/).map((c) => c.trim()));
    const head = cells[0] && cells[0].some((c) => /name|admission|class|guardian|role|contact/i.test(c)) ? cells.shift() : null;
    const key = kind === "student"
      ? ["admission_no", "full_name", "class", "section", "guardian_name", "guardian_relation", "guardian_contact"]
      : ["full_name", "role", "contact"];
    const cols = head ? head.map((h) => matchCol(h, key)) : key;
    return cells.map((c) => Object.fromEntries(cols.map((k, i) => [k || `extra${i}`, c[i]]).filter(([k]) => key.includes(k))));
  };

  const upload = async () => {
    setBusy(true); setErr(null);
    try {
      const parsed = parse();
      if (!parsed.length) throw Object.assign(new Error("Paste at least one row."), { code: "INVALID_INPUT" });
      const j = await api.createImport({ kind, rows: parsed });
      const full = await api.getImport(j.code);
      setState({ step: "check", job: j, rows: full.rows });
    } catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };
  const apply = async () => {
    setBusy(true); setErr(null);
    try { const out = await api.applyImport(job.code); setState({ step: "codes", job, created: out.created, skipped: out.skipped }); }
    catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };
  const skip = async (rowNo) => {
    setBusy(true); setErr(null);
    try { await api.fixRow(job.code, rowNo, { action: "skip" }); const full = await api.getImport(job.code); setState({ ...state, rows: full.rows }); }
    catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };

  const bad = rows.filter((r) => r.errors?.length);
  const ready = rows.filter((r) => r.action === "ok").length;

  return (
    <ZSheet title="Import a list" sub={state.step === "codes" ? "Hand these codes over now" : "Paste from your spreadsheet. Nothing is created until you say so."} onClose={onClose}>
      {err ? <ZNote kind="err" icon={ZI.alert}>{err}</ZNote> : null}

      {state.step === "paste" ? (
        <>
          <ZSeg items={[["student", "Students"], ["staff", "Staff"]]} value={kind} onChange={setKind} />
          <ZNote kind="info" icon={ZI.info}>
            {kind === "student"
              ? "One row per student: admission number, name, class, section, guardian name, relation, guardian mobile."
              : "One row per person: name, role (principal, school_admin, hod, teacher, accountant), mobile."}
          </ZNote>
          <ZArea rows={8} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={kind === "student" ? "A-101, Arjun (example), Class 8, A, Asha (example), mother, 98765 43210" : "Kavitha (example), teacher, 98765 43210"} />
          <ZBtn disabled={busy || !text.trim()} onClick={upload}>Check the list</ZBtn>
        </>
      ) : null}

      {state.step === "check" ? (
        <>
          <div className="zl-nums">
            <div><b>{rows.length}</b><small>rows read</small></div>
            <div><b>{ready}</b><small>ready</small></div>
            <div><b>{bad.length}</b><small>need a fix</small></div>
          </div>
          {bad.length ? <ZSection title="Need a fix"><ZList>
            {bad.slice(0, 20).map((r) => (
              <ZRow key={r.row_no} icon={ZI.alert} title={`Row ${r.row_no}: ${r.data.full_name || r.data.admission_no || "—"}`}
                sub={r.errors.map((e) => e.message).join(" ")} right={<Btn disabled={busy} onClick={() => skip(r.row_no)}>Skip</Btn>} />
            ))}
          </ZList></ZSection> : null}
          <ZBtn disabled={busy || !ready} onClick={apply}>Create {ready} record{ready === 1 ? "" : "s"} and get the codes</ZBtn>
          <p className="zl-sub">This creates roster records and one-time codes. It creates no accounts and sends nothing.</p>
        </>
      ) : null}

      {state.step === "codes" ? (
        <>
          <ZNote kind="shield">Each code is shown once, here. Print this list or hand the codes over now — HOWDI can’t show them again.</ZNote>
          {(created || []).map((c) => <OneTimeCode key={c.invite_code} code={c.invite_code} name={c.invite_for || c.name || c.admission_no} />)}
          {(state.skipped || []).length ? <ZNote kind="info" icon={ZI.info}>{state.skipped.length} row(s) were skipped: {state.skipped.map((x) => x.reason).join(" ")}</ZNote> : null}
          <ZBtn onClick={onClose}>Done</ZBtn>
        </>
      ) : null}
    </ZSheet>
  );
}
const matchCol = (h, keys) => {
  const n = String(h).toLowerCase().replace(/[^a-z]/g, "");
  const map = { admissionno: "admission_no", admission: "admission_no", rollno: "admission_no", name: "full_name", studentname: "full_name",
    fullname: "full_name", class: "class", section: "section", guardian: "guardian_name", guardianname: "guardian_name",
    relation: "guardian_relation", guardiancontact: "guardian_contact", mobile: "guardian_contact", phone: "guardian_contact",
    contact: "contact", role: "role" };
  const k = map[n] || n;
  return keys.includes(k) ? k : null;
};

// ---- SC02 Take attendance ------------------------------------------------------------------------------------------------------------------
export function SC02({ back, go, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="SC02" title="Attendance" onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api }) => <Attendance api={api} />}
    </SchoolGate>
  );
}

function Attendance({ api }) {
  const [sel, setSel] = useState(null);
  const [date] = useState(today());
  const [marks, setMarks] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const mine = useAsk(() => api.myClasses(), [api.space]);
  const roll = useAsk(() => api.attendance({ class: sel?.class, section: sel?.section, date }), [api.space, sel?.class, sel?.section, date], { enabled: Boolean(sel) });
  // Reset tenant-scoped selections and in-flight marks when space switches
  useEffect(() => {
    setSel(null);
    setMarks({});
    setMsg(null);
  }, [api.space]);

  // one class only: no need to make the teacher choose it every morning
  const only = mine.data?.classes?.length === 1 ? mine.data.classes[0] : null;
  useEffect(() => { if (only && !sel) setSel({ class: only.class, section: only.section }); }, [only, sel]);

  // Clear selection if current sel is not present in newly loaded classes
  useEffect(() => {
    if (sel && mine.data?.classes?.length && !mine.data.classes.some((c) => c.class === sel.class && c.section === sel.section)) {
      setSel(null);
      setMarks({});
      setMsg(null);
    }
  }, [mine.data, sel]);

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const submitted = attendanceMarksPayload(marks);
      const body = { class: sel.class, section: sel.section, date, marks: submitted };
      const out = await api.markAttendance(body);
      const receipt = parseAttendanceReceipt(out, submitted);
      setMsg(`Saved for ${receipt.saved} student${receipt.saved === 1 ? "" : "s"}${receipt.unknown.length ? ` (${receipt.unknown.length} not found)` : ""}.`);
      setMarks({}); roll.reload();
    } catch (e) {
      if (e?.code === "INVALID_RESPONSE") {
        setMarks({});
        setMsg("The attendance response was incomplete. The roll was refreshed; check its latest statuses before marking again.");
        roll.reload(); // read back the roll; never replay the mutation automatically
      } else setMsg(reason(e));
    } finally { setBusy(false); }
  };

  if (mine.loading) return <Loading rows={2} />;
  if (mine.err) return <ErrBox msg={reason(mine.err)} onRetry={mine.reload} r={{ key: "serverError" }} />;
  const classes = mine.data.classes || [];
  if (!classes.length) return <Empty icon={ZI.cap} title="No classes are yours yet" text="Attendance is marked by the class teacher or a subject teacher. Ask the office to assign your classes." />;

  return (
    <>
      <ZSeg items={classes.map((c) => [`${c.class}|${c.section}`, `${c.class} ${c.section}`])}
        value={sel ? `${sel.class}|${sel.section}` : ""} onChange={(v) => { const [c, s2] = v.split("|"); setSel({ class: c, section: s2 }); setMarks({}); setMsg(null); }} />
      {!sel ? <Empty icon={ZI.check} title="Pick your class" text="Choose a class to take the roll for today." /> : (
        <>
          {msg ? <ZNote kind={msg.startsWith("Saved") ? "info" : "err"} icon={msg.startsWith("Saved") ? ZI.check : ZI.alert}>{msg}</ZNote> : null}
          {roll.loading ? <Loading rows={3} /> : roll.err ? <ErrBox msg={reason(roll.err)} onRetry={roll.reload} r={{ key: "serverError" }} /> : (
            <ZCard>
              <div className="rowf" style={{ justifyContent: "space-between" }}>
                <span className="zk-rt"><b style={{ fontSize: 17 }}>{sel.class} {sel.section}</b><small>{date} · {roll.data.summary.marked ? `${roll.data.summary.present} of ${roll.data.summary.marked} present` : "not marked yet"}</small></span>
                {roll.data.summary.marked ? <ZPill>{roll.data.summary.percent}%</ZPill> : null}
              </div>
              <div style={{ marginTop: 10 }}>
                {roll.data.students.map((st) => {
                  const v = marks[st.admission_no] || st.status || null;
                  return (
                    <div key={st.admission_no} className="zl-rrow">
                      <span className="zk-rt" style={{ flex: 1 }}><b>{st.name}</b><small>{st.admission_no}</small></span>
                      <div className="zl-pa zl-pa--grid">
                        {ATTENDANCE_OPTIONS.map(({ value, label }) => (
                          <button key={value} type="button" className={v === value ? `on${value === "absent" ? " abs" : ""}` : ""}
                            aria-pressed={v === value} onClick={() => setMarks((m) => ({ ...m, [st.admission_no]: value }))}>{label}</button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </ZCard>
          )}
          <ZBtn disabled={busy || !Object.keys(marks).length} onClick={save}>Save the roll</ZBtn>
          <p className="zl-sub">Marking again for the same day corrects what is there — it never adds a second entry.</p>
        </>
      )}
    </>
  );
}

// ---- SC03 Results --------------------------------------------------------------------------------------------------------------------------
export function SC03({ back, go, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="SC03" title="Results" onBack={back} s={s} ctx={ctx} go={go} proposal>
      {({ api }) => <Results api={api} />}
    </SchoolGate>
  );
}

const STATE_WORD = { draft: "being entered", submitted: "waiting for review", returned: "returned for correction",
  hod_approved: "waiting for approval", principal_approved: "ready to publish", published: "published" };

function Results({ api }) {
  const [tab, setTab] = useState("all");
  const [open, setOpen] = useState(null);
  const [entry, setEntry] = useState(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const access = useAsk(() => api.roles(), [api.space]);
  const list = useAsk(async () => parseAssessments(await api.assessments(tab === "all" ? {} : { state: tab })), [api.space, tab]);
  const capabilities = new Set(access.data?.effective_capabilities || []);
  const canEnter = capabilities.has("marks.enter");
  const act = async (fn, code, state, refresh) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); setActionError(null);
    try {
      parseResultsTransitionReceipt(await fn(), code, state);
      list.reload();
      return true;
    } catch (e) {
      setActionError(e?.message?.startsWith("The results response")
        ? "The action response could not confirm the change. Results have been refreshed; check the latest status before trying again."
        : `${reason(e)} If the request may have reached the server, check the latest status before trying again.`);
      list.reload(); refresh?.(); // read only; never replay a workflow action automatically
      return false;
    } finally { busyRef.current = false; setBusy(false); }
  };

  useEffect(() => {
    setOpen(null);
    setEntry(null);
    setCreating(false);
    setActionError(null);
  }, [api.space]);
  return (
    <>
      <ZSeg items={[["all", "All"], ["submitted", "To review"], ["hod_approved", "To approve"], ["principal_approved", "To publish"]]} value={tab} onChange={setTab} />
      {canEnter ? <ZBtn kind="sec" icon={ZI.plus} onClick={() => { setActionError(null); setCreating(true); }}>Create an assessment</ZBtn> : null}
      {access.err ? <ZNote kind="err" icon={ZI.alert}>Result permissions could not be confirmed. {reason(access.err)} <button type="button" className="zk-link" onClick={access.reload}>Retry permissions</button></ZNote> : null}
      {list.loading ? <Loading rows={3} /> : list.err ? <ErrBox msg={reason(list.err)} onRetry={list.reload} r={{ key: "serverError" }} />
        : !list.data.assessments.length ? <Empty icon={ZI.award} title="Nothing here" text={tab === "all" ? "No assessment has been created yet. A teacher starts one from their class." : "Nothing is waiting at this step."} />
          : <ZList>{list.data.assessments.map((a) => (
            <ZRow key={a.code} icon={ZI.award} title={`${a.class} ${a.section} · ${a.subject} · ${a.name}`}
              sub={`out of ${a.max_marks} · ${STATE_WORD[a.state] || a.state}`}
              right={<Btn disabled={busy} onClick={() => { setActionError(null); setOpen(a); }}>Open</Btn>} />
          ))}</ZList>}
      <p className="zl-sub">Results always take two people: whoever entered them cannot review or approve them.</p>
      {creating ? <CreateAssessmentSheet api={api} onClose={() => setCreating(false)} onCreated={(a) => { setCreating(false); setEntry(a); list.reload(); }} onUncertain={() => list.reload()} /> : null}
      {open ? <ResultSheet api={api} a={list.data?.assessments?.find((row) => row.code === open.code) || open} capabilities={capabilities} busy={busy} error={actionError} act={act}
        onEdit={() => { setEntry({ ...open }); setOpen(null); }}
        onClose={() => { setOpen(null); setActionError(null); list.reload(); }} /> : null}
      {entry ? <MarksEntrySheet api={api} a={entry} onClose={() => { setEntry(null); list.reload(); }} onSubmit={async (fn, code, refresh) => {
        const ok = await act(fn, code, "submitted", refresh);
        if (ok) { setEntry(null); list.reload(); }
        return ok;
      }} /> : null}
    </>
  );
}

function ResultSheet({ api, a, capabilities, act, busy, error, onEdit, onClose }) {
  const sheet = useAsk(async () => parseMarksSnapshot(await api.marks(a.code), { code: a.code, name: a.name, max_marks: a.max_marks }), [api.space, a.code, a.name, a.max_marks]);
  const canSee = !sheet.err || sheet.err.code !== "NOT_ALLOWED";
  const state = sheet.data?.state || a.state;
  const canEnter = capabilities.has("marks.enter");
  const yearMatches = assessmentYearMatches(a, sheet.data);
  const canEditRoster = yearMatches && !sheet.loading && !sheet.err;
  const run = async (fn, next) => { if (await act(fn, a.code, next, sheet.reload)) onClose(); };
  return (
    <ZSheet title={`${a.subject} · ${a.name}`} sub={`${a.class} ${a.section} · ${STATE_WORD[state] || state}`} onClose={onClose}>
      {error ? <ZNote kind="err" icon={ZI.alert}>{error}</ZNote> : null}
      {sheet.loading ? <Loading rows={2} /> : !canSee ? <ZNote kind="info" icon={ZI.info}>You can act on this, but only the teachers of this class see the marks themselves.</ZNote>
        : sheet.err ? <ErrBox msg={reason(sheet.err)} onRetry={sheet.reload} r={{ key: "serverError" }} />
          : <ZCard pad={false}>{sheet.data.marks.map((m) => (
            <div key={m.admission_no} className="zl-hw"><span>{m.name}</span><span className="zl-muted">{m.score == null ? "absent" : `${m.score} / ${sheet.data.max_marks}`}</span></div>
          ))}</ZCard>}
      <div className="zl-two2">
        {canEnter && ["draft", "returned", "published"].includes(state) && canEditRoster ? <ZBtn kind="sec" disabled={busy || Boolean(error)} onClick={onEdit}>Enter or correct marks</ZBtn> : null}
        {state === "submitted" && capabilities.has("marks.review") ? <>
          <ZBtn kind="sec" disabled={busy || Boolean(error)} onClick={() => run(() => api.reviewMarks(a.code, "return"), "returned")}>Return</ZBtn>
          <ZBtn disabled={busy || Boolean(error)} onClick={() => run(() => api.reviewMarks(a.code, "approve"), "hod_approved")}>Approve as HOD</ZBtn>
        </> : null}
        {state === "hod_approved" && capabilities.has("marks.approve") ? <ZBtn disabled={busy || Boolean(error)} onClick={() => run(() => api.approveMarks(a.code), "principal_approved")}>Approve as principal</ZBtn> : null}
        {state === "principal_approved" && capabilities.has("marks.publish") ? <ZBtn disabled={busy || Boolean(error)} onClick={() => run(() => api.publishMarks(a.code), "published")}>Publish to families</ZBtn> : null}
        {state === "published" ? <ZNote kind="info" icon={ZI.info}>Published. A correction now would unpublish it and go through review again — the earlier figure is kept.</ZNote> : null}
      </div>
      {state === "submitted" && !capabilities.has("marks.review") || state === "hod_approved" && !capabilities.has("marks.approve") || state === "principal_approved" && !capabilities.has("marks.publish")
        ? <ZNote kind="info">Your role does not include the next approval step.</ZNote> : null}
      {canEnter && ["draft", "returned", "published"].includes(state) && !sheet.loading && !sheet.err && !yearMatches
        ? <ZNote kind="info">The assessment year in the results list and marks details does not match. Marks remain locked until both responses agree.</ZNote> : null}
      {error ? <ZNote kind="info">Close and reopen this assessment to act on the latest status.</ZNote> : null}
    </ZSheet>
  );
}

function CreateAssessmentSheet({ api, onClose, onCreated, onUncertain }) {
  const years = useAsk(() => api.years(), [api.space]);
  const mine = useAsk(() => api.myClasses(), [api.space]);
  const [selected, setSelected] = useState("");
  const [subject, setSubject] = useState("");
  const [name, setName] = useState("");
  const [maxMarks, setMaxMarks] = useState("100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [uncertainName, setUncertainName] = useState(null);
  const busyRef = useRef(false);
  const activeYear = years.data?.years?.find((year) => year.status === "active") || null;
  const classes = (mine.data?.classes || []).filter((row) => row.year === activeYear?.name);
  const selectedClass = classes.find((row) => `${row.class}|${row.section}` === selected) || null;
  const subjects = useAsk(() => api.subjects(activeYear?.name), [api.space, activeYear?.name], { enabled: Boolean(activeYear?.name && selectedClass) });
  useEffect(() => {
    if (classes.length && !classes.some((row) => `${row.class}|${row.section}` === selected)) setSelected(`${classes[0].class}|${classes[0].section}`);
  }, [classes, selected]);
  useEffect(() => { setSubject(""); }, [selected, activeYear?.name]);
  const availableSubjects = (subjects.data?.subjects || []).filter((row) => selectedClass?.is_class_teacher
    || (mine.data?.subjects || []).some((own) => own.class === selectedClass?.class && own.section === selectedClass?.section && own.subject === row.code));
  const selectedSubject = availableSubjects.find((row) => row.code === subject) || null;
  const max = Number(maxMarks);
  const validMax = Number.isFinite(max) && max > 0 && max <= 1000 && Math.round(max * 100) / 100 === max;
  const normalizedName = name.trim().replace(/\s+/g, " ");
  const canCreate = normalizedName.length >= 2 && normalizedName.length <= 60 && validMax && selectedClass && selectedSubject && !busy
    && !(uncertainName && uncertainName === normalizedName);
  const create = async () => {
    if (!canCreate || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    const expected = { year: activeYear.name, class: selectedClass.class, section: selectedClass.section,
      subject: selectedSubject.code, name: normalizedName, max_marks: max };
    try {
      const out = parseAssessmentCreateReceipt(await api.createAssessment(expected), expected);
      onCreated(out);
    } catch (e) {
      const ambiguous = !e?.status || e.status >= 500 || e?.message?.startsWith("The results response");
      if (ambiguous) { setUncertainName(expected.name); onUncertain?.(); }
      setError(ambiguous
        ? "HOWDI could not confirm whether the assessment was created. The list was refreshed. Do not submit it again with the same name until you have checked the list."
        : reason(e));
    } finally { busyRef.current = false; setBusy(false); }
  };
  return <ZSheet title="Create an assessment" sub="Choose a class, subject and maximum. Your school’s active academic year is used." onClose={onClose}>
    {error ? <ZNote kind="err" icon={ZI.alert}>{error}</ZNote> : null}
    {years.loading || mine.loading ? <Loading rows={2} /> : years.err || mine.err
      ? <ErrBox msg={reason(years.err || mine.err)} onRetry={() => { years.reload(); mine.reload(); }} r={{ key: "serverError" }} />
      : !activeYear ? <ZNote kind="info" icon={ZI.info}>There is no active academic year. Ask the school administrator to activate a year before creating an assessment.</ZNote>
        : !classes.length ? <ZNote kind="info" icon={ZI.info}>You are not assigned to a class or subject in the active academic year.</ZNote> : <>
          <ZField label="Class and section"><select aria-label="Class and section" className="zk-input" disabled={busy} value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">Choose a class</option>{classes.map((row) => <option key={`${row.class}|${row.section}`} value={`${row.class}|${row.section}`}>{row.class} {row.section}</option>)}
          </select></ZField>
          {selectedClass && <ZField label="Subject">{subjects.loading ? <Loading rows={1} /> : subjects.err ? <ErrBox msg={reason(subjects.err)} onRetry={subjects.reload} r={{ key: "serverError" }} />
            : !availableSubjects.length ? <ZNote kind="info">No subject assignment is available for this class.</ZNote>
              : <select aria-label="Subject" className="zk-input" disabled={busy} value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">Choose a subject</option>{availableSubjects.map((row) => <option key={row.code} value={row.code}>{row.name || row.code}</option>)}
              </select>}</ZField>}
          <ZField label="Assessment name" hint="2 to 60 characters. The name must be unique for this class, section and subject.">
            <ZInput disabled={busy} maxLength={60} value={name} onChange={(e) => { setName(e.target.value); if (e.target.value.trim().replace(/\s+/g, " ") !== uncertainName) setUncertainName(null); }} placeholder="Unit test 1" />
          </ZField>
          <ZField label="Maximum marks"><ZInput disabled={busy} type="number" min="1" max="1000" step="0.01" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} /></ZField>
          <ZBtn disabled={!canCreate} onClick={create}>{busy ? "Creating…" : "Create and enter marks"}</ZBtn>
        </>}
  </ZSheet>;
}

function MarksEntrySheet({ api, a, onClose, onSubmit }) {
  const [edited, setEdited] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const busyRef = useRef(false);
  const readbackPending = useRef(false);
  const data = useAsk(async () => {
    if (!a.year) return { yearUnavailable: true };
    const snapshot = parseMarksSnapshot(await api.marks(a.code), { code: a.code, name: a.name, max_marks: a.max_marks });
    if (!assessmentYearMatches(a, snapshot)) return { yearMismatch: true };
    const year = a.year;
    const roster = [];
    let cursor = null;
    const cursors = new Set();
    do {
      if (cursor !== null && cursors.has(cursor)) throw new Error("The class roster pages repeated. Refresh the roster before entering marks.");
      if (cursor !== null) cursors.add(cursor);
      const page = await api.students({ year, class: a.class, section: a.section, cursor });
      if (!page || !Array.isArray(page.students) || !(page.next_cursor == null || typeof page.next_cursor === "string")) throw new Error("The class roster response was incomplete. Refresh results before entering marks.");
      roster.push(...page.students.filter((student) => student.status !== "left"));
      cursor = page.next_cursor || null;
    } while (cursor);
    const rawRoster = roster;
    const seen = new Set();
    for (const student of rawRoster) {
      if (!student || typeof student.admission_no !== "string" || !student.admission_no.trim() || typeof student.name !== "string" || !student.name.trim()
        || !["roster", "invited", "active"].includes(student.status)
        || seen.has(student.admission_no) || student.class !== a.class || student.section !== a.section) {
        throw new Error("The class roster could not be matched to this assessment. Refresh the roster before entering marks.");
      }
      seen.add(student.admission_no);
    }
    const saved = Object.fromEntries(snapshot.marks.map((mark) => [mark.admission_no, { score: mark.score, name: mark.name }]));
    const initial = Object.fromEntries(rawRoster.map((student) => [student.admission_no,
      Object.prototype.hasOwnProperty.call(saved, student.admission_no)
        ? saved[student.admission_no].score === null ? { mode: "absent", value: "" } : { mode: "score", value: String(saved[student.admission_no].score) }
        : { mode: "blank", value: "" }]));
    return { year, roster: rawRoster, saved, snapshot, initial };
  }, [api.space, a.code, a.year, a.class, a.section, a.name, a.max_marks]);
  const initialized = useRef(false);
  useEffect(() => {
    if (!data.data?.initial) return;
    if (!initialized.current) { setEdited(data.data.initial); initialized.current = true; }
    else if (readbackPending.current) {
      readbackPending.current = false;
      setError(null);
      setNotice("Latest marks were read back from the school. Check the rows before continuing.");
    }
  }, [data.data]);
  const loaded = data.data && !data.data.yearUnavailable && !data.data.yearMismatch;
  const editable = loaded && ["draft", "returned", "published"].includes(data.data.snapshot.state);
  const complete = Boolean(loaded && data.data.roster.length && data.data.roster.every((student) => Object.prototype.hasOwnProperty.call(data.data.saved, student.admission_no)));
  const currentEqualsSaved = (student) => {
    const row = edited[student.admission_no];
    const old = data.data?.saved?.[student.admission_no];
    if (!row || row.mode === "blank") return !old;
    const value = row.mode === "absent" ? null : row.mode === "score" ? Number(row.value) : NaN;
    return old ? old.score === value : false;
  };
  const hasChanges = Boolean(loaded && data.data.roster.some((student) => !currentEqualsSaved(student)));
  const setRow = (no, row) => setEdited((old) => ({ ...old, [no]: row }));
  const save = async () => {
    if (!editable || busyRef.current) return;
    let submitted;
    try { submitted = changedMarksPayload(data.data.roster, edited, data.data.saved, a.max_marks); }
    catch (e) { setError(e.message); return; }
    busyRef.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const expectedState = data.data.snapshot.state === "returned" || data.data.snapshot.state === "published" ? "draft" : data.data.snapshot.state;
      parseEnteredMarksReceipt(await api.enterMarks(a.code, { marks: submitted }), a.code, submitted, expectedState, a.max_marks);
      const snapshot = parseMarksSnapshot(await api.marks(a.code), { code: a.code, name: a.name, max_marks: a.max_marks });
      if (!assessmentYearMatches(a, snapshot)) throw new Error("The assessment year changed between the results list and marks details. Refresh before continuing.");
      if (!marksSnapshotMatches(snapshot, submitted, expectedState)) throw new Error("Marks were saved but the readback did not match. Refresh the latest marks before submitting for review.");
      setNotice(`Saved ${submitted.length} mark${submitted.length === 1 ? "" : "s"}. The latest marks were read back from the school.`);
      data.reload();
    } catch (e) {
      setError(e?.message?.startsWith("The results response")
        ? "The marks receipt was incomplete. The roster and latest marks are being read back. Do not resend until you have checked them."
        : `${reason(e)} The latest marks are being read back; do not resend until you have checked them.`);
      readbackPending.current = true;
      data.reload(); // a POST may have succeeded even if its response was lost; read only, never replay it
    } finally { busyRef.current = false; setBusy(false); }
  };
  const submit = async () => {
    if (busyRef.current || !editable || !complete || hasChanges || data.data.snapshot.state !== "draft") return;
    busyRef.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      readbackPending.current = true;
      const ok = await onSubmit(() => api.submitMarks(a.code), a.code, data.reload);
      if (!ok) setError("Submission could not be confirmed. Results were refreshed; check the latest status before trying again.");
    } catch (e) { setError(`${reason(e)} Check the latest status before trying again.`); readbackPending.current = true; data.reload(); }
    finally { busyRef.current = false; setBusy(false); }
  };
  return <ZSheet title={`Enter marks · ${a.name}`} sub={`${a.class} ${a.section} · ${a.subject} · ${a.year || data.data?.year || "academic year"}`} onClose={onClose}>
    {error ? <ZNote kind="err" icon={ZI.alert}>{error}</ZNote> : null}
    {notice ? <ZNote kind="info" icon={ZI.check}>{notice}</ZNote> : null}
    {data.loading ? <Loading rows={3} /> : data.err ? <ErrBox msg={reason(data.err)} onRetry={data.reload} r={{ key: "serverError" }} />
      : data.data?.yearMismatch ? <ZNote kind="info" icon={ZI.info}>The assessment year in the results list and marks details does not match. Marks remain locked until both responses agree.</ZNote>
        : data.data?.yearUnavailable ? <ZNote kind="info" icon={ZI.info}>The assessment year could not be confirmed from the results responses, so marks remain locked until it is available.</ZNote>
        : !editable ? <ZNote kind="info" icon={ZI.info}>These marks are currently {STATE_WORD[data.data.snapshot.state] || data.data.snapshot.state}. The backend only allows entry for draft, returned or published assessments.</ZNote>
          : !data.data.roster.length ? <ZNote kind="info" icon={ZI.info}>This class has no active students in the selected academic year.</ZNote>
            : <>
              <ZNote kind="info" icon={ZI.info}>Enter a score for each student or mark them absent. A blank means not entered. Saved marks keep a version history.</ZNote>
              <ZCard pad={false}>{data.data.roster.map((student) => {
                const row = edited[student.admission_no] || { mode: "blank", value: "" };
                return <div key={student.admission_no} className="zl-rrow" style={{ alignItems: "center" }}>
                  <span className="zk-rt" style={{ flex: 1, minWidth: 100 }}><b>{student.name}</b><small>{student.admission_no}</small></span>
                  <ZInput aria-label={`Score for ${student.name}`} disabled={busy} type="number" min="0" max={a.max_marks} step="0.01"
                    value={row.mode === "score" ? row.value : ""} placeholder="Score" onChange={(e) => { setError(null); setNotice(null); setRow(student.admission_no, { mode: e.target.value === "" ? "blank" : "score", value: e.target.value }); }} />
                  <button type="button" className="zl-rbtn" aria-label={`${row.mode === "absent" ? "Unmark" : "Mark"} ${student.name} absent`}
                    disabled={busy || (row.mode === "absent" && data.data.saved[student.admission_no]?.score === null)}
                    onClick={() => { setError(null); setNotice(null); setRow(student.admission_no, { mode: row.mode === "absent" ? "blank" : "absent", value: "" }); }}>{row.mode === "absent" ? "Absent ✓" : "Absent"}</button>
                </div>;
              })}</ZCard>
              {complete ? <p className="zl-sub">All active students have a score or an absent mark saved.</p>
                : <p className="zl-sub">Every active student needs a saved score or absent mark before submitting for review.</p>}
              <div className="zl-two2">
                <ZBtn kind="sec" disabled={busy || !hasChanges} onClick={save}>{busy ? "Saving…" : "Save marks"}</ZBtn>
                <ZBtn disabled={busy || !complete || hasChanges || data.data.snapshot.state !== "draft"} onClick={submit}>Submit for review</ZBtn>
              </div>
            </>}
  </ZSheet>;
}

// ---- SC04 Notices — existing school composer, permitted roles and server-authoritative publication -----------------------------------
export function SC04({ back, go, ctx }) {
  const s = useSchool(ctx);
  return <SchoolGate id="SC04" title="Notices" onBack={back} s={s} ctx={ctx} go={go}>
    {({ api, current }) => <Notices api={api} current={current} />}
  </SchoolGate>;
}

function Notices({ api, current }) {
  const [form, setForm] = useState({ title: "", body: "", audience: "school", target: "" });
  const [msg, setMsg] = useState(null), [busy, setBusy] = useState(false), [filter, setFilter] = useState("");
  const access = useAsk(() => api.roles(), [api.space]);
  const list = useAsk(() => api.notices(filter || undefined), [api.space, filter]);
  const classes = useAsk(async () => {
    try { const r = await api.classes(); return (r.classes || []).flatMap(c => (c.sections || []).map(x => ({ value: `${c.label}|${x.name}`, label: `${c.label} ${x.name}` }))); }
    catch (e) { if (e.status !== 403) throw e; const r = await api.myClasses(); return (r.classes || []).map(x => ({ value: `${x.class}|${x.section}`, label: `${x.class} ${x.section}` })); }
  }, [api.space], { enabled: form.audience === "section" });
  const granted = new Set((access.data?.roles || []).filter(r => (access.data?.you || []).includes(r.code)).flatMap(r => r.capabilities || []));
  // The role directory is restricted to members.view. Teachers can still draft
  // through their existing seeded role; every POST rechecks its actual grant.
  const canDraft = access.data ? granted.has("notice.draft") : access.err?.status === 403 && ["teacher", "hod"].includes(current?.role);
  const canPublish = granted.has("notice.publish");
  const send = async (publish) => {
    if (busy || (publish ? !canPublish : !canDraft)) return;
    setBusy(true); setMsg(null);
    try {
      const target = form.target.split("|");
      const body = { title: form.title.trim(), body: form.body.trim(), audience: form.audience, publish,
        ...(form.audience === "section" ? { class: target[0], section: target[1] } : {}) };
      const out = await api.createNotice(body);
      if (out.status !== (publish ? "published" : "draft")) throw new Error("The notice status was not confirmed. Refresh notices before trying again.");
      setForm(f => ({ ...f, title: "", body: "" })); setMsg({ ok: true, text: publish ? "Notice published inside HOWDI." : "Notice saved as a draft. It has not been published." }); list.reload();
    } catch (e) { setMsg({ ok: false, text: reason(e) }); }
    finally { setBusy(false); }
  };
  return <>
    {access.loading ? <Loading rows={1} /> : (canDraft || canPublish) ? <ZCard>
      <ZField label="Notice"><ZInput disabled={busy} maxLength={120} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="PTM on Saturday" /></ZField>
      <ZField label="Details"><ZArea disabled={busy} maxLength={4000} value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} placeholder="10 am to 1 pm, in the school hall" /></ZField>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0 }}><ZSeg items={[["school", "Whole school"], ["section", "Class / section"], ["guardians", "Guardians"], ["staff", "Staff"]]} value={form.audience} onChange={v => setForm(f => ({ ...f, audience: v, target: "" }))} /></fieldset>
      {form.audience === "section" && (classes.loading ? <Loading rows={1} /> : classes.err ? <ErrBox msg={reason(classes.err)} onRetry={classes.reload} r={{ key: "serverError" }} /> : <ZField label="Class and section"><select className="zk-input" disabled={busy} value={form.target} onChange={e => setForm(f => ({ ...f, target: e.target.value }))}><option value="">Choose a class / section</option>{(classes.data || []).map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></ZField>)}
      <div className="zl-two2">
        {canDraft && <ZBtn kind="sec" disabled={busy || form.title.trim().length < 2 || (form.audience === "section" && !form.target)} onClick={() => send(false)}>{busy ? "Saving…" : "Save as draft"}</ZBtn>}
        {canPublish && <ZBtn disabled={busy || form.title.trim().length < 2 || (form.audience === "section" && !form.target)} onClick={() => send(true)}>{busy ? "Publishing…" : "Publish"}</ZBtn>}
      </div>
    </ZCard> : <ZNote kind="info">Your current school role does not include notice drafting or publication.</ZNote>}
    {access.err && access.err.status !== 403 && <ZNote kind="err">Notice permissions could not be confirmed. {reason(access.err)} <button type="button" className="zk-link" onClick={access.reload}>Retry permissions</button></ZNote>}
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? ZI.check : ZI.alert}>{msg.text}</ZNote>}
    <ZSeg items={[["", "All notices"], ["draft", "Drafts"], ["published", "Published"]]} value={filter} onChange={setFilter} />
    {list.loading ? <Loading rows={2} /> : list.err?.status === 403 ? <ZNote kind="info">School notice history is limited to roles with member-record access. Drafting permission is checked separately.</ZNote> : list.err ? <ErrBox msg={reason(list.err)} onRetry={list.reload} r={{ key: "serverError" }} />
      : !list.data?.notices?.length ? <Empty icon={ZI.bell} title="No notices yet" text="Published notices are available to the selected audience inside HOWDI." />
        : <ZList>{list.data.notices.map((n, i) => <ZRow key={`${n.title}:${i}`} icon={ZI.bell} title={n.title} sub={<>{n.body && <span style={{ display: "block", whiteSpace: "pre-wrap" }}>{n.body}</span>}{n.to} · {n.status === "draft" ? "draft" : "published"}</>}
          right={<span className="zl-muted">{n.published_at ? new Date(n.published_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}</span>} />)}</ZList>}
    <p className="zl-sub">Notices appear inside HOWDI. No SMS is sent. Saved drafts are read-only here; the current API has no saved-draft edit or publication action.</p>
  </>;
}

// ---- SC05 Join with a code -----------------------------------------------------------------------------------------------------------------
export function SC05({ back, go, ctx }) {
  const [code, setCode] = useState("");
  const [found, setFound] = useState(null);
  const [scopes, setScopes] = useState(["attendance", "homework", "marks", "fees"]);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  // Confirm the existing invitation with a fresh code to this account's own number.
  const [proof, setProof] = useState("");
  const [sent, setSent] = useState(false);
  const sendProof = async () => {
    setBusy(true); setErr(null);
    try { await requestContactCode(ctx); setSent(true); } catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };

  const look = async () => {
    setBusy(true); setErr(null); setFound(null);
    try { setFound(await previewInvite(ctx, code)); }
    catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };
  const join = async () => {
    setBusy(true); setErr(null);
    try { setDone(await claimInvite(ctx, code, found.kind === "guardian" ? scopes : undefined, proof)); }
    catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };

  if (!ctx.user) {
    return <S id="SC05" title="Join with a code" onBack={back}>
      <Empty icon={ZI.lock} title="Sign in first" text="A code joins your own HOWDI account to the school, so you need to be signed in."
        action="Sign in" onAction={() => ctx.requireLogin?.()} />
    </S>;
  }
  if (done) {
    return <S id="SC05" title="You’re in" onBack={back}>
      <ZNote kind="shield">You joined as {done.as === "guardian" ? "a parent or guardian" : done.as}. Nobody was given a password.</ZNote>
      <ZBtn onClick={() => go(done.as === "student" ? "CA08" : done.as === "guardian" ? "CA07" : "CA04")}>Open my school</ZBtn>
    </S>;
  }
  return (
    <S id="SC05" title="Join with a code" sub="Your school gives you a one-time code — on paper or in the app." onBack={back}>
      {err ? <ZNote kind="err" icon={ZI.alert}>{err}</ZNote> : null}
      <ZCard>
        <ZField label="Your code" hint="Twelve letters and numbers, like ABCD-EFGH-JKMN.">
          <ZInput value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH-JKMN" autoCapitalize="characters" />
        </ZField>
        <ZBtn disabled={busy || code.replace(/[^A-Z2-7]/g, "").length !== 12} onClick={look}>Check the code</ZBtn>
      </ZCard>

      {found ? (
        <ZCard>
          <b style={{ fontSize: 17 }}>{found.school?.name || "A school on HOWDI"}</b>
          <p className="zl-muted" style={{ margin: "4px 0 12px" }}>
            {found.kind === "staff" ? `You have been invited as ${found.role?.replace("_", " ")}.`
              : found.kind === "guardian" ? `You have been invited as the parent or guardian of a student. The invitation is for ${found.for_name}.`
                : "This is a student's own code."}
          </p>
          {found.kind === "guardian" ? (
            <>
              <p className="zl-sub" style={{ marginTop: 0 }}>Choose what the school may share with you. You can change any of this later.</p>
              {[["attendance", "Attendance"], ["homework", "Homework"], ["marks", "Published results"], ["fees", "Fee records"], ["messaging", "Messages from teachers"]].map(([k, l]) => (
                <label key={k} className="zk-check" style={{ padding: "8px 0" }}>
                  <input type="checkbox" checked={scopes.includes(k)} onChange={(e) => setScopes((s) => (e.target.checked ? [...s, k] : s.filter((x) => x !== k)))} />
                  <span className="zk-cb" /><span>{l}</span>
                </label>
              ))}
            </>
          ) : null}
          <ZField label="Confirm it is you" hint="We send a code to the mobile number on your HOWDI account. It must be the number the school gave us.">
            <ZInput value={proof} onChange={(e) => setProof(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Code from the text message" inputMode="numeric" />
          </ZField>
          <ZBtn disabled={busy} onClick={sendProof}>{sent ? "Send a new code" : "Send me a code"}</ZBtn>
          <ZBtn disabled={busy || proof.length < 4} onClick={join}>Join {found.school?.name ? `“${found.school.name}”` : "this school"}</ZBtn>
          <p className="zl-sub">This code works once. A student’s code only works after a parent or guardian has confirmed.</p>
        </ZCard>
      ) : null}
      <BackLink back={back} depth={2} />
    </S>
  );
}
