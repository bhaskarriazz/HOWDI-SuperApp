// School screens CA04–CA09 + CAD1 — now running on the School OS backend (/api/v8/school).
//
// Approved frames: CA04 console, CA05 admissions, CA06 fees, CA07 guardian, CA08 student, CA09 set-up, CAD1 desktop console.
// What each screen shows is what the server returns for the signed-in person's role; what it cannot do yet says so in plain words
// rather than showing a sample. Money is records only everywhere — the payment gateway is not connected.
import { useEffect, useRef, useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZPill, ZPreview, ZBtn, ZStat, ZProgress, ZSheet, ZCheck, ZNote, ZField, ZInput, ZSeg, ZChips } from "../ZenKit.jsx";
import { S, NOT_LIVE, BackLink, Empty, Loading, ErrBox } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason, OneTimeCode, Proposal } from "./SchoolShared.jsx";
import { today, rupees, initials, MONEY_NOTE } from "./schoolApi.js";

const Btn = ({ children, onClick, disabled }) => <button type="button" className="zl-rbtn" onClick={onClick} disabled={disabled}>{children}</button>;
const pct = (n) => (n == null ? "—" : `${n}%`);

// ---- CA04 School console -----------------------------------------------------------------------------------------------------------------
export function CA04({ go, back, depth, say, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA04" kicker="SCHOOL" title={s.current ? s.current.name : "School"} sub={s.current ? s.current.role_label : null}
      s={s} ctx={ctx} go={go} right={<ZPreview>Records only</ZPreview>}>
      {({ api }) => <Console api={api} ctx={ctx} go={go} say={say} back={back} depth={depth} />}
    </SchoolGate>
  );
}

function Console({ api, ctx, go, say, back, depth }) {
  const r = useAsk(() => api.overview(), [api.space]);
  if (r.loading) return <Loading rows={3} />;
  if (r.err?.status === 401) return <Empty icon={ZI.lock} title="Your session has expired" text="Sign in again to continue to the school console."
    action="Sign in" onAction={() => ctx.requireLogin?.()} />;
  if (r.err?.status === 403 || r.err?.code === "NOT_ALLOWED" || r.err?.code === "FORBIDDEN") {
    return <Empty icon={ZI.lock} title="You don’t have access to the school console" text="Your school role does not include permission to view this overview." />;
  }
  if (r.err?.status === 404 || r.err?.code === "NOT_FOUND") {
    return <Empty icon={ZI.info} title="This school overview is unavailable" text="The selected school or overview is no longer available to this account."
      action="Back" onAction={back} />;
  }
  if (r.err) return <ErrBox msg={reason(r.err)} onRetry={r.reload} r={{ key: "serverError" }} />;
  const o = r.data;
  const a = o.attendance_today || {};
  return (
    <>
      {!o.year ? <ZNote kind="info" icon={ZI.info}>No academic year is set up yet. <button type="button" className="zk-link" onClick={() => go("CA09")}>Set up the school</button>.</ZNote> : null}
      <div className="grid3">
        <ZStat label="Attendance" value={pct(a.percent)} />
        <button type="button" aria-label="Fees, open fee records" style={{ all: "unset", cursor: "pointer", display: "block" }} onClick={() => go("CA06")}>
          <ZStat label="Fees open" value={o.fees?.open ?? 0} />
        </button>
        <ZStat label="Students" value={o.students} />
      </div>
      <div className="grid3" style={{ marginTop: -8 }}>
        <small className="zl-muted">{a.marked ? `${a.present} of ${a.marked} today` : "not marked yet"}</small>
        <small className="zl-muted">records only</small>
        <small className="zl-muted">{o.students_active} with an account</small>
      </div>

      {o.results_waiting ? (
        <ZSection title="Waiting for you" action="Open" onAction={() => go("SC03")}>
          <ZList><ZRow icon={ZI.award} title={`${o.results_waiting} set${o.results_waiting > 1 ? "s" : ""} of results`} sub="Review or approve before they are published" chev onClick={() => go("SC03")} /></ZList>
        </ZSection>
      ) : null}
      {o.guardian_links_waiting ? (
        <ZSection title="Families"><ZList>
          <ZRow icon={ZI.users} title={`${o.guardian_links_waiting} guardian${o.guardian_links_waiting > 1 ? "s" : ""} not confirmed yet`}
            sub="A student can only activate after their guardian confirms" chev onClick={() => go("SC01")} />
        </ZList></ZSection>
      ) : null}

      <ZSection title="Quick actions"><div className="zl-qa">
        {[["Students", ZI.users, () => go("SC01")], ["Attendance", ZI.check, () => go("SC02")], ["Results", ZI.award, () => go("SC03")], ["Notices", ZI.bell, () => go("SC04")]]
          .map(([l, ic, f]) => <button type="button" key={l} onClick={f}><i>{ic}</i>{l}</button>)}
      </div></ZSection>

      <ZSection title="This school" action="Set up" onAction={() => go("CA09")}><ZList>
        <ZRow icon={ZI.cap} title="Classes and subjects" sub={`${o.sections} section${o.sections === 1 ? "" : "s"} · ${o.year || "no year yet"}`} chev onClick={() => go("CA09")} />
        <ZRow icon={ZI.card} title="Fees" sub={`${rupees(o.fees?.open_amount)} open · ${rupees(o.fees?.recorded_amount)} recorded`} chev onClick={() => go("CA06")} />
        <ZRow icon={ZI.doc} title="Admissions" sub="Applications, reviews and enrollment" chev onClick={() => go("CA05")} />
      </ZList></ZSection>
      <p className="zl-sub">Your phone is enough. <button type="button" className="zk-link" style={{ fontWeight: 800 }} onClick={() => go("CAD1")}>Desktop console</button> is optional.</p>
      <BackLink back={back} depth={depth} />
    </>
  );
}

// ---- CA05 Admissions ---------------------------------------------------------------------------------------------------------------------------
// Applications recorded by the office and taken through a decision to enrolment. The public "apply from a link" page is not built
// (a non-member cannot yet see a school), so the share action says so instead of pretending.
export function CA05({ back, go, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA05" title="Admissions" onBack={back} s={s} ctx={ctx} go={go} right={<ZPreview>Records only</ZPreview>}>
      {({ api, current }) => <Admissions api={api} current={current} />}
    </SchoolGate>
  );
}

const ADM_WORD = { submitted: "New", under_review: "Reviewing", interview: "Interview", offered: "Offered", accepted: "Accepted", enrolled: "Enrolled", waitlisted: "Waiting list", rejected: "Declined", withdrawn: "Withdrawn" };
const ADM_NEXT = { submitted: [["under_review", "Start review"]], under_review: [["interview", "Interview"], ["offered", "Offer a place"], ["waitlisted", "Waiting list"], ["rejected", "Decline"]],
  interview: [["offered", "Offer a place"], ["waitlisted", "Waiting list"], ["rejected", "Decline"]], offered: [["accepted", "Accepted"], ["withdrawn", "Withdrawn"]],
  accepted: [["enrolled", "Enrol"]], waitlisted: [["offered", "Offer a place"], ["rejected", "Decline"]], enrolled: [], rejected: [], withdrawn: [] };

const STATUS_FILTERS = [
  ["", "All"],
  ["submitted", "New"],
  ["under_review", "Reviewing"],
  ["interview", "Interview"],
  ["offered", "Offered"],
  ["accepted", "Accepted"],
  ["enrolled", "Enrolled"],
];

