// HOWDI onboarding — founder board 23 Oct 2026: 02–04 (first-open welcome), 09 Choose your handle, 10 Where are you? + roles.
// Frame 11 is the existing approved interest picker (HowdiAuthPortal InterestPicker) and frame 12 is Home (ledger G01).
// Illustrations are taken from the founder's board image until the original artwork files are supplied (asset gap, reported).
// Data: handle → existing PATCH /api/connect/social-profile (server validates, reserves and de-duplicates); one line about you →
// existing PUT /api/connect/profile/me {headline}; the persona is saved through the existing server contract.
// Optional role details remain a private draft for the current browser session.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useModalFocus } from "./useModalFocus.js";
import art2 from "../assets/onboarding/onb-v2-1.jpg";
import art3 from "../assets/onboarding/onb-v2-2.jpg";
import art4 from "../assets/onboarding/onb-v2-3.jpg";
import onbIcon from "../assets/onboarding/onb-v2-icon.png";
import { useLifecycle } from "../v8/lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../v8/lifecycle/LifecycleStatus.jsx";
import { jsonWrite, lifecycleView, writeStatusView } from "./onboardingWrite.js";
import { discardRoleDraft, emptyRoleDraft, readRoleDraft, saveRoleDraft, selectDraftRole, selectDraftSubrole, tabRoleStorage } from "./nativeRoleDraft.mjs";
import "./HowdiAuthV2.css";
import FounderIdentityCard, { useNativeRoleIdentity } from "../v8/founder-flow/FounderIdentityCard.jsx";
import "./HowdiKisanOnboarding.css";
import "./native-role-ui-v4.css";

export const WELCOME_SEEN_KEY = "howdiWelcomeSeen";
export const ONB_STEP_KEY = "howdiOnboardingStep";
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } } };
export const welcomeSeen = () => store.get(WELCOME_SEEN_KEY) === "1";
export const markWelcomeSeen = () => store.set(WELCOME_SEEN_KEY, "1");
export const savedOnboardingStep = (who) => { try { const v = JSON.parse(store.get(ONB_STEP_KEY) || "null"); return who && v?.who === who ? v.step : null; } catch { return null; } };
export const onboardingWho = (user) => String(user?.id || user?.phone || user?.email || user?.public_username || user?.username || "").trim();
export const saveOnboardingStep = (who, step) => { if (who) store.set(ONB_STEP_KEY, step ? JSON.stringify({ who, step }) : null); };

