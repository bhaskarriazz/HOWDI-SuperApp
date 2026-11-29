// School screens SC01–SC05 — the day-to-day tools the approved frame set does not cover yet.
//
//   SC01 Students and the roster import     SC02 Take attendance        SC03 Results (enter, review, approve, publish)
//   SC04 Notices                            SC05 Join with a code
//
// These tools use the existing Zen V2 composition and current Founder implementation authorization.
// School membership and operation permissions remain server-authoritative.
import { useEffect, useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZBtn, ZNote, ZField, ZInput, ZArea, ZSeg, ZSearch, ZSheet, ZRadio } from "../ZenKit.jsx";
import { S, Empty, Loading, ErrBox, BackLink } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason, OneTimeCode, useStudentPages } from "./SchoolShared.jsx";
import { today, initials, claimInvite, previewInvite, requestContactCode } from "./schoolApi.js";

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
  // `/me/classes` includes the academic year for every assignment. Class labels
  // and section names can repeat between years, so keep the year in both the
  // selected identity and every attendance request.
  const roll = useAsk(() => api.attendance({ year: sel?.year, class: sel?.class, section: sel?.section, date }), [api.space, sel?.year, sel?.class, sel?.section, date], { enabled: Boolean(sel) });
  // Reset tenant-scoped selections and in-flight marks when space switches
  useEffect(() => {
    setSel(null);
    setMarks({});
    setMsg(null);
  }, [api.space]);

  // one class only: no need to make the teacher choose it every morning
  const only = mine.data?.classes?.length === 1 ? mine.data.classes[0] : null;
  useEffect(() => { if (only && !sel) setSel({ year: only.year, class: only.class, section: only.section }); }, [only, sel]);

  // Clear selection if current sel is not present in newly loaded classes
  useEffect(() => {
    if (sel && mine.data?.classes?.length && !mine.data.classes.some((c) => c.year === sel.year && c.class === sel.class && c.section === sel.section)) {
      setSel(null);
      setMarks({});
      setMsg(null);
    }
  }, [mine.data, sel]);

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const body = { year: sel.year, class: sel.class, section: sel.section, date, marks: Object.entries(marks).map(([student, status]) => ({ student, status })) };
      const out = await api.markAttendance(body);
      setMsg(`Saved for ${out.saved} student${out.saved === 1 ? "" : "s"}${out.unknown?.length ? ` (${out.unknown.length} not found)` : ""}.`);
      setMarks({}); roll.reload();
    } catch (e) { setMsg(reason(e)); } finally { setBusy(false); }
  };

  if (mine.loading) return <Loading rows={2} />;
  if (mine.err) return <ErrBox msg={reason(mine.err)} onRetry={mine.reload} r={{ key: "serverError" }} />;
  const classes = mine.data.classes || [];
  if (!classes.length) return <Empty icon={ZI.cap} title="No classes are yours yet" text="Attendance is marked by the class teacher or a subject teacher. Ask the office to assign your classes." />;

  return (
    <>
      <ZSeg items={classes.map((c) => [JSON.stringify([c.year, c.class, c.section]), `${c.class} ${c.section} · ${c.year}`])}
        value={sel ? JSON.stringify([sel.year, sel.class, sel.section]) : ""} onChange={(v) => {
          const selected = classes.find((c) => JSON.stringify([c.year, c.class, c.section]) === v);
          if (!selected) return;
          setSel({ year: selected.year, class: selected.class, section: selected.section });
          setMarks({}); setMsg(null);
        }} />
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
                      <div className="zl-pa">
                        <button type="button" className={v === "present" ? "on" : ""} aria-pressed={v === "present"} onClick={() => setMarks((m) => ({ ...m, [st.admission_no]: "present" }))}>Present</button>
                        <button type="button" className={v === "absent" ? "on abs" : ""} aria-pressed={v === "absent"} onClick={() => setMarks((m) => ({ ...m, [st.admission_no]: "absent" }))}>Absent</button>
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
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const list = useAsk(() => api.assessments(tab === "all" ? {} : { state: tab }), [api.space, tab]);
  const act = async (fn) => {
    setBusy(true); setMsg(null);
    try { await fn(); list.reload(); }
    catch (e) { setMsg(reason(e)); } finally { setBusy(false); }
  };

  useEffect(() => {
    setOpen(null);
    setMsg(null);
  }, [api.space]);
  return (
    <>
      <ZSeg items={[["all", "All"], ["submitted", "To review"], ["hod_approved", "To approve"], ["principal_approved", "To publish"]]} value={tab} onChange={setTab} />
      {msg ? <ZNote kind="err" icon={ZI.alert}>{msg}</ZNote> : null}
      {list.loading ? <Loading rows={3} /> : list.err ? <ErrBox msg={reason(list.err)} onRetry={list.reload} r={{ key: "serverError" }} />
        : !list.data.assessments.length ? <Empty icon={ZI.award} title="Nothing here" text={tab === "all" ? "No assessment has been created yet. A teacher starts one from their class." : "Nothing is waiting at this step."} />
          : <ZList>{list.data.assessments.map((a) => (
            <ZRow key={a.code} icon={ZI.award} title={`${a.class} ${a.section} · ${a.subject} · ${a.name}`}
              sub={`out of ${a.max_marks} · ${STATE_WORD[a.state] || a.state}`}
              right={<Btn disabled={busy} onClick={() => setOpen(a)}>Open</Btn>} />
          ))}</ZList>}
      <p className="zl-sub">Results always take two people: whoever entered them cannot review or approve them.</p>
      {open ? <ResultSheet api={api} a={open} busy={busy} act={act} onClose={() => { setOpen(null); list.reload(); }} /> : null}
    </>
  );
}

