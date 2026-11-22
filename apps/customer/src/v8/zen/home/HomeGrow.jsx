// X20 Skill passport · X21 Today card · X22 Speak your language · X23 Your first sale · X24 Life moments · X25 Trust badge ·
// X26 Your week · X30 Waiting-states kit — Zen V2.
// ZEN V2 CONSISTENT — NEW PROPOSAL (visuals founder-approved 2026-10-15). Device-only previews are labelled; verified skills and
// account settings use only their existing server contracts. No unsupported backend contracts are invented.
import { useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZRow, ZToggle, ZField, ZInput, ZSheet, ZLink, ZPreviewBanner, ZSeg } from "../ZenKit.jsx";
import { LANGS, MOMENTS, loadPrefs, setPref, isRtl, dayKey, weekActivity, todayCard } from "../../../howdiNewPrefs.js";
import { loadInterests } from "../../../howdiInterests.js";
import { Page, Head, signedIn } from "./homeShared.jsx";
import { fromAccount as langFromAccount, toAccount as langToAccount } from "./langSync.mjs";
import { banner, fromServer } from "./weekView.mjs";
import { fromServer as verifiedFromServer, bannerText as verifiedBanner } from "./verifiedSkills.mjs";
import { TOPICS as TODAY_TOPICS, MOMENT_KEYS, fromServer as todayFromServer, viewOf as todayView, bodyFor as todayBody, failKind as todayFail, momentAction, consentOp, SENSITIVE_MOMENT } from "./todaySync.mjs";
import { sessionRequests } from "../sessionRequest.mjs";
import { Bar, BusyButton, Dots, Ring, SaveState, Spin, Thinking, UploadRow } from "./WaitKit.jsx";
import "./home-more.css";

const Switch = ({ title, sub, on, onChange, disabled }) => <ZRow title={title} sub={sub} right={<ZToggle on={on} onChange={onChange} label={title} disabled={disabled} />} />;

const accountIdentity = (ctx) => ctx?.user?.id != null ? `id:${ctx.user.id}` : ctx?.user?.public_username ? `handle:${ctx.user.public_username}` : `boundary:${ctx?.sessionBoundary || "unverified"}`;
const accountSessionScope = (ctx, signed) => signed ? `account:${accountIdentity(ctx)}:${ctx?.sessionBoundary || "no-boundary"}:${ctx?.authEpoch ?? "unknown"}` : null;
const deviceScope = (ctx, signed) => signed ? `account:${accountIdentity(ctx)}` : `guest:${ctx?.authEpoch ?? ctx?.sessionBoundary ?? "initial"}`;
const scopedKey = (feature, scope) => `howdi.${feature}.v1:${encodeURIComponent(scope)}`;
function normalizeTodayLocal(value) {
  const sourceMoments = value?.moments && typeof value.moments === "object" ? value.moments : {};
  return {
    todayPaused: typeof value?.todayPaused === "boolean" ? value.todayPaused : false,
    personalised: typeof value?.personalised === "boolean" ? value.personalised : true,
    neverTopics: [...new Set((Array.isArray(value?.neverTopics) ? value.neverTopics : []).filter((topic) => TODAY_TOPICS.includes(topic)))],
    moments: Object.fromEntries(MOMENT_KEYS.filter((key) => sourceMoments[key] === true).map((key) => [key, true])),
  };
}
function readTodayLocal(scope) {
  try { return normalizeTodayLocal(JSON.parse(window.localStorage.getItem(scopedKey("today-device", scope)) || "{}")); }
  catch { return normalizeTodayLocal(null); }
}
function writeTodayLocal(scope, value) {
  const normalized = normalizeTodayLocal(value);
  try { window.localStorage.setItem(scopedKey("today-device", scope), JSON.stringify(normalized)); } catch { /* device storage may be unavailable */ }
  return normalized;
}
function normalizeLanguageLocal(value) {
  const codes = new Set(LANGS.map(([code]) => code));
  return {
    read: codes.has(value?.read) ? value.read : "en", write: codes.has(value?.write) ? value.write : "en",
    translateChats: typeof value?.translateChats === "boolean" ? value.translateChats : true,
    translateListings: typeof value?.translateListings === "boolean" ? value.translateListings : true,
    readAloud: typeof value?.readAloud === "boolean" ? value.readAloud : false,
  };
}
function readLanguageLocal(scope) {
  try { return normalizeLanguageLocal(JSON.parse(window.localStorage.getItem(scopedKey("language-device", scope)) || "{}")); }
  catch { return normalizeLanguageLocal(null); }
}
function writeLanguageLocal(scope, value) {
  const normalized = normalizeLanguageLocal(value);
  try { window.localStorage.setItem(scopedKey("language-device", scope), JSON.stringify(normalized)); } catch { /* device storage may be unavailable */ }
  return normalized;
}
function readLocalActiveDays(scope) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(scopedKey("active-days-device", scope)) || "[]");
    return [...new Set((Array.isArray(parsed) ? parsed : []).filter((day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)))].slice(-60);
  } catch { return []; }
}
function recordLocalActiveDay(scope) {
  const days = readLocalActiveDays(scope); const today = dayKey();
  const next = days.includes(today) ? days : [...days, today].slice(-60);
  try { window.localStorage.setItem(scopedKey("active-days-device", scope), JSON.stringify(next)); } catch { /* device storage may be unavailable */ }
  return next;
}