function Admissions({ api, current }) {
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState(null);
  const [stateFilter, setStateFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const list = useAsk(() => api.admissions({ state: stateFilter || undefined }), [api.space, stateFilter]);
  const year = useAsk(() => api.years(), [api.space]);
  const active = (year.data?.years || []).find((y) => y.status === "active");
  const rawApps = list.data?.applications || [];
  const counts = list.data?.counts || {};
  const distinctClasses = Array.from(new Set(rawApps.map((a) => a.class).filter(Boolean)));
  const apps = classFilter ? rawApps.filter((a) => a.class?.toLowerCase().trim() === classFilter.toLowerCase().trim()) : rawApps;
  return (
    <>
      <ZSection title="Public page" action="Not built yet" onAction={() => setMsg("The public application page isn’t built yet — a family can’t find a school from outside it. Until then the office records applications here.")}>
        <ZCard>
          <b style={{ fontSize: 18 }}>{current?.name}</b>
          <p className="zl-sub" style={{ margin: "4px 0 12px", color: "var(--z-ink2)" }}>{active ? `Admissions ${active.name}` : "No academic year set up yet"}</p>
          <div className="rowf" style={{ justifyContent: "space-between" }}>
            <ZPill className="zl-pillbig">{apps.length ? `${apps.length} application${apps.length === 1 ? "" : "s"}` : "No applications yet"}</ZPill>
            <span className="zl-muted">{counts.enrolled ? `${counts.enrolled} enrolled` : ""}</span>
          </div>
        </ZCard>
      </ZSection>
      {msg ? <ZNote kind="info" icon={ZI.info}>{msg}</ZNote> : null}
      <div style={{ margin: "14px 0 8px" }}>
        <small style={{ display: "block", color: "var(--z-muted)", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
          STATUS FILTER
        </small>
        <ZChips
          scroll
          items={STATUS_FILTERS.map(([val, label]) => [val, counts[val] != null && val ? `${label} (${counts[val]})` : label])}
          value={stateFilter}
          onChange={setStateFilter}
        />
      </div>
      {distinctClasses.length > 1 && (
        <div style={{ marginBottom: 12 }}>
          <small style={{ display: "block", color: "var(--z-muted)", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
            CLASS FILTER
          </small>
          <ZChips
            scroll
            items={[["", "All classes"], ...distinctClasses.map((c) => [c, c])]}
            value={classFilter}
            onChange={setClassFilter}
          />
        </div>
      )}
      <ZSection title="Applications" action="Record one" onAction={() => setAdding(true)}>
        {list.loading ? <Loading rows={2} /> : list.err ? <ErrBox msg={reason(list.err)} onRetry={list.reload} r={{ key: "serverError" }} />
          : !apps.length ? <Empty icon={ZI.doc} title="No applications yet" text="Record the ones that come by phone, paper form or a visit to the office." action="Record one" onAction={() => setAdding(true)} />
            : <ZList>{apps.map((a) => (
              <ZRow key={a.code} avatar={initials(a.applicant_name)} title={a.applicant_name} sub={`${a.class} · ${a.guardian_relation} ${a.guardian_name}${a.admission_no ? ` · ${a.admission_no}` : ""}`}
                right={<span className={`zk-pill ${a.state === "enrolled" ? "solid" : a.state === "submitted" ? "" : "line"}`} style={{ padding: "7px 14px", fontSize: 13, borderRadius: 999, display: "inline-block" }}>{ADM_WORD[a.state] || a.state}</span>}
                onClick={() => setOpen(a)} />
            ))}</ZList>}
      </ZSection>
      <div style={{ marginTop: 12, marginBottom: 8 }}>
        <ZBtn icon={ZI.plus} onClick={() => setAdding(true)}>Record Application</ZBtn>
      </div>
      <ZBtn icon={ZI.share} kind="sec" onClick={() => setMsg("Sharing an application link isn’t built yet — families can’t apply from outside the school until the public page exists.")}>Share admissions link</ZBtn>
      {adding ? <AdmissionSheet api={api} onClose={() => { setAdding(false); list.reload(); }} /> : null}
      {open ? <DecisionSheet api={api} a={open} onClose={() => { setOpen(null); list.reload(); }} /> : null}
    </>
  );
}

function AdmissionSheet({ api, onClose }) {
  const [f, setF] = useState({ applicant_name: "", class: "", guardian_name: "", guardian_relation: "guardian", guardian_contact: "", note: "" });
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const up = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const handleSubmit = async () => {
    if (!api?.space) {
      setErr("School space is not active. Please select an active school.");
      return;
    }
    const name = f.applicant_name.trim();
    const cls = f.class.trim();
    const gName = f.guardian_name.trim();
    const phone = f.guardian_contact.replace(/\D/g, "");
    if (name.length < 2) {
      setErr("Enter the child's full name (at least 2 characters).");
      return;
    }
    if (!cls) {
      setErr("Enter the class applied for.");
      return;
    }
    if (gName.length < 2) {
      setErr("Enter the guardian's name (at least 2 characters).");
      return;
    }
    if (phone.length < 10) {
      setErr("Enter the guardian's 10-digit mobile number.");
      return;
    }

    setBusy(true);
    setErr(null);
    try {
      await api.recordAdmission({
        applicant_name: name,
        class: cls,
        guardian_name: gName,
        guardian_relation: f.guardian_relation,
        guardian_contact: f.guardian_contact.trim(),
        note: f.note.trim(),
      });
      onClose();
    } catch (e) {
      setErr(reason(e) || "Could not record application. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ZSheet title="Record an application" sub="What the family told the office. The guardian’s number is matched later, never stored." onClose={onClose}>
      <ZNote icon={ZI.shield}>{MONEY_NOTE} Admissions are recorded for roster preparation only (MONEY_DISABLED=true).</ZNote>
      {err ? (
        <div style={{ margin: "8px 0" }}>
          <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>
          <div style={{ marginTop: 6, display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="zk-link" style={{ fontSize: 13, fontWeight: 700 }} onClick={handleSubmit} disabled={busy}>Try again ↺</button>
          </div>
        </div>
      ) : null}
      <ZField label="Child’s name"><ZInput value={f.applicant_name} onChange={up("applicant_name")} placeholder="Full name" disabled={busy} /></ZField>
      <ZField label="Class applied for"><ZInput value={f.class} onChange={up("class")} placeholder="Class 6" disabled={busy} /></ZField>
      <ZField label="Guardian’s name"><ZInput value={f.guardian_name} onChange={up("guardian_name")} placeholder="Parent or guardian name" disabled={busy} /></ZField>
      <ZField label="Relation"><ZSeg items={[["mother", "Mother"], ["father", "Father"], ["guardian", "Guardian"]]} value={f.guardian_relation} onChange={(v) => setF((x) => ({ ...x, guardian_relation: v }))} /></ZField>
      <ZField label="Guardian’s mobile" hint="Kept only as a one-way hash."><ZInput value={f.guardian_contact} onChange={up("guardian_contact")} inputMode="numeric" placeholder="10-digit mobile" disabled={busy} /></ZField>
      <ZField label="Note"><ZInput value={f.note} onChange={up("note")} placeholder="Optional" disabled={busy} /></ZField>
      <ZBtn disabled={busy} onClick={handleSubmit}>{busy ? "Recording application…" : "Record application"}</ZBtn>
    </ZSheet>
  );
}

function DecisionSheet({ api, a, onClose }) {
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const [enrol, setEnrol] = useState({ admission_no: "", section: "A" });
  const [done, setDone] = useState(null);
  const act = async (to) => {
    setBusy(true); setErr(null);
    try {
      const out = await api.decideAdmission(a.code, to === "enrolled" ? { to, admission_no: enrol.admission_no, section: enrol.section.toUpperCase(), class: a.class } : { to });
      if (out.enrolled) setDone(out.enrolled); else onClose();
    } catch (e) { setErr(reason(e)); } finally { setBusy(false); }
  };
  const next = ADM_NEXT[a.state] || [];
  return (
    <ZSheet title={a.applicant_name} sub={`${a.class} · ${a.guardian_relation} ${a.guardian_name} · ${ADM_WORD[a.state]}`} onClose={onClose}>
      {err ? <ZNote kind="err" icon={ZI.alert}>{err}</ZNote> : null}
      {done ? <>
        <ZNote kind="shield">Enrolled as {done.admission_no} in {done.class} {done.section}. The guardian confirms with this code; only then can the student activate.</ZNote>
        <OneTimeCode code={done.invite_code} name={a.guardian_name} onDone={onClose} />
      </> : <>
        {a.note ? <p className="zl-sub" style={{ marginTop: 0 }}>{a.note}</p> : null}
        {a.state === "accepted" ? (
          <div className="zl-two2">
            <ZField label="Admission number"><ZInput value={enrol.admission_no} onChange={(e) => setEnrol((x) => ({ ...x, admission_no: e.target.value }))} placeholder="A-201" /></ZField>
            <ZField label="Section"><ZInput value={enrol.section} onChange={(e) => setEnrol((x) => ({ ...x, section: e.target.value }))} /></ZField>
          </div>
        ) : null}
        {next.length ? <div className="zl-two2" style={{ gridTemplateColumns: next.length > 2 ? "1fr 1fr" : undefined }}>
          {next.map(([to, label]) => <ZBtn key={to} kind={/rejected|withdrawn|waitlisted/.test(to) ? "sec" : "pri"} disabled={busy} onClick={() => act(to)}>{label}</ZBtn>)}
        </div> : <ZNote kind="info" icon={ZI.info}>This application is closed.</ZNote>}
        <p className="zl-sub">Offers, declines and enrolment are decisions — only the principal or correspondent can make them.</p>
      </>}
    </ZSheet>
  );
}

// ---- CA06 Fees (records only; no payment can be taken) --------------------------------------------------------------------------------------
export function CA06({ go, back, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA06" title="Fees" onBack={back} s={s} ctx={ctx} go={go} right={<ZPreview>Records only</ZPreview>}>
      {({ api }) => <Fees api={api} go={go} />}
    </SchoolGate>
  );
}

function Fees({ api, go }) {
  const [tab, setTab] = useState("issued");
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const sum = useAsk(() => api.overview(), [api.space]);
  const list = useAsk(() => api.fees({ status: tab }), [api.space, tab]);
  const record = async (code, as) => {
    setBusy(code); setMsg(null);
    try { await api.recordFee(code, as); list.reload(); sum.reload(); setMsg(null); }
    catch (e) { setMsg(reason(e)); }
    finally { setBusy(null); }
  };
  return (
    <>
      <ZCard>
        <div className="zl-feehd">
          <div><small>Recorded as paid</small><div className="zl-fee">{rupees(sum.data?.fees?.recorded_amount)}</div></div>
          <div style={{ textAlign: "right" }}><small>Still open</small><b style={{ fontSize: 19 }}>{rupees(sum.data?.fees?.open_amount)}</b></div>
        </div>
        <ZProgress pct={share(sum.data)} />
        <p className="zl-muted" style={{ margin: "8px 0 10px" }}>{sum.data ? `${sum.data.fees.open} record${sum.data.fees.open === 1 ? "" : "s"} still open` : " "}</p>
        <ZNote kind="info" icon={ZI.info}>{MONEY_NOTE}</ZNote>
      </ZCard>
      <ZSeg items={[["issued", "Open"], ["paid_offline_recorded", "Paid offline"], ["waived", "Waived"]]} value={tab} onChange={setTab} />
      {msg ? <ZNote kind="err" icon={ZI.alert}>{msg}</ZNote> : null}
      {list.loading ? <Loading rows={2} /> : list.err ? <ErrBox msg={reason(list.err)} onRetry={list.reload} r={{ key: "serverError" }} />
        : !list.data.fees.length ? <Empty icon={ZI.card} title="Nothing here" text={tab === "issued" ? "No fee records are open." : "Nothing recorded under this heading yet."} />
          : <ZList>{list.data.fees.map((f) => (
            <ZRow key={f.code} avatar={initials(f.name)} title={`${f.name} · ${f.term}`}
              sub={`${rupees(f.amount)}${f.due_on ? ` · due ${f.due_on}` : ""}`}
              right={tab === "issued"
                ? <div className="zl-two2" style={{ gap: 6 }}>
                  <Btn disabled={busy === f.code} onClick={() => record(f.code, "paid_offline_recorded")}>Paid</Btn>
                  <Btn disabled={busy === f.code} onClick={() => record(f.code, "waived")}>Waive</Btn>
                </div>
                : <span className="zl-muted" style={{ fontWeight: 700 }}>{f.status === "waived" ? "Waived" : "Recorded"}</span>} />
          ))}</ZList>}
      <p className="zl-sub">Fee records are private to the school and the child’s own guardian. Students never see them.</p>
      <div className="zl-two2"><ZBtn kind="sec" onClick={() => go("CA04")}>Console</ZBtn><ZBtn onClick={() => go("SC01")}>Students</ZBtn></div>
    </>
  );
}
const share = (o) => {
  const paid = Number(o?.fees?.recorded_amount || 0); const open = Number(o?.fees?.open_amount || 0);
  return paid + open ? Math.round((paid / (paid + open)) * 100) : 0;
};

// ---- CA07 Guardian: School today -------------------------------------------------------------------------------------------------------------
export function CA07({ back, depth, ctx, go }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA07" kicker="GUARDIAN" title="School today" s={s} ctx={ctx} go={go} back={back}>
      {({ api }) => <Guardian api={api} ctx={ctx} back={back} depth={depth} />}
    </SchoolGate>
  );
}

function Guardian({ api, ctx, back, depth }) {
  const [childCode, setChild] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [openNote, setOpenNote] = useState(null);
  useEffect(() => { setChild(null); }, [api.space]);
  const kids = useAsk(() => api.myChildren(), [api.space]);
  const childRows = kids.data?.children || [];
  const code = childCode && childRows.some((c) => c.link === childCode)
    ? childCode : childRows[0]?.link || null;
  const day = useAsk(() => api.child(code), [api.space, code], { enabled: Boolean(code) });
  const dayKey = `${api.space}:${code || "none"}`;
  const [resolvedDayKey, setResolvedDayKey] = useState(null);
  const requestKey = useRef(dayKey);
  useEffect(() => {
    if (requestKey.current !== dayKey) { requestKey.current = dayKey; return; }
    if (code && !day.loading && !day.err && day.data) setResolvedDayKey(dayKey);
  }, [code, day.loading, day.err, day.data, dayKey]);
  useEffect(() => {
    if (childCode && kids.data && !childRows.some((c) => c.link === childCode)) setChild(null);
  }, [childCode, kids.data]);
  if (kids.loading) return <Loading rows={3} />;
  if (kids.err) return <ErrBox msg={reason(kids.err)} onRetry={kids.reload} r={{ key: "serverError" }} />;
  const children = childRows;
  if (!children.length) {
    return <Empty icon={ZI.users} title="No child is linked to you here"
      text="The school proposes the link from its roster and gives you a one-time code. Once you confirm it, you’ll see your child’s day here." />;
  }
  const child = children.find((c) => c.link === code) || children[0];
  // useAsk intentionally retains the last result during refresh. Never show a prior child’s
  // consent-filtered records while the newly selected child is loading or has been denied.
  const d = day.loading || day.err || resolvedDayKey !== dayKey ? null : day.data;
  const withheld = d?.withheld || [];
  const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return (
    <>
      <div className="rowf" style={{ justifyContent: "space-between", gap: 12 }}>
        {children.length > 1 ? <ZSeg items={children.map((c) => [c.link, c.name.split(" ")[0]])} value={code} onChange={setChild} /> : <span />}
        <ZBtn kind="sec" full={false} onClick={() => { kids.reload(); day.reload(); }}>Refresh</ZBtn>
      </div>
      <ZCard>
        <div className="rowf" style={{ justifyContent: "space-between" }}>
          <ZRow avatar={initials(child.name)} title={`${child.name} · ${child.class || ""} ${child.section || ""}`} sub={child.status === "active" ? "Has their own HOWDI account" : "Not activated yet"} tile={false} className="" />
          <span className="zl-muted">{d?.date || today()}</span>
        </div>
        {day.err?.status === 401 ? <Empty icon={ZI.lock} title="Your session has expired" text="Sign in again to continue to your child’s school dashboard."
          action="Sign in" onAction={() => ctx.requireLogin?.()} />
          : day.err?.status === 403 || day.err?.code === "NOT_ALLOWED" || day.err?.code === "FORBIDDEN" ? <Empty icon={ZI.lock} title="You can’t view these school records" text="The current guardian permissions do not allow access to this child’s records." />
            : day.err?.status === 404 || day.err?.code === "NOT_FOUND" ? <Empty icon={ZI.users} title="This child link is no longer available" text="Refresh the linked children list to check the current guardian access."
              action="Refresh children" onAction={kids.reload} />
              : day.err ? <ErrBox msg={reason(day.err)} onRetry={day.reload} r={{ key: "serverError" }} /> : day.loading || !d ? <Loading rows={1} /> : (
          <div className="grid2" style={{ marginTop: 10 }}>
            <Tile icon={ZI.check} title={d.attendance ? label(d.attendance.today) : "Attendance off"} sub={d.attendance ? `${pct(d.attendance.month.percent)} this month` : "You turned this off"} />
            <Tile icon={ZI.book}
              title={Array.isArray(d.homework) ? `Homework ${d.homework.length}` : withheld.includes("homework") ? "Homework off" : child.section ? "Homework unavailable" : "No class linked"}
              sub={Array.isArray(d.homework) ? (d.homework[0]?.subject_name || d.homework[0]?.subject || "nothing due") : withheld.includes("homework") ? "You turned this off" : child.section ? "The school did not return homework data" : "Ask the school to link a class section"} />
          </div>
        )}
      </ZCard>

      {d?.timetable ? (
        <ZSection title={`Today’s timetable${weekday[d.timetable.weekday] ? ` · ${weekday[d.timetable.weekday]}` : ""}`}>
          {d.timetable.periods?.length ? <ZList>{d.timetable.periods.map((p, i) => (
            <ZRow key={`${p.period ?? i}-${p.subject}`} icon={ZI.calendar}
              title={p.subject_name || p.subject || `Period ${p.period ?? i + 1}`}
              sub={`${p.starts_at || "Time not set"}${p.ends_at ? `–${p.ends_at}` : ""}${p.room ? ` · ${p.room}` : ""}`} />
          ))}</ZList> : <Empty icon={ZI.calendar} title="No classes scheduled today" text="There are no timetable periods for this day." />}
        </ZSection>
      ) : null}

      {Array.isArray(d?.homework) ? (
        <ZSection title="Homework">
          {d.homework.length ? <ZList>{d.homework.map((h) => {
            const submission = h.submission == null ? "Not submitted"
              : ({ submitted: "Submitted", reviewed: "Reviewed", returned: "Returned for changes" })[h.submission] || "Status unavailable";
            return <ZRow key={h.code} icon={ZI.book} title={h.title}
              sub={`${h.subject_name || h.subject || "Schoolwork"}${h.due_on ? ` · Due ${h.due_on}` : ""}${h.details ? ` · ${h.details}` : ""}`}
              right={<span className="zl-muted" style={{ fontWeight: 600 }}>{submission}</span>} />;
          })}</ZList> : <Empty icon={ZI.book} title="No homework listed" text="There is no homework due for this child right now." />}
        </ZSection>
      ) : withheld.includes("homework") ? <ZNote kind="info" icon={ZI.lock}>Homework is hidden because this sharing permission is off.</ZNote> : null}

      {Array.isArray(d?.notes) ? (
        <ZSection title="Study materials">
          {d.notes.length ? <ZList>{d.notes.map((note) => <div key={note.code}>
            <ZRow icon={ZI.doc} title={note.title} sub={`${note.subject_name || note.subject || "School material"}${note.kind === "exam" ? " · exam preparation" : ""}`}
              chev onClick={() => setOpenNote(openNote === note.code ? null : note.code)} />
            {openNote === note.code ? <ZCard><p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{note.body}</p></ZCard> : null}
          </div>)}</ZList> : <Empty icon={ZI.doc} title="No study materials yet" text="Your school has not published materials for this class." />}
        </ZSection>
      ) : null}

      {Array.isArray(d?.results) ? (
        <ZSection title="Published results">
          {d.results.length ? <ZList>{d.results.map((x) => <ZRow key={`${x.subject}-${x.name}`} icon={ZI.award} title={`${x.subject} · ${x.name}`}
            sub={x.score == null ? "Absent" : `${x.score} of ${x.max_marks}`} />)}</ZList>
            : <Empty icon={ZI.award} title="No published results yet" text="Only results published by the school appear here." />}
        </ZSection>
      ) : withheld.includes("marks") ? <ZNote kind="info" icon={ZI.lock}>Published results are hidden because this sharing permission is off.</ZNote> : null}

      {Array.isArray(d?.notices) ? (
        <ZSection title="From school">
          {d.notices.length ? <ZList>{d.notices.map((n, i) => <ZRow key={i} icon={ZI.bell} title={n.title} sub={n.body} right={<span className="zl-muted" style={{ fontWeight: 500 }}>Notice</span>} />)}</ZList>
            : <Empty icon={ZI.bell} title="No notices yet" text="Your school has not published a notice for this class." />}
        </ZSection>
      ) : null}

      <ZList>
        {d?.fees?.items?.length ? d.fees.items.map((f) => (
          <ZRow key={f.code} icon={ZI.card} title={`${f.term} · ${rupees(f.amount)}`}
            sub={f.status === "issued" ? `Due ${f.due_on || "—"} · pay at the school office` : f.status === "waived" ? "Waived" : "Recorded as paid"}
            right={<span className="zl-muted" style={{ fontWeight: 600 }}>{f.status === "issued" ? "Open" : "Done"}</span>} />
        )) : null}
        <ZRow icon={ZI.shield} title="What the school may share with you" sub={`${Object.values(child.consent || {}).filter(Boolean).length} of 5 permissions on`} chev onClick={() => setSheet(true)} />
      </ZList>
      {withheld.length ? <p className="zl-sub">Not shown because you turned it off: {withheld.join(", ")}.</p> : null}
      {!d?.fees ? <p className="zl-sub">Fee records are hidden because that permission is off.</p> : <p className="zl-sub">{MONEY_NOTE}</p>}

      {sheet && <ConsentSheet api={api} child={child} onClose={() => { setSheet(false); kids.reload(); day.reload(); }} />}
      <BackLink back={back} depth={depth} />
    </>
  );
}
const Tile = ({ icon, title, sub }) => (
  <div className="zk-stat" style={{ background: "var(--z-soft)", border: 0, flexDirection: "row", gap: 10, alignItems: "center" }}>
    <span style={{ color: "var(--z-cobalt)" }}>{icon}</span>
    <span className="zk-rt"><b style={{ fontSize: 14.5 }}>{title}</b><small>{sub}</small></span>
  </div>
);
const label = (today_) => {
  if (!today_ || !today_.length) return "Not marked yet";
  const s = today_[0].status;
  return s === "present" ? "Present" : s === "late" ? "Late" : s === "excused" ? "Excused" : "Absent";
};

// The guardian's own permissions. Each switch is a decision recorded with its date — and it can be turned off again at any time.
function ConsentSheet({ api, child, onClose }) {
  const [state, setState] = useState(child.consent || {});
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(null);
  const set = async (scope, granted) => {
    setBusy(scope); setErr(null);
    try { await api.setConsent(child.link, { scope, granted }); setState((s) => ({ ...s, [scope]: granted })); }
    catch (e) { setErr(reason(e)); }
    finally { setBusy(null); }
  };
  const rows = [["attendance", "Attendance", "Whether your child was in school"], ["homework", "Homework", "What has been set and when it is due"],
    ["marks", "Results", "Published marks only"], ["fees", "Fee records", "What the school has recorded"],
    ["messaging", "Messages from teachers", "Only teachers at this school"]];
  return (
    <ZSheet title={`What ${child.name.split(" ")[0]}’s school may share with you`} sub="You can change any of these at any time. Turning one off takes effect immediately." onClose={onClose}>
      {err ? <ZNote kind="err" icon={ZI.alert}>{err}</ZNote> : null}
      <div className="zk-card zk-list">
        {rows.map(([scope, title, sub]) => (
          <div key={scope} className="zk-row" style={{ alignItems: "center" }}>
            <span className="zk-rt"><b>{title}</b><small>{sub}</small></span>
            <ZCheck checked={!!state[scope]} disabled={busy === scope} onChange={(v) => set(scope, v)}>{" "}</ZCheck>
          </div>
        ))}
      </div>
      <ZNote kind="shield">Your child’s school record is visible to you only through this link. Nobody outside the school can message your child.</ZNote>
      <ZBtn onClick={onClose}>Done</ZBtn>
    </ZSheet>
  );
}

// ---- CA08 Student: My school -------------------------------------------------------------------------------------------------------------------
export function CA08({ back, depth, ctx, go }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA08" kicker="MY SCHOOL" title="Today" sub="Only your teachers and classmates can message you." s={s} ctx={ctx} go={go} back={back}>
      {({ api }) => <StudentDay api={api} ctx={ctx} back={back} depth={depth} go={go} />}
    </SchoolGate>
  );
}

function StudentDay({ api, ctx, back, depth, go }) {
  const r = useAsk(() => api.myToday(), [api.space]);
  const [done, setDone] = useState({});
  if (r.loading) return <Loading rows={3} />;
  if (r.err) {
    if (r.err?.status === 401) {
      return <Empty icon={ZI.lock} title="Your session has expired" text="Sign in again to continue to your school dashboard."
        action="Sign in" onAction={() => ctx.requireLogin?.()} />;
    }
    const notAStudent = r.err?.status === 404 || r.err?.code === "NOT_ALLOWED";
    return notAStudent
      ? <Empty icon={ZI.cap} title="This is the student view" text="You’re in this school in another role. Your own screens are on the school console." />
      : r.err?.status === 403
        ? <Empty icon={ZI.lock} title="You don’t have access to the student dashboard" text="Your school role does not include permission to view this student record." />
      : <ErrBox msg={reason(r.err)} onRetry={r.reload} r={{ key: "serverError" }} />;
  }
  const d = r.data;
  const homework = Array.isArray(d.homework) ? d.homework : [];
  const homeworkToDo = homework.filter((hw) => hw.submission == null || hw.submission === "returned").length;
  const openHomework = (hw) => hw?.code
    ? go("STU002", { code: hw.code, sessionBoundary: ctx.sessionBoundary })
    : go("STU002");
  return (
    <>
      <ZCard>
        <div className="rowf" style={{ justifyContent: "space-between" }}>
          <span className="zk-rt"><b style={{ fontSize: 17 }}>{d.student.name}</b><small>{d.student.class} {d.student.section} · {d.student.admission_no}</small></span>
          <ZPill>{label(d.attendance?.today)}</ZPill>
        </div>
      </ZCard>

      <ZSection title={`Timetable · ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.timetable?.weekday ?? 0]}`}>
        {d.timetable?.periods?.length ? <ZList>{d.timetable.periods.map((p) => <ZRow key={p.period} tile={false} icon={<span className="zl-time">{p.starts_at}</span>} title={p.subject_name} sub={`Period ${p.period} · until ${p.ends_at}${p.room ? ` · ${p.room}` : ""}`} />)}</ZList>
          : <ZCard><p className="zl-muted">No classes are timetabled for today.</p></ZCard>}
      </ZSection>

      {d.subjects?.length ? (
        <ZSection title="Your subjects"><ZList>
          {d.subjects.map((s) => <ZRow key={s.code} tile={false} icon={<span className="zl-time" style={{ width: 52, fontSize: 13 }}>{s.code}</span>} title={s.name} />)}
        </ZList></ZSection>
      ) : null}

      <ZSection title="Homework" action={homework.length ? (homeworkToDo ? `${homeworkToDo} to do` : "submitted") : "nothing due"} onAction={homeworkToDo ? () => openHomework(homework.find((hw) => hw.submission == null || hw.submission === "returned")) : undefined}>
        {homework.length ? <ZCard pad={false}>
          {homework.map((hw, i) => (
            <div key={`${hw.subject}-${i}`} className="zl-hw">
              {/* ticking is a private reminder on this device; the school does not collect it */}
              <ZCheck checked={!!done[i]} onChange={(v) => setDone((x) => ({ ...x, [i]: v }))}>{hw.subject} · {hw.title}</ZCheck>
              <div className="rowf" style={{ gap: 8 }}>
                <span className="zl-muted">{hw.due_on}</span>
                {hw.submission != null && <ZPill>{({ submitted: "Submitted", returned: "Returned", reviewed: "Reviewed" })[hw.submission] || "Status unavailable"}</ZPill>}
                {hw.code && (hw.submission == null || hw.submission === "returned") && <button type="button" className="zk-link" style={{ fontSize: 13, fontWeight: 700 }} onClick={() => openHomework(hw)}>{hw.submission === "returned" ? "Resubmit" : "Submit"}</button>}
              </div>
            </div>
          ))}
        </ZCard> : <Empty icon={ZI.book} title="Nothing due" text="No homework is waiting for you right now." />}
      </ZSection>

      {d.results?.length ? (
        <ZSection title="Results"><ZList>
          {d.results.map((x) => <ZRow key={`${x.subject}-${x.name}`} icon={ZI.award} title={`${x.subject} · ${x.name}`} sub={x.score == null ? "Absent" : `${x.score} of ${x.max_marks}`} />)}
        </ZList></ZSection>
      ) : null}

      {d.notes?.length ? <ZSection title="Notes and exam prep"><ZList>{d.notes.slice(0, 5).map((n) => <ZRow key={n.code} icon={ZI.doc} title={n.title} sub={`${n.subject_name}${n.kind === "exam" ? " · exam prep" : ""}`} />)}</ZList></ZSection> : null}

      {d.notices?.length ? (
        <ZSection title="Notices"><ZList>{d.notices.map((n, i) => <ZRow key={i} icon={ZI.bell} title={n.title} sub={n.body} />)}</ZList></ZSection>
      ) : null}

      <p className="zl-sub">Ticking homework is just for you — it stays on this device.</p>
      <BackLink back={back} depth={depth} />
    </>
  );
}

// ---- CA01 Campus today / CA02 Exam notes / CA03 Faculty tools: real, from the School records (timetable, homework, notes). No live class, QR or sample data here. ----------
export function CA01({ back, depth, ctx, go }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA01" kicker="CAMPUS" title="Today" sub="Your timetable, homework and notes from your school." s={s} ctx={ctx} go={go} back={back}>
      {({ api }) => <StudentDay api={api} ctx={ctx} back={back} depth={depth} go={go} />}
    </SchoolGate>
  );
}
export function CA02({ back, ctx, go }) {
  const s = useSchool(ctx); const [q, setQ] = useState(""); const [open, setOpen] = useState(null);
  return (
    <SchoolGate id="CA02" title="Exam notes" onBack={back} s={s} ctx={ctx} go={go} back={back}>
      {({ api }) => <ExamNotes api={api} ctx={ctx} q={q} setQ={setQ} open={open} setOpen={setOpen} />}
    </SchoolGate>
  );
}
function ExamNotes({ api, ctx, q, setQ, open, setOpen }) {
  const r = useAsk(() => api.myToday(), [api.space]);
  if (r.loading) return <Loading rows={3} />;
  if (r.err) {
    if (r.err?.status === 401) {
      return <Empty icon={ZI.lock} title="Your session has expired" text="Sign in again to continue to your school notes."
        action="Sign in" onAction={() => ctx.requireLogin?.()} />;
    }
    // A role/route denial means this screen is not available to the current school member.
    // Network, server and session failures must remain retryable instead of looking like an empty role view.
    const studentViewOnly = r.err?.status === 404 || r.err?.code === "NOT_ALLOWED";
    return studentViewOnly
      ? <Empty icon={ZI.cap} title="This is the student view" text="Notes appear here for students of a school. Teachers publish notes from Study notes." />
      : r.err?.status === 403
        ? <Empty icon={ZI.lock} title="You don’t have access to exam notes" text="Your school role does not include permission to view these notes." />
      : <ErrBox msg={reason(r.err)} onRetry={r.reload} r={{ key: "serverError" }} />;
  }
  const all = r.data.notes || []; const rows = all.filter((n) => `${n.title} ${n.subject_name} ${n.body}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <ZNote kind="info" icon={ZI.info}><span>Notes published by your teachers. Notifications are not paused by this screen.</span></ZNote>
    <input className="zk-input" aria-label="Search notes" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
    {rows.length ? <ZList>{rows.map((n) => <div key={n.code}><ZRow icon={ZI.doc} title={n.title} sub={`${n.subject_name}${n.kind === "exam" ? " · exam prep" : ""}`} chev onClick={() => setOpen(open === n.code ? null : n.code)} />{open === n.code && <ZCard><p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p></ZCard>}</div>)}</ZList>
      : <Empty icon={ZI.doc} title={all.length ? "No notes match" : "No notes yet"} text={all.length ? "Try another word." : "Your teachers haven't published any notes for your class."} />}
  </>;
}
export function CA03({ back, ctx, go }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA03" title="Teaching tools" onBack={back} s={s} ctx={ctx} go={go} back={back}>
      {({ api }) => <FacultyTools api={api} go={go} />}
    </SchoolGate>
  );
}

function FacultyTools({ api, go }) {
  const access = useAsk(() => api.roles(), [api.space]);
  if (access.loading) return <Loading rows={2} />;
  if (access.err) return <ErrBox msg={reason(access.err)} onRetry={access.reload} r={{ key: "serverError" }} />;
  const mine = new Set(access.data?.you || []);
  const capabilities = new Set((access.data?.roles || []).filter((r) => mine.has(r.code)).flatMap((r) => r.capabilities || []));
  const actions = [
    ...(capabilities.has("attendance.mark") ? [["Attendance", ZI.check, "Roll call for your class", "SC02"]] : []),
    ...(capabilities.has("homework.view") || capabilities.has("homework.manage") ? [["Homework and assignments", ZI.book, "Set work and review submissions where permitted", "EDU016"]] : []),
    ...(capabilities.has("homework.view") || capabilities.has("homework.manage") ? [["Study notes and exam prep", ZI.doc, "View or publish class materials where permitted", "STU007"]] : []),
    ...(capabilities.has("homework.view") || capabilities.has("school.structure") ? [["Timetable", ZI.calendar, "View or manage the weekly timetable where permitted", "INS003"]] : []),
  ];
  if (!actions.length) return <Empty icon={ZI.lock} title="No teaching tools are available to your current school role" text="School permissions determine which classroom actions you can open." />;
  return <>
    {capabilities.has("attendance.mark") ? <ZNote kind="info" icon={ZI.info}><span>Live QR attendance and live classes are not available. Mark attendance by roll call instead.</span></ZNote> : null}
    <ZList>{actions.map(([title, icon, sub, destination]) => <ZRow key={destination} icon={icon} title={title} sub={sub} chev onClick={() => go(destination)} />)}</ZList>
  </>;
}

// ---- CA09 Set up your school -----------------------------------------------------------------------------------------------------------------
export function CA09({ back, go, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CA09" title="Set up your school" onBack={back} s={s} ctx={ctx} go={go}>
      {({ api }) => <SetUp api={api} go={go} />}
    </SchoolGate>
  );
}

function SetUp({ api, go }) {
  const years = useAsk(() => api.years(), [api.space]);
  const classes = useAsk(() => api.classes(), [api.space]);
  const access = useAsk(() => api.roles(), [api.space]);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", starts_on: "", ends_on: "", label: "", section: "A", code: "", subject: "" });
  const up = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const run = async (fn) => {
    setBusy(true); setErr(null);
    try { await fn(); years.reload(); classes.reload(); }
    catch (e) { setErr(reason(e)); }
    finally { setBusy(false); }
  };
  const active = (years.data?.years || []).find((y) => y.status === "active");
  const canEditStructure = (access.data?.roles || []).some((r) => (access.data.you || []).includes(r.code) && r.capabilities?.includes("school.structure"));
  const structureReadLoading = years.loading || classes.loading;
  const structureReadError = years.err || classes.err;
  const list = classes.data?.classes || [];
  const steps = [
    ["Academic year", active ? active.name : "", active ? "done" : "cur"],
    ["Classes and sections", list.length ? `${list.length} class${list.length === 1 ? "" : "es"}` : "", active ? (list.length ? "done" : "cur") : ""],
    ["Subjects", "", list.length ? "cur" : ""],
    ["Staff and students", "", ""],
    ["Hand out the codes", "", ""],
  ];
  return (
    <>
      {err ? <ZNote kind="err" icon={ZI.alert}>{err}</ZNote> : null}
      {access.loading ? <ZNote kind="info" icon={ZI.info}>Checking whether your school role can change its structure…</ZNote>
        : access.err ? <ZNote kind="err" icon={ZI.alert}>Could not confirm school structure access. {reason(access.err)} <button type="button" className="zk-link" onClick={access.reload}>Retry</button></ZNote>
          : !canEditStructure ? <ZNote kind="info" icon={ZI.lock}>You can view school setup, but creating or activating years, classes, sections and subjects requires structure access.</ZNote> : null}
      {structureReadLoading ? <ZNote kind="info" icon={ZI.info}>Loading the current academic year and classes…</ZNote>
        : structureReadError ? <ZNote kind="err" icon={ZI.alert}>Could not load this school’s current structure. {reason(structureReadError)} <button type="button" className="zk-link" onClick={() => { years.reload(); classes.reload(); }}>Retry</button></ZNote> : null}
      <ZList className="zl-steplist">{steps.map(([t, r, st], i) => (
        <ZRow key={t} tile={false} icon={<span className={`zl-n ${st}`}>{st === "done" ? ZI.check : i + 1}</span>}
          title={<span style={{ fontWeight: st === "cur" ? 800 : 600 }}>{t}</span>} right={r ? <span className="zl-muted" style={{ fontWeight: 700 }}>{r}</span> : null} />
      ))}</ZList>

      {!access.loading && !access.err && !structureReadLoading && !structureReadError && canEditStructure && !active ? (
        <ZCard>
          <b style={{ fontSize: 17 }}>Start the academic year</b>
          <p className="zl-muted" style={{ margin: "4px 0 12px" }}>Everything else hangs off the year, so this comes first.</p>
          <ZField label="Year"><ZInput value={form.name} onChange={up("name")} placeholder="2027-28" /></ZField>
          <div className="zl-two2">
            <ZField label="Starts"><ZInput type="date" value={form.starts_on} onChange={up("starts_on")} /></ZField>
            <ZField label="Ends"><ZInput type="date" value={form.ends_on} onChange={up("ends_on")} /></ZField>
          </div>
          <ZBtn disabled={busy} onClick={() => run(async () => { await api.createYear({ name: form.name, starts_on: form.starts_on, ends_on: form.ends_on }); await api.activateYear(form.name); })}>
            Create and make it active
          </ZBtn>
        </ZCard>
      ) : !access.loading && !access.err && !structureReadLoading && !structureReadError && canEditStructure ? (
        <>
          <ZCard>
            <b style={{ fontSize: 17 }}>Add a class and its section</b>
            <div className="zl-two2">
              <ZField label="Class"><ZInput value={form.label} onChange={up("label")} placeholder="Class 8" /></ZField>
              <ZField label="Section"><ZInput value={form.section} onChange={up("section")} placeholder="A" /></ZField>
            </div>
            <ZBtn kind="sec" disabled={busy} onClick={() => run(async () => {
              await api.createClass({ label: form.label }).catch((e) => { if (e.code !== "ALREADY_EXISTS") throw e; });
              await api.createSection({ class: form.label, name: (form.section || "A").toUpperCase() });
            })}>Add</ZBtn>
          </ZCard>
          <ZCard>
            <b style={{ fontSize: 17 }}>Add a subject</b>
            <div className="zl-two2">
              <ZField label="Code"><ZInput value={form.code} onChange={up("code")} placeholder="MATH" /></ZField>
              <ZField label="Name"><ZInput value={form.subject} onChange={up("subject")} placeholder="Mathematics" /></ZField>
            </div>
            <ZBtn kind="sec" disabled={busy} onClick={() => run(() => api.createSubject({ code: (form.code || "").toUpperCase(), name: form.subject }))}>Add</ZBtn>
          </ZCard>
        </>
      ) : null}

      {list.length ? (
        <ZSection title="Classes"><ZList>
          {list.map((c) => <ZRow key={c.label} icon={ZI.cap} title={c.label}
            sub={c.sections.length ? c.sections.map((x) => `${x.name} (${x.students})`).join(" · ") : "no sections yet"} />)}
        </ZList></ZSection>
      ) : null}

      <StaffAssignments api={api} classes={list} />

      <ZSection title="People" action="Import a list" onAction={() => go("SC01")}><ZList>
        <ZRow icon={ZI.users} title="Staff and students" sub="Upload a list, correct it, then hand out one-time codes" chev onClick={() => go("SC01")} />
      </ZList></ZSection>
      <p className="zl-sub">Nobody is given a password. Each person joins with their own HOWDI account and a one-time code, and a student only after their guardian confirms.</p>
    </>
  );
}

// Staff assignment is exposed only after the server confirms the selected school's structure capability.
// The member picker contains public handles for active staff in this school; it never searches outside the tenant.
function StaffAssignments({ api, classes }) {
  const access = useAsk(() => api.roles(), [api.space]);
  const canEdit = (access.data?.roles || []).some((r) => (access.data.you || []).includes(r.code) && r.capabilities?.includes("school.structure"));
  const members = useAsk(() => api.members(), [api.space], { enabled: canEdit });
  const subjects = useAsk(() => api.subjects(), [api.space], { enabled: canEdit });
  const sections = classes.flatMap((c) => (c.sections || []).map((s) => ({ key: `${c.label}|${s.name}`, label: `${c.label} · ${s.name}`, class: c.label, section: s.name })));
  const [section, setSection] = useState("");
  const selected = sections.find((s) => s.key === section) || sections[0];
  const [classTeacher, setClassTeacher] = useState("");
  const [subject, setSubject] = useState("");
  const [subjectTeacher, setSubjectTeacher] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null);
  const staff = (members.data?.members || []).filter((m) => m.status === "active" && m.handle && !["student", "guardian"].includes(m.role));
  const assign = async (kind) => {
    if (busy || !selected) return;
    setBusy(kind); setMessage(null);
    try {
      if (kind === "class") await api.setClassTeacher({ class: selected.class, section: selected.section, teacher: classTeacher || null });
      else await api.assignSubject({ class: selected.class, section: selected.section, subject, teacher: subjectTeacher || null });
      setMessage({ ok: true, text: kind === "class" ? "Class teacher assignment saved." : "Subject teacher assignment saved." });
    } catch (e) { setMessage({ ok: false, text: reason(e) }); }
    finally { setBusy(""); }
  };
  if (access.loading) return <ZCard><p>Checking school structure access…</p></ZCard>;
  if (access.err) return <ZNote kind="err" icon={ZI.alert}>Could not confirm who may assign staff. {reason(access.err)} <button type="button" className="zk-link" onClick={access.reload}>Retry</button></ZNote>;
  if (!canEdit) return <ZNote kind="info" icon={ZI.info}>Staff assignment is available to school members with structure access.</ZNote>;
  if (members.loading || subjects.loading) return <ZCard><p>Loading this school's active staff and subjects…</p></ZCard>;
  if (members.err || subjects.err) return <ZNote kind="err" icon={ZI.alert}>Could not load staff assignment options. {reason(members.err || subjects.err)} <button type="button" className="zk-link" onClick={() => { members.reload(); subjects.reload(); }}>Retry</button></ZNote>;
  if (!sections.length) return <ZCard><b>Assign teachers</b><p className="zl-muted">Add a class section first.</p></ZCard>;
  return <ZSection title="Staff assignments">
    <ZCard><b>Assign a class teacher</b><p className="zl-muted">Staff are selected by their public @handle from this school's active members.</p>
      <ZField label="Class and section"><select className="zk-input" value={selected.key} onChange={(e) => { setSection(e.target.value); setClassTeacher(""); setSubject(""); setSubjectTeacher(""); setMessage(null); }}>{sections.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></ZField>
      <ZField label="Class teacher"><select className="zk-input" value={classTeacher} onChange={(e) => setClassTeacher(e.target.value)}><option value="">Choose staff member</option>{staff.map((m) => <option key={`${m.handle}:${m.role}`} value={m.handle}>@{m.handle} · {m.role_label || m.role}</option>)}</select></ZField>
      <ZBtn kind="sec" disabled={busy !== "" || !classTeacher} onClick={() => assign("class")}>{busy === "class" ? "Saving…" : "Save class teacher"}</ZBtn>
    </ZCard>
    <ZCard><b>Assign a subject teacher</b>
      <ZField label="Subject"><select className="zk-input" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Choose subject</option>{(subjects.data?.subjects || []).map((s) => <option key={s.code} value={s.code}>{s.name} · {s.code}</option>)}</select></ZField>
      <ZField label="Subject teacher"><select className="zk-input" value={subjectTeacher} onChange={(e) => setSubjectTeacher(e.target.value)}><option value="">Choose staff member</option>{staff.map((m) => <option key={`${m.handle}:${m.role}`} value={m.handle}>@{m.handle} · {m.role_label || m.role}</option>)}</select></ZField>
      <ZBtn kind="sec" disabled={busy !== "" || !subject || !subjectTeacher} onClick={() => assign("subject")}>{busy === "subject" ? "Saving…" : "Save subject teacher"}</ZBtn>
    </ZCard>
    {message && <ZNote kind={message.ok ? "info" : "err"} icon={message.ok ? ZI.check : ZI.alert} role="status">{message.text}</ZNote>}
    {!staff.length && <ZNote kind="info">No active staff handles are available. Add staff to this school before assigning teachers.</ZNote>}
  </ZSection>;
}

// ---- CAD1 Desktop console --------------------------------------------------------------------------------------------------------------------
export function CAD1({ go, back, ctx }) {
  const s = useSchool(ctx);
  return (
    <SchoolGate id="CAD1" wide bare className="zl-cad1" s={s} ctx={ctx} go={go} back={back}
      title={s.current ? s.current.name : "School"}>
      {({ api, current }) => <Desktop api={api} current={current} go={go} back={back} />}
    </SchoolGate>
  );
}

function Desktop({ api, current, go, back }) {
  const o = useAsk(() => api.overview(), [api.space]);
  const classes = useAsk(() => api.classes(), [api.space]);
  const [sel, setSel] = useState(null);
  const att = useAsk(() => api.attendance({ class: sel?.class, section: sel?.section, date: today() }), [api.space, sel?.class, sel?.section], { enabled: Boolean(sel) });
  const d = o.data;
  return (
    <>
      <div className="zl-chead">
        <div className="t">
          <button type="button" className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button>
          <div><span className="zk-kick">SCHOOL CONSOLE · {today()}</span><h1>{current?.name}</h1></div>
        </div>
        <div className="acts">
          <ZPreview>Records only</ZPreview>
          <ZBtn kind="sec" full={false} style={{ minHeight: 44 }} onClick={() => go("SC01")}>Students</ZBtn>
          <ZBtn full={false} style={{ minHeight: 44 }} onClick={() => go("SC04")}>Send a notice</ZBtn>
        </div>
      </div>
      {o.loading ? <Loading rows={2} /> : o.err ? <ErrBox msg={reason(o.err)} onRetry={o.reload} r={{ key: "serverError" }} /> : (
        <div className="zl-d4">
          {[["Attendance today", pct(d.attendance_today.percent), `${d.attendance_today.present} of ${d.attendance_today.marked} marked`],
            ["Students", String(d.students), `${d.students_active} with an account`],
            ["Results waiting", String(d.results_waiting), "to review, approve or publish"],
            ["Fees open", rupees(d.fees.open_amount), "records only — no money moves"]].map(([a, b, c]) => (
              <div key={a} className="zk-stat" style={{ padding: 16 }}><small style={{ fontSize: 13 }}>{a}</small><b>{b}</b><small>{c}</small></div>
            ))}
        </div>
      )}
      <div className="zl-dcols">
        <ZCard>
          <div className="rowf" style={{ justifyContent: "space-between", marginBottom: 6 }}><b style={{ fontSize: 17 }}>Classes</b><span className="zl-muted">{classes.data?.year || ""}</span></div>
          {classes.loading ? <Loading rows={2} /> : !classes.data?.classes?.length ? <Empty icon={ZI.cap} title="No classes yet" text="Set up the year, then add classes." action="Set up" onAction={() => go("CA09")} /> : (
            <div className="zl-tblwrap" role="region" aria-label="Classes and sections" tabIndex={0}>
              <table className="zl-tbl"><thead><tr><th>Class</th><th>Section</th><th>Students</th><th /></tr></thead><tbody>
                {classes.data.classes.flatMap((c) => c.sections.map((x) => (
                  <tr key={`${c.label}-${x.name}`}><td><b>{c.label}</b></td><td>{x.name}</td><td>{x.students}</td>
                    <td><button type="button" onClick={() => setSel({ class: c.label, section: x.name })}>Attendance</button></td></tr>
                )))}
              </tbody></table>
            </div>
          )}
        </ZCard>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <ZCard>
            <b style={{ fontSize: 17 }}>{sel ? `${sel.class} ${sel.section} · today` : "Pick a class"}</b>
            {!sel ? <p className="zl-muted" style={{ marginTop: 6 }}>Choose a class to see who is in today.</p>
              : att.loading ? <Loading rows={1} />
                : att.err ? <ErrBox msg={reason(att.err)} onRetry={att.reload} r={{ key: "serverError" }} />
                  : <>
                    <p className="zl-muted" style={{ margin: "6px 0 10px" }}>{att.data.summary.marked ? `${att.data.summary.present} of ${att.data.summary.marked} present` : "Not marked yet today"}</p>
                    {att.data.students.slice(0, 12).map((st) => (
                      <ZRow key={st.admission_no} tile={false} title={st.name} sub={st.admission_no}
                        right={<span className="zl-muted" style={{ fontWeight: 700 }}>{st.status || "—"}</span>} className="" />
                    ))}
                  </>}
          </ZCard>
          <ZCard>
            <b style={{ fontSize: 17 }}>Fees</b>
            <p className="zl-muted" style={{ margin: "6px 0 10px" }}>{MONEY_NOTE}</p>
            <ZBtn kind="sec" onClick={() => go("CA06")}>Open fee records</ZBtn>
          </ZCard>
        </div>
      </div>
    </>
  );
}