function ResultSheet({ api, a, act, busy, onClose }) {
  const sheet = useAsk(() => api.marks(a.code), [api.space, a.code]);
  const canSee = !sheet.err || sheet.err.code !== "NOT_ALLOWED";
  return (
    <ZSheet title={`${a.subject} · ${a.name}`} sub={`${a.class} ${a.section} · ${STATE_WORD[a.state] || a.state}`} onClose={onClose}>
      {sheet.loading ? <Loading rows={2} /> : !canSee ? <ZNote kind="info" icon={ZI.info}>You can act on this, but only the teachers of this class see the marks themselves.</ZNote>
        : sheet.err ? <ErrBox msg={reason(sheet.err)} onRetry={sheet.reload} r={{ key: "serverError" }} />
          : <ZCard pad={false}>{sheet.data.marks.map((m) => (
            <div key={m.admission_no} className="zl-hw"><span>{m.name}</span><span className="zl-muted">{m.score == null ? "absent" : `${m.score} / ${sheet.data.max_marks}`}</span></div>
          ))}</ZCard>}
      <div className="zl-two2">
        {a.state === "draft" || a.state === "returned" ? <ZBtn disabled={busy} onClick={() => act(() => api.submitMarks(a.code)).then(onClose)}>Submit for review</ZBtn> : null}
        {a.state === "submitted" ? <>
          <ZBtn kind="sec" disabled={busy} onClick={() => act(() => api.reviewMarks(a.code, "return")).then(onClose)}>Return</ZBtn>
          <ZBtn disabled={busy} onClick={() => act(() => api.reviewMarks(a.code, "approve")).then(onClose)}>Approve as HOD</ZBtn>
        </> : null}
        {a.state === "hod_approved" ? <ZBtn disabled={busy} onClick={() => act(() => api.approveMarks(a.code)).then(onClose)}>Approve as principal</ZBtn> : null}
        {a.state === "principal_approved" ? <ZBtn disabled={busy} onClick={() => act(() => api.publishMarks(a.code)).then(onClose)}>Publish to families</ZBtn> : null}
        {a.state === "published" ? <ZNote kind="info" icon={ZI.info}>Published. A correction now would unpublish it and go through review again — the earlier figure is kept.</ZNote> : null}
      </div>
    </ZSheet>
  );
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