const Svg = ({ d, size = 22, stroke = 2 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const P = {
  back: <path d="M15 18l-6-6 6-6" />, arrow: <path d="M5 12h14M13 6l6 6-6 6" />, user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>, check: <path d="M5 12l5 5 9-10" />,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></>,
  individual: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.7 3.5 2.6 3.5 5.6" /></>,
  business: <><path d="M4 10h16l-1.5-5h-13z" /><path d="M5 10v10h14V10M9 20v-5h6v5" /></>,
  worker: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5h6v2M3 12h18" /></>,
  creator: <path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5" />,
};

const SLIDES = [
  { art: art2, title: <>Discover everything<br /><span className="hl">around you.</span></>, text: "Explore nearby shops, services, creators, opportunities and local businesses.", cta: "Continue" },
  { art: art3, title: <>Connect with<br /><span className="hl">amazing people.</span></>, text: "Meet friends, follow creators, join communities and be part of what matters to you.", cta: "Continue" },
  { art: art4, title: <>Find new<br /><span className="hl">opportunities.</span></>, text: "Learn, work, sell, grow and turn your ideas into reality with HOWDI.", cta: "Get Started" },
];

// 02–04 · first-open welcome (once per device; Skip or the last Continue opens 05 Sign in)
export function WelcomeIntro({ onDone }) {
  const trap = useModalFocus();
  const [i, setI] = useState(0);
  const btn = useRef(null);
  useEffect(() => { document.documentElement.classList.add("howdi-auth-open"); return () => document.documentElement.classList.remove("howdi-auth-open"); }, []);
  useEffect(() => { btn.current?.focus({ preventScroll: true }); }, [i]);
  const finish = (how) => { markWelcomeSeen(); onDone?.(how); };
  const s = SLIDES[i];
  return (
    <div ref={trap} className="hv2-onb" role="dialog" aria-modal="true" aria-label="Welcome to HOWDI" data-howdi-welcome data-slide={i + 2} data-tone={i === 0 ? "blue" : "light"}>
      <div className="wrap">
        <div className="top"><button type="button" className="skip" onClick={() => finish("skip")}>Skip</button></div>
        <div className="intro" aria-live="polite">
          <img className="onb-icon" src={onbIcon} alt="" />
          <h1>{s.title}</h1>
          <p>{s.text}</p>
          <div className="art"><img src={s.art} alt="" /></div>
          <div className="dots" aria-label={`Screen ${i + 1} of ${SLIDES.length}`}>{SLIDES.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</div>
        </div>
        <div className="cta"><button ref={btn} type="button" className="hv2-btn" onClick={() => (i < SLIDES.length - 1 ? setI(i + 1) : finish("done"))}>{s.cta} <Svg d={P.arrow} size={18} /></button></div>
      </div>
    </div>
  );
}

const authHeaders = () => { let t = ""; try { t = localStorage.getItem("howdiSessionToken") || ""; } catch { /* ignore */ } return t ? { Authorization: `Bearer ${t}` } : {}; };

// 09 · Choose your handle
export function HandleStep({ apiBase, user, onNext, onBack, isCurrent: boundaryCurrent }) {
  const sessionHeaders = useRef(authHeaders()).current;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrent = () => {
    try { return mounted.current && (boundaryCurrent ? boundaryCurrent() === true : Boolean(sessionHeaders.Authorization) && authHeaders().Authorization === sessionHeaders.Authorization); }
    catch { return false; }
  };
  const mine = String(user?.public_username || "").toLowerCase();
  const [h, setH] = useState(mine);
  const [bio, setBio] = useState("");
  const [state, setState] = useState(mine ? "ok" : "idle"); // idle | wait | ok | taken | invalid | error
  const save = useLifecycle({ kind: "write", method: "PATCH" });
  const busy = save.phase === "loading";
  const saveView = writeStatusView(save);
  const [err, setErr] = useState("");
  const valid = /^[a-z0-9._]{3,30}$/.test(h);
  useEffect(() => {
    let active = true;
    if (!h) { setState("idle"); return undefined; }
    if (!valid) { setState("invalid"); return undefined; }
    if (h === mine) { setState("ok"); return undefined; }
    setState("wait");
    const t = setTimeout(async () => {
      try {
        if (!isCurrent()) return;
        const r = await fetch(`${apiBase}/api/connect/public-profile/username/${encodeURIComponent(h)}`, { headers: sessionHeaders });
        if (!active || !isCurrent()) return;
        setState(r.status === 404 ? "ok" : r.status >= 500 ? "error" : "taken");
      } catch { if (active && isCurrent()) setState("error"); }
    }, 350);
    return () => { active = false; clearTimeout(t); };
  }, [h]); // eslint-disable-line react-hooks/exhaustive-deps
  // Handle + one line are two writes on the shared lifecycle. A failed or unconfirmed write stops here: no step is claimed as saved.
  const doSave = async () => {
    if (!isCurrent()) return;
    setErr("");
    if (!valid) return setErr("Use 3–30 letters, numbers, dots or underscores.");
    if (h !== mine) {
      const res = await save.run((signal) => isCurrent() ? jsonWrite(`${apiBase}/api/connect/social-profile`, { method: "PATCH", headers: sessionHeaders, body: { publicUsername: h } }, signal) : { ok: false, status: 0 });
      if (!isCurrent()) return;
      if (!res.ok) { if (res.status === 409) setState("taken"); else if (res.status === 0 || res.status >= 500) setState("error"); return; }
    }
    if (bio.trim()) {
      const res = await save.run((signal) => isCurrent() ? jsonWrite(`${apiBase}/api/connect/profile/me`, { method: "PUT", headers: sessionHeaders, body: { headline: bio.trim().slice(0, 120) } }, signal) : { ok: false, status: 0 });
      if (!isCurrent()) return;
      if (!res.ok) return;
    }
    onNext?.({ handle: h });
  };
  const submit = (e) => { e.preventDefault(); doSave(); };
  const msg = { ok: [`@${h} is available`, "ok"], wait: ["Checking…", "wait"], taken: [`@${h} is taken. Try another.`, "bad"], invalid: ["Use 3–30 letters, numbers, dots or underscores.", "bad"], error: ["Couldn't check right now. You can still continue.", "wait"] }[state];
  return (
    <section className="hv2-onb nr4-page-stage" aria-label="Pick your handle">
    <form className="hv2-onb-form" data-howdi-onboarding="handle" onSubmit={submit} noValidate>
      <div className="wrap">
        <div className="top">{onBack ? <button type="button" className="hv2-back" aria-label="Back" onClick={onBack}><Svg d={P.back} /></button> : <span />}</div>
        <div className="center">
          <div className="badge"><Svg d={P.user} size={26} /></div>
          <div className="hv2-step" aria-hidden="true">Step 1 of 2</div>
          <h1>Pick your handle</h1>
          <p>This is how neighbours find and tag you on Connect. You can change it later.</p>
          <div className="handle"><label htmlFor="onb-h" className="hv2-sr">Handle</label><span className="at" aria-hidden="true">@</span>
            <input id="onb-h" className="in" value={h} onChange={(e) => setH(e.target.value.toLowerCase().replace(/\s/g, ""))} autoCapitalize="none" autoComplete="username" spellCheck="false" />
            {state === "ok" && <span className="ok"><Svg d={P.check} size={22} stroke={2.6} /></span>}</div>
          {msg && <p className={`avail ${msg[1]}`} role="status">{msg[1] === "ok" && <Svg d={P.check} size={14} stroke={3} />}{msg[0]}</p>}
          <div className="field"><label htmlFor="onb-bio" className="lbl">One line about you (optional)</label>
            <textarea id="onb-bio" className="in" value={bio} maxLength={120} onChange={(e) => setBio(e.target.value)} placeholder="Share what you love to do" /></div>
          {err && <p className="err" role="alert">{err}</p>}
          {saveView.state && <LifecycleStatus state={saveView.state} text={saveView.text} variant="inline" method="PATCH" onRetry={doSave} />}
        </div>
        <div className="cta"><button type="submit" className="hv2-btn" disabled={busy || state === "taken" || state === "invalid" || state === "wait"}>{busy ? "Saving…" : "Continue"}</button></div>
      </div>
    </form>
    </section>
  );
}

const ROLES = [["individual", "Neighbour"], ["business", "Shop owner"], ["worker", "Find work"], ["creator", "Teach or learn"]];
export const AREA_KEY = "howdiOnboardingArea";
export const ROLE_KEY = "howdiOnboardingRoles";

// 10 · Location & role (optional)
// 9b · How will you use HOWDI? — founder-approved six-option role selection (single select, Continue gated).
const ROLE_OPTIONS = [
  { id: "personal", label: "Personal", icon: "individual", stores: "individual", status: "available" },
  { id: "business", label: "Business / Seller", icon: "business", stores: "business", status: "available" },
  { id: "worker", label: "Worker", icon: "worker", stores: "worker", status: "available" },
  { id: "teacher", label: "Teacher / Student", icon: "creator", stores: null, status: "available", secondary: true },
  { id: "kisan", label: "Kisan / Farmer", icon: "target", stores: "kisan", status: "available" },
  // Organisation: choosing it saves the ORGANISATION persona (a draft; it grants nothing) and opens organisation registration,
  // where the person applies and declares that they represent it. A HOWDI admin verifies that before any Owner role exists.
  { id: "organisation", label: "Organisation", icon: "business", stores: null, status: "available" },
];
const TEACHER_SUB = [{ id: "TEACHER", label: "Teacher" }, { id: "LEARNER", label: "Student" }];
export function RoleSelectStep({ onNext, onBack, apiBase, user, sessionToken, isCurrent }) {
  const fieldsId = useId();
  const identity = useNativeRoleIdentity({ user, apiBase, sessionToken, isCurrent });
  const [draft, setDraft] = useState(() => emptyRoleDraft());
  const [restoring, setRestoring] = useState(true);
  const mounted = useRef(false);
  const revision = useRef(0);
  const { role: sel, sub, detail1: roleDetail1, detail2: roleDetail2 } = draft;
  const personaSave = useLifecycle({ kind: "write", method: "PUT", signedIn: true });
  const busy = personaSave.phase === "loading";
  const locked = busy || restoring;
  const personaView = writeStatusView(personaSave);
  const opt = ROLE_OPTIONS.find((o) => o.id === sel);
  const ready = !!opt && opt.status === "available" && (!opt.secondary || !!sub) && !locked;
  const current = () => mounted.current && isCurrent();
  useLayoutEffect(() => {
    mounted.current = true;
    const thisRevision = ++revision.current;
    const canRestore = () => current() && revision.current === thisRevision;
    void readRoleDraft(tabRoleStorage(), sessionToken, canRestore).then((saved) => {
      if (!canRestore()) return;
      if (saved) setDraft(saved);
      setRestoring(false);
    });
    return () => { mounted.current = false; revision.current += 1; };
  }, [sessionToken]); // The host remounts this flow when its verified session boundary changes.

  const updateDraft = (next) => {
    if (next === draft || locked || !current()) return;
    setDraft(next);
    const storage = tabRoleStorage();
    if (next.role !== draft.role || next.sub !== draft.sub) discardRoleDraft(storage);
    const thisRevision = ++revision.current;
    void saveRoleDraft(storage, sessionToken, next, () => current() && revision.current === thisRevision);
  };
  const pick = (o) => {
    if (o.status !== "available" || o.id === sel || locked || !current()) return;
    personaSave.reset();
    updateDraft(selectDraftRole(draft, o.id));
  };
  const pickSubrole = (id) => {
    if (id === sub || locked || !current()) return;
    personaSave.reset();
    updateDraft(selectDraftSubrole(draft, id));
  };
  // Radio-group keyboard pattern: one Tab stop (the selected option, else the first available one); arrows, Home and End move
  // focus and selection. Unavailable options are skipped by the arrows but stay in the group, marked aria-disabled.
  const cardRefs = useRef({}); const subRefs = useRef({});
  const avail = ROLE_OPTIONS.filter((o) => o.status === "available");
  const tabStop = sel && avail.some((o) => o.id === sel) ? sel : avail[0]?.id;
  const subStop = sub || TEACHER_SUB[0]?.id;
  const arrow = (e, list, choose, refs) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    if (locked || !current() || !list.length) return;
    let i = list.findIndex((x) => refs.current[x.id] === e.currentTarget);
    if (e.key === "Home") i = 0;
    else if (e.key === "End") i = list.length - 1;
    else { if (i < 0) i = step > 0 ? -1 : 0; i = (i + step + list.length) % list.length; }
    const next = list[i]; choose(next); refs.current[next.id]?.focus();
  };
  // Persona id sent to the backend (persona state, never a capability grant). Teacher/Student uses the secondary choice.
  const PERSONA_FOR = { personal: "PERSONAL", business: "SELLER", worker: "WORKER", teacher: null, kisan: "KISAN", organisation: "ORGANISATION" };
  const personaOf = () => (opt.id === "teacher" ? (sub === "LEARNER" ? "STUDENT" : "TEACHER") : PERSONA_FOR[opt.id]);
  const submit = async (e) => {
    e.preventDefault();
    if (!ready || !current()) return;
    const persona = personaOf();
    const res = await personaSave.run(async (signal) => {
      const result = await jsonWrite(`${apiBase}/api/onboarding/persona`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${sessionToken}` },
        body: { persona, primary: true },
      }, signal);
      // A bare 2xx is not confirmation. The existing API returns the primary persona in state.
      if (result.ok && result.json?.state?.primary_persona !== persona) {
        return { ...result, ok: false, status: result.status || 502, json: { status: "error", code: "PERSONA_NOT_CONFIRMED" } };
      }
      return result;
    });
    if (res?.ok && current()) onNext?.(persona);
  };
  return (
    <section className="hv2-onb nr4 nr4-page-stage" aria-labelledby={fieldsId + "-roles"}>
    <form className="hv2-onb-form nr4-form" data-howdi-onboarding="role" onSubmit={submit} aria-busy={locked} noValidate>
      <div className="nr4-shell">
        <header className="nr4-header">
          {onBack && <button type="button" className="nr4-back" aria-label="Back" disabled={busy} onClick={onBack}><Svg d={P.back} size={20} /></button>}
          <span className="nr4-step">Step 2 of 3</span>
          <div className="nr4-progress" aria-label="Step 2 of 3" role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={2}><span /><span /><span /></div>
        </header>
        <div className="nr4-body">
          <section className="nr4-selection" aria-labelledby={fieldsId + "-roles"}>
            <h1 id={fieldsId + "-roles"}>How will you use <span>HOWDI?</span></h1>
            <p className="nr4-intro">Choose your primary role. You can add more later.</p>
            {identity && <FounderIdentityCard user={identity} variant="native" testId="native-role-identity" />}
            <h2 className="nr4-role-title">Select your role</h2>
          <div className="rsel-grid" role="radiogroup" aria-label="How will you use HOWDI?">
            {ROLE_OPTIONS.map((o) => {
              const on = sel === o.id; const off = o.status !== "available";
              return (
                <button key={o.id} ref={(n) => { cardRefs.current[o.id] = n; }} type="button" role="radio" aria-checked={on} aria-disabled={off || undefined}
                  tabIndex={o.id === tabStop ? 0 : -1} onKeyDown={(e) => arrow(e, avail, pick, cardRefs)}
                  disabled={locked} className={"rsel-card" + (on ? " on" : "") + (off ? " off" : "")} onClick={() => pick(o)}>
                  {on && <span className="rsel-tick" aria-hidden="true"><Svg d={P.check} size={11} stroke={3.5} /></span>}
                  <Svg d={P[o.icon] || P.user} size={19} />
                  <span className="rsel-label">{o.label}</span>
                  {off && <span className="rsel-note">Temporarily unavailable</span>}
                </button>);
            })}
          </div>
          {opt && opt.status === "unavailable" && <p className="later" role="status">{opt.reason}</p>}
          </section>
          <section className="nr4-details" data-testid="native-role-details" aria-labelledby={fieldsId + "-details"}>
            <h2 id={fieldsId + "-details"}>Role details</h2>
            {!opt && <p className="nr4-details-empty">Select a role to see its setup fields.</p>}
            {opt?.id === "personal" && <p className="nr4-intro">Continue with your personal account.</p>}
            {opt?.secondary && <p className="nr4-intro">Choose whether you are joining as a teacher or a student.</p>}

          {opt && opt.secondary && (
            <div className="rsel-sub" role="radiogroup" aria-label="Teacher or student">
              {TEACHER_SUB.map((t) => (
                <button key={t.id} ref={(n) => { subRefs.current[t.id] = n; }} type="button" role="radio" aria-checked={sub === t.id} disabled={locked}
                  tabIndex={t.id === subStop ? 0 : -1} onKeyDown={(e) => arrow(e, TEACHER_SUB, (x) => pickSubrole(x.id), subRefs)}
                  className={"rsel-card" + (sub === t.id ? " on" : "")} onClick={() => pickSubrole(t.id)}>
                  {sub === t.id && <span className="rsel-tick" aria-hidden="true"><Svg d={P.check} size={11} stroke={3.5} /></span>}
                  <span className="rsel-label">{t.label}</span>
                </button>))}
            </div>)}

          {opt && (
            <div className="nr4-fields">
              {opt.id === "teacher" && sub === "LEARNER" && (
                <div className="nr4-fields-group">
                  <label className="lbl" htmlFor={fieldsId + "-1"}>School, College or Institution</label>
                  <input className="in" id={fieldsId + "-1"} value={roleDetail1} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail1: e.target.value })} placeholder="e.g. Hyderabad Public School, IIT Delhi…" />
                  <label className="lbl" htmlFor={fieldsId + "-2"}>Class, Grade or Field of Study</label>
                  <input className="in" id={fieldsId + "-2"} value={roleDetail2} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail2: e.target.value })} placeholder="e.g. 10th Standard, B.Tech CSE…" />
                </div>
              )}
              {opt.id === "teacher" && sub === "TEACHER" && (
                <div className="nr4-fields-group">
                  <label className="lbl" htmlFor={fieldsId + "-1"}>School or Educational Institution</label>
                  <input className="in" id={fieldsId + "-1"} value={roleDetail1} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail1: e.target.value })} placeholder="e.g. DPS, University of Hyderabad…" />
                  <label className="lbl" htmlFor={fieldsId + "-2"}>Subject or Domain</label>
                  <input className="in" id={fieldsId + "-2"} value={roleDetail2} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail2: e.target.value })} placeholder="e.g. Mathematics, Physics, English…" />
                </div>
              )}
              {opt.id === "business" && (
                <div className="nr4-fields-group">
                  <label className="lbl" htmlFor={fieldsId + "-1"}>Store or Business Name</label>
                  <input className="in" id={fieldsId + "-1"} value={roleDetail1} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail1: e.target.value })} placeholder="e.g. Royal Organics, Sharma Textiles…" />
                  <label className="lbl" htmlFor={fieldsId + "-2"}>Business Category</label>
                  <input className="in" id={fieldsId + "-2"} value={roleDetail2} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail2: e.target.value })} placeholder="e.g. Grocery, Fashion, Electronics, Services…" />
                </div>
              )}
              {opt.id === "worker" && (
                <div className="nr4-fields-group">
                  <label className="lbl" htmlFor={fieldsId + "-1"}>Primary Skill or Service</label>
                  <input className="in" id={fieldsId + "-1"} value={roleDetail1} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail1: e.target.value })} placeholder="e.g. Electrician, Carpenter, Driver, Delivery…" />
                  <label className="lbl" htmlFor={fieldsId + "-2"}>Experience & Availability</label>
                  <input className="in" id={fieldsId + "-2"} value={roleDetail2} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail2: e.target.value })} placeholder="e.g. 5+ years, Full-time / Weekends…" />
                </div>
              )}
              {opt.id === "organisation" && (
                <div className="nr4-fields-group">
                  <label className="lbl" htmlFor={fieldsId + "-1"}>Organisation or Institution Name</label>
                  <input className="in" id={fieldsId + "-1"} value={roleDetail1} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail1: e.target.value })} placeholder="e.g. Kendriya Vidyalaya, ABC Foundation…" />
                  <label className="lbl" htmlFor={fieldsId + "-2"}>Your Official Designation / Title</label>
                  <input className="in" id={fieldsId + "-2"} value={roleDetail2} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail2: e.target.value })} placeholder="e.g. Principal, Administrator, Director…" />
                </div>
              )}
              {opt.id === "kisan" && (
                <div className="nr4-fields-group">
                  <label className="lbl" htmlFor={fieldsId + "-1"}>Farm Type or Crops</label>
                  <input className="in" id={fieldsId + "-1"} value={roleDetail1} readOnly={locked} onChange={(e) => updateDraft({ ...draft, detail1: e.target.value })} placeholder="e.g. Rice, Cotton, Horticulture, Dairy…" />
                </div>
              )}
            </div>
          )}

          </section>
        </div>
        <footer className="nr4-footer">
          {personaView.state && <LifecycleStatus state={personaView.state} text={personaView.text} variant="inline" method="PUT" onRetry={() => submit({ preventDefault() {} })} />}
          <button type="submit" className="nr4-primary" disabled={!ready} aria-disabled={!ready || undefined}>
            {busy ? "Saving…" : "Continue"} <Svg d={P.arrow} size={18} />
          </button>
        </footer>
      </div>
    </form>
    </section>
  );
}

// Kisan language — persists to the Kisan profile only (kisan_profiles.language_code). Language never changes identity or roles.
// Language list matches the app's existing preference options (howdiNewPrefs.js). Native radios give keyboard and screen-reader behaviour.
export const KISAN_LANGUAGES = [["en", "English"], ["hi", "Hindi"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"], ["mr", "Marathi"], ["gu", "Gujarati"], ["kn", "Kannada"], ["ml", "Malayalam"], ["pa", "Punjabi"]];
export function KisanLanguageStep({ apiBase, onNext, onBack, sessionToken, isCurrent }) {
  const [lang, setLang] = useState("");
  // Shared lifecycle: one read (prefill) and one write (save). Writes are never replayed automatically; retry is a person's action.
  const read = useLifecycle({ kind: "read", method: "GET" });
  const save = useLifecycle({ kind: "write", method: "PUT" });
  useEffect(() => {
    read.run((signal) => isCurrent()
      ? jsonWrite(`${apiBase}/api/kisan/profile`, { method: "GET", headers: { Authorization: `Bearer ${sessionToken}` } }, signal)
      : { ok: false, aborted: true })
      .then((res) => { if (res?.ok && isCurrent() && res.json?.profile?.language_code) setLang(res.json.profile.language_code); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);
  const readView = lifecycleView(read);
  const saveView = lifecycleView(save);
  const submit = async (e) => {
    e.preventDefault();
    if (!lang || save.phase === "loading" || !isCurrent()) return;
    const res = await save.run((signal) => jsonWrite(`${apiBase}/api/kisan/profile`, { method: "PUT", headers: { Authorization: `Bearer ${sessionToken}` }, body: { language_code: lang } }, signal));
    if (res?.ok && isCurrent()) onNext?.({ language: lang });
  };
  const busy = save.phase === "loading";
  return (
    <section className="hv2-onb nr4-page-stage" aria-label="Choose your language">
    <form className="hv2-onb-form" data-howdi-onboarding="kisan-language" onSubmit={submit} noValidate>
      <div className="wrap">
        <div className="top">{onBack ? <button type="button" className="hv2-back" aria-label="Back" onClick={onBack}><Svg d={P.back} /></button> : <span />}</div>
        <div className="center">
          <h1>Choose your language</h1>
          <p>HOWDI will use this language for the Kisan screens. You can change it later.</p>
          {readView.state && <LifecycleStatus state={readView.state} text={readView.text} method="GET" variant="inline" onRetry={() => read.retry()} />}
          <fieldset className="kl-set" disabled={busy}>
            <legend className="hv2-sr">Language</legend>
            {KISAN_LANGUAGES.map(([code, name]) => (
              <label key={code} className={`kl-opt${lang === code ? " on" : ""}`}>
                <input type="radio" name="kisan-language" value={code} checked={lang === code} onChange={() => setLang(code)} />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          {saveView.state && <LifecycleStatus state={saveView.state} text={saveView.text} method="PUT" variant="inline" onRetry={() => save.retry()} />}
        </div>
        <div className="cta"><button type="submit" className="hv2-btn" disabled={!lang || busy}>{busy ? "Saving…" : "Continue"}</button></div>
      </div>
    </form>
    </section>
  );
}

export function AreaRoleStep({ onNext, onBack, onRequestLocation, status, busy }) {
  const [area, setArea] = useState(() => store.get(AREA_KEY) || "");
  const [locMsg, setLocMsg] = useState("");
  const useMine = () => {
    if (onRequestLocation) { onRequestLocation(); setLocMsg("Asking your device for your location…"); return; }
    setLocMsg("Location isn't available here. Type your area instead.");
  };
  const submit = (e) => { e.preventDefault(); store.set(AREA_KEY, area.trim() || null); onNext?.({ area: area.trim() }); };
  return (
    <section className="hv2-onb nr4-page-stage" aria-label="Where are you?">
    <form className="hv2-onb-form" data-howdi-onboarding="area" onSubmit={submit} noValidate>
      <div className="wrap">
        <div className="top">{onBack ? <button type="button" className="hv2-back" aria-label="Back" onClick={onBack}><Svg d={P.back} /></button> : <span />}</div>
        <div className="center">
          <div className="badge"><Svg d={P.pin} size={26} /></div>
          <div className="hv2-step" aria-hidden="true">Step 3 of 3</div>
          <h1>Where are you?</h1>
          <p>We use your area to show nearby people, shops, rides and work.</p>
          <p className="q">Your area</p>
          <div className="loc"><label htmlFor="onb-area" className="hv2-sr">Your area (optional)</label>
            <input id="onb-area" className="in" value={area} onChange={(e) => setArea(e.target.value)} placeholder="Search your locality or pincode" autoComplete="address-level2" /><Svg d={P.pin} size={20} /></div>
          <button type="button" className="use" onClick={useMine}><Svg d={P.target} size={16} />Use my current location</button>
          {locMsg && <p className="later" role="status">{locMsg}</p>}
        </div>
        {status}
        <div className="cta"><button type="submit" className="hv2-btn" disabled={!!busy}>{busy ? "Saving…" : "Finish and continue"}</button></div>
      </div>
    </form>
    </section>
  );
}

export const NATIVE_WORKSPACE_NEXT = Object.freeze({
  TEACHER: { label: "Go to Learn", destination: "learn", view: "discover" },
  STUDENT: { label: "Go to Learn", destination: "learn", view: "discover" },
  SELLER: { label: "Go to Shop", destination: "shop", view: "catalogue" },
  WORKER: { label: "Go to Work", destination: "works", view: "find" },
  KISAN: { label: "Continue to Kisan Home" },
  ORGANISATION: { label: "Continue to registration" },
});

const NATIVE_PERSONA_LABEL = Object.freeze({
  PERSONAL: "Personal",
  SELLER: "Business / Seller",
  WORKER: "Worker",
  TEACHER: "Teacher",
  STUDENT: "Student",
  KISAN: "Kisan / Farmer",
  ORGANISATION: "Organisation",
});

export function NativeRoleWorkspaceReady({ user, apiBase, sessionToken, isCurrent, persona, onContinue, onDismiss }) {
  const identity = useNativeRoleIdentity({ user, apiBase, sessionToken, isCurrent });
  const titleId = useId();
  const titleRef = useRef(null);
  useLayoutEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    title.focus();
  }, []);
  if (!identity) return null;
  return (
    <section className="nr4-ready" data-testid="native-role-workspace-ready" aria-labelledby={titleId}>
      <div className="nr4-ready-inner">
        <div className="nr4-ready-copy">
          <p className="nr4-confirmation"><Svg d={P.check} size={16} /> Setup saved</p>
          <h2 id={titleId} ref={titleRef} tabIndex={-1}>Your HOWDI workspace is ready</h2>
          <p className="nr4-ready-role" data-testid="native-role-confirmed-persona">Selected role · {NATIVE_PERSONA_LABEL[persona] || "Personal"}</p>
          <p>Your account is ready to explore. Roles that require review follow their existing approval process.</p>
        </div>
        <FounderIdentityCard user={identity} variant="native" testId="native-role-ready-identity" />
        <div className="nr4-ready-actions">
          <button type="button" className="nr4-primary" onClick={onContinue}>
            {NATIVE_WORKSPACE_NEXT[persona]?.label || "Continue to HOWDI Home"} <Svg d={P.arrow} size={18} />
          </button>
          <button type="button" className="nr4-secondary" onClick={onDismiss}>Dismiss</button>
        </div>
      </div>
    </section>
  );
}