// ---------------------------------------------------------------- X20 Skill passport (self-added; verification is not connected)
const LEVELS = ["Learning", "Level 1", "Level 2", "Level 3"];
const cleanSkill = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 40);
const x20LocalKey = (scope) => `howdi.x20.skills.v1:${encodeURIComponent(scope)}`;
function normalizeSelfAddedSkills(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : []).filter((skill) => skill && typeof skill.name === "string").map((skill) => ({
    name: cleanSkill(skill.name), level: LEVELS.includes(skill.level) ? skill.level : "Learning",
  })).filter((skill) => {
    const key = skill.name.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 200);
}
function readSelfAddedSkills(scope) {
  try { return normalizeSelfAddedSkills(JSON.parse(window.localStorage.getItem(x20LocalKey(scope)) || "[]")); }
  catch { return []; }
}
function writeSelfAddedSkills(scope, items) {
  const normalized = normalizeSelfAddedSkills(items);
  try { window.localStorage.setItem(x20LocalKey(scope), JSON.stringify(normalized)); } catch { /* device storage may be unavailable */ }
  return normalized;
}
export function X20({ ctx, back, say }) {
  const signed = signedIn(ctx);
  const accountScope = accountSessionScope(ctx, signed);
  const localScope = deviceScope(ctx, signed);
  const [skillsState, setSkillsState] = useState(() => ({ scope: localScope, items: readSelfAddedSkills(localScope) }));
  const skills = useMemo(() => skillsState.scope === localScope ? skillsState.items : readSelfAddedSkills(localScope), [skillsState, localScope]);
  const save = (items) => setSkillsState({ scope: localScope, items: writeSelfAddedSkills(localScope, items) });
  const [name, setName] = useState(""); const [lv, setLv] = useState("Learning");
  const add = () => { const c = cleanSkill(name); if (!c) return; if (skills.some((s) => s.name.toLowerCase() === c.toLowerCase())) return say("Already in your passport"); save([...skills, { name: c, level: lv }]); setName(""); say("Added to your passport"); };
  const share = async () => {
    const text = `${ctx?.user?.full_name || ctx?.user?.name || "My"} skills on HOWDI (self-added, not verified): ${skills.map((s) => `${s.name} (${s.level})`).join(", ")}`;
    try { if (navigator.share) await navigator.share({ title: "My skills on HOWDI", text }); else { await navigator.clipboard.writeText(text); say("Copied to your clipboard"); } } catch { /* cancelled */ }
  };
  const who = ctx?.user?.full_name || ctx?.user?.name || "You";
  // Verified skills are read from HOWDI Learn records for the signed-in person only; self-added skills below never become verified.
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const [vfState, setVfState] = useState(() => ({ scope: accountScope, status: signed ? "loading" : "none", items: [] }));
  const vf = vfState.scope === accountScope ? vfState : { scope: accountScope, status: signed ? "loading" : "none", items: [] };
  const [vTick, setVTick] = useState(0);
  useEffect(() => {
    if (!signed) { setVfState({ scope: null, status: "none", items: [] }); return undefined; } let live = true;
    setVfState({ scope: accountScope, status: "loading", items: [] });
    accountCtx.api("/api/v8/me/skills/verified").then((d) => { const it = verifiedFromServer(d); if (live) setVfState({ scope: accountScope, status: it ? "ok" : "error", items: it || [] }); })
      .catch((e) => { if (live) setVfState({ scope: accountScope, status: e && (e.status === 404 || e.code === "V8_CUSTOMER_PREVIEW_DISABLED") ? "none" : "error", items: [] }); });
    return () => { live = false; };
  }, [accountCtx, accountScope, signed, vTick]);
  return (
    <Page id="X20" bare>
      <Head title="Skill passport" onBack={back} />
      <ZPreviewBanner>{verifiedBanner(vf.status === "ok")}</ZPreviewBanner>
      <ZCard style={{ display: "flex", gap: 14, alignItems: "center" }}><span className="zk-av" style={{ width: 56, height: 56 }}>{String(who)[0].toUpperCase()}</span><span><b style={{ fontSize: 17 }}>{who}</b><small style={{ display: "block", color: "var(--z-muted)" }}>{signedIn(ctx) ? "Signed in" : "Not signed in"}</small></span></ZCard>
      <p className="zm-sub" style={{ fontSize: 14 }}>Verified skills come from HOWDI Learn records. Add other skills yourself; they stay on this device and are marked as unverified.</p>
      <div className="zm-lbl">Your skills</div>
      {vf.status === "loading" && <small className="zm-sub" role="status">Checking your verified skills…</small>}
      {vf.status === "error" && <ZNote kind="err" icon={ZI.alert}>We couldn't check your verified skills. Your self-added skills are still shown. <ZLink onClick={() => setVTick((n) => n + 1)}>Try again</ZLink></ZNote>}
      {vf.items.length > 0 && <ZList>{vf.items.map((v) => <ZRow key={v.key} icon={ZI.star} title={<span>{v.name} <span className="zm-chip">{v.chip}</span></span>} sub={v.sub} />)}</ZList>}
      {skills.length ? <ZList>{skills.map((s) => <ZRow key={s.name} icon={ZI.star} title={<span>{s.name} <span className="zm-chip">{s.level}</span></span>} sub="Self-added. Not verified yet" right={<button type="button" className="zk-link" style={{ minHeight: 44 }} onClick={() => save(skills.filter((x) => x.name !== s.name))} aria-label={`Remove ${s.name}`}>Remove</button>} />)}</ZList>
        : vf.status === "loading" || vf.items.length ? null : <ZCard><b>No self-added skills on this device yet.</b><small className="zm-sub" style={{ display: "block", marginTop: 4 }}>Add a skill below. A lesson or job will appear as verified only when HOWDI Learn provides a verified record.</small></ZCard>}
      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="zm-stack">
        <ZField label="Add a skill"><ZInput value={name} maxLength={40} placeholder="e.g. Crochet, Tutoring, Cooking" onChange={(e) => setName(e.target.value)} /></ZField>
        <ZField label="Level"><select className="zm-sel" value={lv} onChange={(e) => setLv(e.target.value)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></ZField>
        <ZBtn type="submit" disabled={!cleanSkill(name)}>Add skill</ZBtn>
      </form>
      <ZBtn kind="sec" disabled={!skills.length} onClick={share}>Share my passport</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- X21 Today card
export function X21({ back, go, say, ctx }) {
  const signed = signedIn(ctx);
  const accountScope = accountSessionScope(ctx, signed); const localScope = deviceScope(ctx, signed);
  const [devState, setDevState] = useState(() => ({ scope: localScope, items: readTodayLocal(localScope) }));
  const dev = useMemo(() => devState.scope === localScope ? devState.items : readTodayLocal(localScope), [devState, localScope]);
  const saveDevice = (value) => setDevState({ scope: localScope, items: writeTodayLocal(localScope, value) });
  const [why, setWhy] = useState(false); const [done, setDone] = useState(false);
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const [svState, setSvState] = useState(() => ({ scope: accountScope, status: signed ? "loading" : "device" })); // device | loading | ok (+saved, prefs) | off | down
  const sv = svState.scope === accountScope ? svState : { scope: accountScope, status: signed ? "loading" : "device" };
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!signed) { setSvState({ scope: null, status: "device" }); return undefined; } let live = true;
    setSvState({ scope: accountScope, status: "loading" });
    accountCtx.api("/api/v8/me/today-prefs").then((d) => { const m = todayFromServer(d); if (live) setSvState(m ? { scope: accountScope, status: "ok", ...m } : { scope: accountScope, status: "down" }); }).catch((e) => { if (live) setSvState({ scope: accountScope, status: todayFail(e) }); });
    return () => { live = false; };
  }, [accountCtx, accountScope, signed]);
  const p = todayView(dev, sv);
  const ints = loadInterests(); const card = todayCard(p, ints);
  const upd = (section, value) => saveDevice({ ...dev, [section]: value });
  // One explicit change. With a usable account: save first and show it only once saved. Otherwise it stays on this device.
  const act = async (op, local, okMsg) => {
    if (sv.status === "loading" || busy) return;
    if (sv.status !== "ok") { local(); if (okMsg) say(okMsg); return; }
    setBusy(true);
    try { const m = todayFromServer(await accountCtx.api("/api/v8/me/today-prefs", { method: "PUT", body: todayBody(op, dev, sv) })); if (!m) throw new Error("bad response"); setSvState({ scope: accountScope, status: "ok", ...m }); if (okMsg) say(okMsg); }
    catch { say("Couldn't save that. Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <Page id="X21" bare>
      <Head title="Today for you" onBack={back} />
      <ZPreviewBanner>A simple daily suggestion made on this device from what you chose. It doesn't read your photos, messages or location.</ZPreviewBanner>
      {card ? <ZCard className="zm-today"><span className="zm-chip" style={{ justifySelf: "start" }}>{card.general ? "General" : "For you"}</span><h3>{card.title}</h3><p>{card.body}</p>
        <div className="zm-actions"><ZBtn kind="sec" onClick={() => { setDone(true); say("Nice. See you tomorrow"); }} disabled={done}>{done ? "Done today" : "Mark done"}</ZBtn><ZBtn kind="sec" onClick={() => setWhy(true)}>Why this?</ZBtn></div>
        <ZLink onClick={() => act({ hide_topic: card.topic }, () => upd("neverTopics", [...new Set([...p.neverTopics, card.topic])]), "We'll show less like this")} style={{ minHeight: 44 }}>Show less like this</ZLink></ZCard>
        : <ZCard><b>Today cards are paused.</b><small className="zm-sub" style={{ display: "block", margin: "4px 0 10px" }}>Resume any time.</small><ZBtn onClick={() => act({ paused: false }, () => upd("todayPaused", false))} disabled={busy || (signed && sv.status === "loading")}>Resume today cards</ZBtn></ZCard>}
      {sv.status === "down" && <ZNote kind="err" icon={ZI.alert}>We couldn't reach your saved settings, so changes stay on this device for now.</ZNote>}
      <div className="zm-lbl">You decide</div>
      <ZList>
        <Switch title="Personalised cards" sub="Off = general cards only" on={p.personalised} onChange={(v) => act({ personalised: v }, () => upd("personalised", v))} disabled={signed && sv.status === "loading"} />
        <Switch title="Pause today cards" on={p.todayPaused} onChange={(v) => act({ paused: v }, () => upd("todayPaused", v))} disabled={signed && sv.status === "loading"} />
        <ZRow title="Life moments" sub="Turn on a moment you're in" chev onClick={() => go("X24")} />
      </ZList>
      {p.neverTopics.length > 0 && <ZCard><b style={{ fontSize: 14 }}>Hidden topics</b><div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>{p.neverTopics.map((t) => <button type="button" key={t} className="zk-btn sec" style={{ width: "auto", minHeight: 40, padding: "0 14px" }} onClick={() => act({ restore_topic: t }, () => upd("neverTopics", p.neverTopics.filter((x) => x !== t)))} disabled={busy}>{t} · Show again</button>)}</div></ZCard>}
      {why && card && <ZSheet title="Why am I seeing this?" onClose={() => setWhy(false)}>
        <div className="zm-stack"><p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{card.why}</p><p className="zm-sub" style={{ margin: 0 }}>We never use private messages to personalise cards.</p>
          <ZBtn kind="sec" onClick={() => { act({ personalised: false }, () => upd("personalised", false), "Personalised cards are off"); setWhy(false); }}>Turn off personalised cards</ZBtn><ZBtn onClick={() => setWhy(false)}>Got it</ZBtn></div></ZSheet>}
    </Page>
  );
}

// ---------------------------------------------------------------- X22 Speak your language
export function X22({ back, say, ctx }) {
  const signed = Boolean(ctx?.user && ctx?.api);
  const accountScope = accountSessionScope(ctx, signed); const localScope = deviceScope(ctx, signed);
  const [langState, setLangState] = useState(() => ({ scope: localScope, value: readLanguageLocal(localScope) }));
  const l = useMemo(() => langState.scope === localScope ? langState.value : readLanguageLocal(localScope), [langState, localScope]);
  const [tr, setTr] = useState({ status: "idle" });
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const [syncState, setSyncState] = useState(() => ({ scope: accountScope, status: signed ? "loading" : "local", existing: [] }));
  const sync = syncState.scope === accountScope ? syncState : { scope: accountScope, status: signed ? "loading" : "local", existing: [] };
  const [syncTick, setSyncTick] = useState(0);
  const accountLanguageSaved = Object.keys(langFromAccount(sync.existing, LANGS)).length > 0;
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("lang", l.read || "en");
    document.documentElement.setAttribute("dir", isRtl(l.read) ? "rtl" : "ltr");
  }, [l.read]);
  useEffect(() => {
    if (!signed) { setSyncState({ scope: null, status: "local", existing: [] }); return undefined; }
    let live = true; setSyncState({ scope: accountScope, status: "loading", existing: [] });
    accountCtx.api("/api/preferences/me").then((d) => {
      if (!live) return;
      const list = Array.isArray(d?.preferences?.preferred_languages) ? d.preferences.preferred_languages : [];
      const next = normalizeLanguageLocal({ ...l, ...langFromAccount(list, LANGS) });
      setLangState({ scope: localScope, value: writeLanguageLocal(localScope, next) });
      setSyncState({ scope: accountScope, status: "account", existing: list });
    }).catch(() => live && setSyncState({ scope: accountScope, status: "error", existing: [] }));
    return () => { live = false; };
  }, [accountCtx, accountScope, localScope, signed, syncTick]);
  const upd = (patch) => {
    const next = writeLanguageLocal(localScope, { ...l, ...patch });
    setLangState({ scope: localScope, value: next });
    const body = signed && sync.status === "account" ? langToAccount(patch, l, sync.existing, LANGS) : null;
    if (body) accountCtx.api("/api/preferences/me", { method: "PUT", body }).then((d) => {
      const existing = d?.preferences?.preferred_languages;
      if (Array.isArray(existing)) setSyncState((current) => current.scope === accountScope ? { ...current, existing } : current);
    }).catch(() => {
      setSyncState((current) => current.scope === accountScope ? { ...current, status: "error" } : current);
      say?.("Couldn't save to your account. Kept on this device.");
    });
  };
  const label = (c) => LANGS.find((x) => x[0] === c)?.[1] || c;
  const supported = typeof window !== "undefined" && "Translator" in window;
  const demo = async () => {
    setTr({ status: "working" });
    try {
      const target = l.read; const source = "en";
      if (target === source) return setTr({ status: "same" });
      const av = await window.Translator.availability({ sourceLanguage: source, targetLanguage: target });
      if (av === "unavailable") return setTr({ status: "nopair" });
      const t = await window.Translator.create({ sourceLanguage: source, targetLanguage: target });
      setTr({ status: "ok", text: await t.translate("Hello, how are you today?") });
    } catch { setTr({ status: "error" }); }
  };
  const Sel = ({ k, label: lb }) => <ZField label={lb}><select className="zm-sel" value={l[k]} disabled={signed && sync.status === "loading"} onChange={(e) => upd({ [k]: e.target.value })}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></ZField>;
  return (
    <Page id="X22" bare>
      <Head title="Speak your language" onBack={back} />
      <ZPreviewBanner>{sync.status === "account" ? <>{accountLanguageSaved ? "Your reading and writing languages are saved to your account." : "Choose reading and writing languages to save them to your account. Current choices stay on this device."} Live translation of chats, listings and lessons isn't connected yet; the other choices here stay on this device.</> : sync.status === "loading" ? "Loading your account settings…" : sync.status === "error" ? <>We couldn't sync your language settings. Your choices stay on this device. <ZLink onClick={() => setSyncTick((n) => n + 1)}>Try again</ZLink></> : "Live translation of chats, listings and lessons isn't connected yet. Your choices are saved on this device and the layout already follows your language."}</ZPreviewBanner>
      <ZCard><div className="zm-two"><Sel k="read" label="You read in" /><Sel k="write" label="You write in" /></div></ZCard>
      <ZList>
        <Switch title="Translate chats" on={l.translateChats} onChange={(v) => upd({ translateChats: v })} disabled={signed && sync.status === "loading"} />
        <Switch title="Translate listings and lessons" on={l.translateListings} onChange={(v) => upd({ translateListings: v })} disabled={signed && sync.status === "loading"} />
        <Switch title="Read messages aloud" sub="Voice for those who prefer listening" on={l.readAloud} onChange={(v) => upd({readAloud: v })} disabled={signed && sync.status === "loading"} />
      </ZList>
      <div className="zm-lbl">Try it on this device</div>
      <ZCard>
        {supported ? <><p className="zm-sub" style={{ margin: "0 0 10px" }}>Your browser has built-in translation. This translates a sample sentence into {label(l.read)} on your device. Nothing is sent to HOWDI.</p>
          <BusyButton busy={tr.status === "working"} busyLabel="Translating" kind="sec" onClick={demo}>Translate a sample</BusyButton></>
          : <p className="zm-sub" style={{ margin: 0 }}>This browser has no built-in translation, so there is nothing to try yet.</p>}
        {tr.status === "ok" && <p role="status" style={{ margin: "10px 0 0", fontSize: 16, fontWeight: 700 }}>{tr.text}<small style={{ display: "block", fontWeight: 400, color: "var(--z-muted)" }}>Machine translated. It can be imperfect. Original: Hello, how are you today?</small></p>}
        {tr.status === "same" && <p className="zm-sub" role="status">Pick a different language to read in to try it.</p>}
        {tr.status === "nopair" && <p className="zm-sub" role="status">This language pair isn't available on your device.</p>}
        {tr.status === "error" && <p className="zm-sub" role="alert">Couldn't translate. Try again.</p>}
      </ZCard>
      <p className="zm-sub">The words in the app are English for now. Right-to-left languages (Urdu, Arabic, Persian, Hebrew) mirror the layout.</p>
    </Page>
  );
}

// ---------------------------------------------------------------- X23 Your first sale (guide + real shortcuts)
export function X23({ ctx, back, go, say }) {
  const [done, setDone] = useState(() => loadPrefs().firstSale);
  const flip = (i) => setDone(setPref("firstSale", done.map((d, j) => (j === i ? !d : d))).firstSale);
  const share = async () => { try { const u = `${window.location.origin}/`; if (navigator.share) await navigator.share({ title: "HOWDI", url: u }); else { await navigator.clipboard.writeText(u); say("Link copied"); } } catch { /* cancelled */ } };
  const steps = [
    ["Pick a skill", "Add what you can make or teach", "Open skill passport", () => go("X20")],
    ["Make a sample", "Learn a technique, then make your first piece", "Find a lesson", () => ctx.openArea?.("learn")],
    ["List it", "Add a name, price and photos", "Open selling", () => ctx.openArea?.("shop", "vendor")],
    ["Share it", "Send your listing to friends and groups", "Share HOWDI", share],
  ];
  const n = done.filter(Boolean).length; const next = done.findIndex((d) => !d);
  return (
    <Page id="X23" bare>
      <Head title="Your first sale" onBack={back} />
      <p className="zm-sub" style={{ fontSize: 14 }}>Four small steps from learning to earning. Go at your own pace. Tick a step when you've done it.</p>
      <div style={{ display: "flex", gap: 6 }} role="img" aria-label={`${n} of 4 steps done`}>{done.map((d, i) => <i key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: d ? "var(--z-cobalt)" : "var(--z-tile)" }} />)}</div>
      <ZList>{steps.map(([t, s], i) => <div key={t} className={`zm-check${done[i] ? " done" : ""}`}><span className="n" aria-hidden="true">{done[i] ? ZI.check : i + 1}</span><span className="zk-rt"><b>{t}</b><small>{s}</small></span><ZToggle on={done[i]} onChange={() => flip(i)} label={`${t} done`} /></div>)}</ZList>
      {next >= 0 ? <ZCard className="zm-today"><b>Next: {steps[next][0].toLowerCase()}</b><p>{steps[next][1]}.</p><ZBtn onClick={steps[next][3]}>{steps[next][2]}</ZBtn></ZCard>
        : <ZCard className="zm-today"><b>All four steps done.</b><p>Keep going: teach someone else what you've learned.</p><ZBtn onClick={() => ctx.openArea?.("learn")}>Open Learn</ZBtn></ZCard>}
      <p className="zm-sub">These steps are a guide. Sales are never guaranteed.</p>
    </Page>
  );
}

// ---------------------------------------------------------------- X24 Life moments (opt-in only, never inferred)
export function X24({ back, ctx, say }) {
  const signed = signedIn(ctx);
  const accountScope = accountSessionScope(ctx, signed); const localScope = deviceScope(ctx, signed);
  const [devState, setDevState] = useState(() => ({ scope: localScope, items: readTodayLocal(localScope) }));
  const dev = useMemo(() => devState.scope === localScope ? devState.items : readTodayLocal(localScope), [devState, localScope]);
  const saveDevice = (value) => setDevState({ scope: localScope, items: writeTodayLocal(localScope, value) });
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const [svState, setSvState] = useState(() => ({ scope: accountScope, status: signed ? "loading" : "device" })); // device | loading | ok (+saved, prefs) | off | down
  const sv = svState.scope === accountScope ? svState : { scope: accountScope, status: signed ? "loading" : "device" };
  const [busy, setBusy] = useState(false); const [askState, setAskState] = useState({ scope: accountScope, open: false });
  const ask = askState.scope === accountScope && askState.open;
  const setAsk = (open) => setAskState({ scope: accountScope, open });
  useEffect(() => {
    if (!signed) { setSvState({ scope: null, status: "device" }); return undefined; } let live = true;
    setSvState({ scope: accountScope, status: "loading" });
    accountCtx.api("/api/v8/me/today-prefs").then((d) => { const m = todayFromServer(d); if (live) setSvState(m ? { scope: accountScope, status: "ok", ...m } : { scope: accountScope, status: "down" }); }).catch((e) => { if (live) setSvState({ scope: accountScope, status: todayFail(e) }); });
    return () => { live = false; };
  }, [accountCtx, accountScope, signed]);
  const view = todayView(dev, sv); const m = view.moments || {};
  const setLocal = (key, on) => saveDevice({ ...dev, moments: { ...dev.moments, [key]: Boolean(on) } });
  const send = async (op, after) => {
    if (sv.status !== "ok" || busy) return false;
    setBusy(true);
    try { const r = todayFromServer(await accountCtx.api("/api/v8/me/today-prefs", { method: "PUT", body: todayBody(op, dev, sv) })); if (!r) throw new Error("bad response"); setSvState({ scope: accountScope, status: "ok", ...r }); if (after) after(); return true; }
    catch { say("Couldn't save that. Please try again."); return false; }
    finally { setBusy(false); }
  };
  const flip = (k) => {
    if (sv.status === "loading" || busy) return;
    const a = momentAction(k, view, sv);
    if (a.ask) { setAsk(true); return; }
    if (a.account) { send(a.op, () => { if (a.clearDevice) setLocal(a.clearDevice, false); }); return; }
    setLocal(k, a.local);
  };
  const yes = async () => { if (await send(consentOp, () => setLocal(SENSITIVE_MOMENT, false))) setAsk(false); }; // the account is the source once the person agrees
  const no = () => { setLocal(SENSITIVE_MOMENT, true); setAsk(false); say("New baby stays on this device only"); };
  const acct = sv.status === "ok" && sv.saved;
  const bannerText = sv.status === "loading" ? "Loading your account settings…"
    : acct ? "Saved to your account so it follows you across devices."
      : sv.status === "ok" ? "Account sync is ready. Your choices stay on this device until you save a change."
        : "Saved on this device only. A moment adds a suggestion to your Today card; nothing is hidden or locked.";
  return (
    <Page id="X24" bare>
      <Head title="Life moments" onBack={back} />
      <ZPreviewBanner>{bannerText} A moment only adds a suggestion to your Today card. Nothing is hidden or locked.</ZPreviewBanner>
      {sv.status === "down" && <ZNote kind="err" icon={ZI.alert}>We couldn't reach your saved settings, so changes stay on this device for now.</ZNote>}
      <p className="zm-sub" style={{ fontSize: 14 }}>Tell us what's going on and we'll suggest helpful things. We never guess a moment for you, and we don't offer sensitive ones.</p>
      <ZList>{MOMENTS.map(([k, t, s]) => <Switch key={k} title={t} sub={s} on={Boolean(m[k])} onChange={() => flip(k)} disabled={(signed && sv.status === "loading") || busy} />)}</ZList>
      <p className="zm-sub">Turn any of them off whenever you like.</p>
      {ask && <ZSheet title="Save New baby to your account?" onClose={() => setAsk(false)}>
        <div className="zm-stack"><p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>Saving it to your account lets it follow you across your devices. You can remove it any time by turning it off. Only this choice is saved, with no dates, names or details.</p>
          <ZBtn onClick={yes} disabled={busy}>Save to my account</ZBtn><ZBtn kind="sec" onClick={no} disabled={busy}>Keep on this device only</ZBtn></div></ZSheet>}
    </Page>
  );
}

// ---------------------------------------------------------------- X25 Trust badge (preview built from what is on the account)
export function X25({ ctx, back }) {
  const u = ctx?.user || {};
  const items = [
    ["Account created", signedIn(ctx), "You're signed in"],
    ["Phone added", Boolean(u.phone || u.mobile), "A number is on your account"],
    ["Email added", Boolean(u.email), "An email is on your account"],
  ];
  const lvl = items.filter((i) => i[1]).length;
  return (
    <Page id="X25" bare>
      <Head title="Trust badge" onBack={back} />
      <ZPreviewBanner>A preview from what's on your account. Identity checks, completed work and reviews aren't connected yet, so this isn't a real trust score and others can't see it.</ZPreviewBanner>
      <ZCard><div className="zm-hero"><span className="ic" style={{ borderRadius: 99 }}>{ZI.shield}</span><h2 style={{ fontSize: 20 }}>{lvl ? `Getting started — Level ${lvl}` : "Not started yet"}</h2><p style={{ fontSize: 13 }}>What others will see next to your name, once this is connected</p></div></ZCard>
      <div className="zm-lbl">How trust is earned</div>
      <ZList>
        {items.map(([t, ok, s]) => <div key={t} className={`zm-check${ok ? " done" : ""}`}><span className="n" aria-hidden="true">{ok ? ZI.check : "·"}</span><span className="zk-rt"><b>{t}</b><small>{ok ? s : "Not yet"}</small></span></div>)}
        {["Identity verified", "Work completed", "Reviews from others"].map((t) => <div key={t} className="zm-check"><span className="n" aria-hidden="true">·</span><span className="zk-rt"><b>{t}</b><small>Not connected yet</small></span></div>)}
      </ZList>
      <ZNote kind="lock">Only your badge level will be public. Your documents and number are never shown to others.</ZNote>
    </Page>
  );
}

// ---------------------------------------------------------------- X26 Your week (real: the days you opened HOWDI on this device)
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
export function X26({ back, ctx }) {
  const signed = signedIn(ctx);
  const accountScope = accountSessionScope(ctx, signed); const localScope = deviceScope(ctx, signed);
  const [localState, setLocalState] = useState(() => ({ scope: localScope, days: recordLocalActiveDay(localScope) }));
  const localDays = useMemo(() => localState.scope === localScope ? localState.days : readLocalActiveDays(localScope), [localState, localScope]);
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const [srvState, setSrvState] = useState(() => ({ scope: accountScope, value: signed ? "loading" : null }));
  const srv = srvState.scope === accountScope ? srvState.value : signed ? "loading" : null;
  useEffect(() => {
    const days = recordLocalActiveDay(localScope);
    setLocalState({ scope: localScope, days });
  }, [localScope]);
  useEffect(() => {
    if (!signed) { setSrvState({ scope: null, value: null }); return undefined; }
    let live = true; setSrvState({ scope: accountScope, value: "loading" });
    accountCtx.api("/api/v8/me/active-day", { method: "POST", body: {} }).then((d) => { if (live) setSrvState({ scope: accountScope, value: fromServer(d) }); }).catch(() => { if (live) setSrvState({ scope: accountScope, value: null }); });
    return () => { live = false; };
  }, [accountCtx, accountScope, signed]);
  const server = srv && srv !== "loading" ? srv : null; const loading = srv === "loading";
  const week = server ? server.days : loading ? Array(7).fill(false) : weekActivity({ activeDays: localDays }); const n = week.filter(Boolean).length; const today = server ? server.todayIndex : (new Date().getDay() + 6) % 7;
  return (
    <Page id="X26" bare>
      <Head title="Your week" onBack={back} />
      <ZPreviewBanner>{loading ? "Checking your week…" : banner(server)}</ZPreviewBanner>
      <ZCard><small style={{ color: "var(--z-muted)" }}>Days you opened HOWDI</small><div style={{ fontSize: 26, fontWeight: 800 }}>{loading ? "…" : `${n} of 7`}</div>
        <div className="zm-week" role="img" aria-label={loading ? "Loading your week" : `Opened on ${n} of 7 days this week`}>{week.map((on, i) => <div key={i} className={on ? "on" : ""}><i style={{ height: on ? 60 : 16, outline: i === today ? "2px solid var(--z-cobalt)" : "none" }} /><small>{DAYS[i]}</small></div>)}</div></ZCard>
      <ZList>
        <ZRow title="Lessons finished" sub="Not connected yet" right={<b>—</b>} />
        <ZRow title="Things made" sub="Not connected yet" right={<b>—</b>} />
        <ZRow title="Recorded earnings" sub="Payout isn't active" right={<b>—</b>} />
      </ZList>
      <p className="zm-sub">Rest days are fine. There are no streaks to lose.</p>
    </Page>
  );
}

// ---------------------------------------------------------------- X30 Waiting-states kit (live demos of the shared components)
export function X30({ back }) {
  const [pct, setPct] = useState(0); const [run, setRun] = useState(false); const [fin, setFin] = useState(false);
  const [save, setSave] = useState(""); const [busy, setBusy] = useState(false); const [think, setThink] = useState(false);
  const t1 = useRef(null); const t2 = useRef(null);
  useEffect(() => () => { clearInterval(t1.current); clearTimeout(t2.current); }, []);
  const create = () => { setFin(false); setPct(0); setRun(true); clearInterval(t1.current); t1.current = setInterval(() => setPct((p) => { if (p >= 100) { clearInterval(t1.current); setRun(false); setFin(true); return 100; } return p + 10; }), 350); };
  const doSave = (fail) => { setSave("saving"); clearTimeout(t2.current); t2.current = setTimeout(() => setSave(fail ? "error" : "saved"), 900); };
  const doBusy = () => { setBusy(true); clearTimeout(t2.current); t2.current = setTimeout(() => setBusy(false), 1400); };
  return (
    <Page id="X30" bare>
      <Head title="Waiting states" onBack={back} />
      <ZPreviewBanner>Review screen. These are the shared loading, creating and saving patterns every module uses. They use only timers, not real jobs.</ZPreviewBanner>
      <div className="zm-lbl">Thinking</div>
      {think ? <Thinking /> : <ZBtn kind="sec" onClick={() => { setThink(true); clearTimeout(t2.current); t2.current = setTimeout(() => setThink(false), 2500); }}>Show thinking</ZBtn>}
      <div className="zm-lbl">Creating</div>
      <ZCard><Ring pct={pct} />
        <p role="status" style={{ textAlign: "center", fontWeight: 700, margin: "6px 0" }}>{fin ? "Your card is ready" : run ? "Creating your card" : "Not started"}</p>
        <ZBtn kind="sec" onClick={create} disabled={run}>{run ? "Working…" : fin ? "Make another" : "Start"}</ZBtn></ZCard>
      <div className="zm-lbl">Uploading</div>
      <ZList><UploadRow name="[File name]" size="[size]" pct={72} state="run" /><UploadRow name="[File name]" size="[size]" pct={40} state="pause" /><UploadRow name="[File name]" size="[size]" state="fail" onRetry={() => {}} /><UploadRow name="[File name]" size="[size]" state="wait" /></ZList>
      <div className="zm-lbl">Checking</div>
      <ZCard><div style={{ display: "flex", alignItems: "center", gap: 12 }}><Spin lg /><span><b>We're checking your details</b><small style={{ display: "block", color: "var(--z-muted)" }}>This usually takes a while. You don't need to wait here.</small></span></div><div style={{ marginTop: 12 }}><Bar ind /></div></ZCard>
      <div className="zm-lbl">Buttons and saving</div>
      <ZCard><div className="zm-stack"><BusyButton busy={busy} busyLabel="Saving" onClick={doBusy}>Save</BusyButton>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><ZBtn kind="sec" full={false} style={{ width: "auto", padding: "0 14px" }} onClick={() => doSave(false)}>Save ok</ZBtn><ZBtn kind="sec" full={false} style={{ width: "auto", padding: "0 14px" }} onClick={() => doSave(true)}>Save fails</ZBtn><SaveState state={save} onRetry={() => doSave(false)} /></div></div></ZCard>
      <p className="zm-sub">With Reduce motion on, spinners and bars stay still and the words carry the meaning.</p>
    </Page>
  );
}
