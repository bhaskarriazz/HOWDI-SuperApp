// XA01 Notifications · XA02 Data & storage · XA03 Auto-download · XA04 Change number (renamed from X01–X04 to stop colliding with approved Gallery X01–X04: Home Desktop / Connect Desktop / SmartView Desktop / Home Tablet) · X05 Change email · X06 Accessibility ·
// X07 Blocked & muted · X08 Pause or delete account · X09 About · X10 Permission prompt · X11 Report — Zen V2.
// ZEN V2 CONSISTENT — NEW PROPOSAL (visuals founder-approved 2026-10-15). Everything is device-local unless stated; where a backend
// route does not exist the screen says so plainly and sends nothing (no invented contracts).
import { useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZRow, ZToggle, ZField, ZInput, ZSheet, ZLink, ZPreviewBanner, ZSeg } from "../ZenKit.jsx";
import { loadV8Prefs, saveV8Prefs, applyV8Prefs } from "../../V8System.jsx";
import { AUTO_PRESETS, DEFAULTS, loadPrefs, setPref } from "../../../howdiNewPrefs.js";
import { Page, Head } from "./homeShared.jsx";
import { Bar, BusyButton, SaveState, Spin } from "./WaitKit.jsx";
import { fromAccount, toAccount } from "./notifSync.mjs";
import { safetyApi, describeError, REPORT_REASONS, validHandle, cleanHandle } from "./safetyClient.mjs";
import { sessionRequests } from "../sessionRequest.mjs";
import { HOWDI_FCM_ACCOUNT_KEY, HOWDI_FCM_ACTIVE_KEY, HOWDI_FCM_TOKEN_KEY, accountScopeForPush } from "../../push/push-core.mjs";
import { enableHowdiPush, disableHowdiPush } from "../../push/howdi-push.mjs";
import pkg from "../../../../package.json";
import ribbon from "../../../assets/howdi-ribbon.png";
import "./home-more.css";

const Switch = ({ title, sub, on, onChange, disabled }) => <ZRow title={title} sub={sub} right={<ZToggle on={on} onChange={onChange} label={title} disabled={disabled} />} />;
const maskPhone = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 4 ? `••••• ••${d.slice(-3)}` : ""; };
const maskEmail = (e) => { const s = String(e || ""); const i = s.indexOf("@"); return i > 1 ? `${s.slice(0, 2)}••••${s.slice(i)}` : ""; };
const mb = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : `${Math.max(0.1, n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);
const x07LocalKey = (scope) => `howdi.x07.local.v1:${encodeURIComponent(scope)}`;
function normalizeX07Local(value) {
  const clean = (items) => {
    const seen = new Set();
    return (Array.isArray(items) ? items : []).map(cleanHandle).filter((handle) => {
      const key = handle.toLowerCase();
      if (!validHandle(handle) || seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0, 200);
  };
  return { blocked: clean(value?.blocked), muted: clean(value?.muted) };
}
function readX07Local(scope) {
  try { return normalizeX07Local(JSON.parse(window.localStorage.getItem(x07LocalKey(scope)) || "{}")); }
  catch { return normalizeX07Local(null); }
}
function writeX07Local(scope, value) {
  const normalized = normalizeX07Local(value);
  try { window.localStorage.setItem(x07LocalKey(scope), JSON.stringify(normalized)); } catch { /* device storage may be unavailable */ }
  return normalized;
}

// ---------------------------------------------------------------- XA01 Notifications
export function XA01({ back, go, say, ctx }) {
  const [n, setN] = useState(() => loadPrefs().notif);
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  useEffect(() => {
    const refreshPermission = () => setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    window.addEventListener("focus", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    return () => { window.removeEventListener("focus", refreshPermission); document.removeEventListener("visibilitychange", refreshPermission); };
  }, []);
  const signedIn = Boolean(ctx?.user && ctx?.api);
  // Notification preferences are account-scoped on the server. Re-load when the authenticated account changes,
  // and never let a late response from the previous account update this screen.
  const accountIdentity = ctx?.user?.id ?? ctx?.user?.public_username ?? ctx?.user?.username ?? "unidentified";
  const accountScope = signedIn ? JSON.stringify([accountIdentity, ctx.sessionBoundary || "no-boundary", ctx.authEpoch ?? "unknown"]) : null;
  const currentScope = useRef(accountScope); currentScope.current = accountScope;
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const loadSequence = useRef(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [sync, setSync] = useState(signedIn ? "loading" : "local"); // loading | account | local | load-error
  const [resolvedScope, setResolvedScope] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const scopedSync = Object.is(resolvedScope, accountScope) ? sync : signedIn ? "loading" : "local";
  const scopedSaveError = saveError && Object.is(saveError.scope, accountScope) ? saveError.patch : null;
  useEffect(() => {
    if (!signedIn) { setSync("local"); setResolvedScope(null); setSaving(false); setSaveError(null); return undefined; }
    let live = true; const scope = accountScope; const seq = ++loadSequence.current;
    setSync("loading"); setResolvedScope(null); setSaving(false); setSaveError(null);
    accountCtx.api("/api/notifications/preferences/me")
      .then((d) => { if (!live || seq !== loadSequence.current || !Object.is(currentScope.current, scope)) return; setN(setPref("notif", fromAccount(d?.preferences)).notif); setResolvedScope(scope); setSync("account"); })
      .catch(() => { if (live && seq === loadSequence.current && Object.is(currentScope.current, scope)) { setResolvedScope(scope); setSync("load-error"); } });
    return () => { live = false; if (loadSequence.current === seq) loadSequence.current += 1; };
  }, [signedIn, accountScope, accountCtx, loadAttempt]);
  const accountReady = signedIn && scopedSync === "account" && Object.is(resolvedScope, accountScope);
  const scopeLoading = signedIn && !Object.is(resolvedScope, accountScope);
  const shownN = signedIn && !accountReady ? { ...n, ...DEFAULTS.notif, mentions: n.mentions, followers: n.followers, likes: n.likes, rides: n.rides } : n;
  const save = async (patch) => {
    const body = toAccount({ ...(scopedSaveError || {}), ...(patch || {}) });
    if (!body || !accountReady || saving) return;
    const scope = accountScope; setSaving(true); setSaveError(null);
    try {
      await accountCtx.api("/api/notifications/preferences/me", { method: "PUT", body });
      if (Object.is(currentScope.current, scope)) setSync("account");
    } catch {
      if (Object.is(currentScope.current, scope)) { setSaveError({ scope, patch: { ...(scopedSaveError || {}), ...(patch || {}) } }); say?.("Couldn't save to your account. The change is kept on this device."); }
    } finally { if (Object.is(currentScope.current, scope)) setSaving(false); }
  };
  const upd = (patch) => { setN(setPref("notif", patch).notif); if (accountReady) void save(patch); };
  const accountBusy = signedIn && (scopeLoading || scopedSync === "loading" || saving);
  const retryLoad = () => setLoadAttempt((v) => v + 1);
  const localPushMatches = () => {
    try { return Boolean(localStorage.getItem(HOWDI_FCM_ACTIVE_KEY) === "1" && localStorage.getItem(HOWDI_FCM_TOKEN_KEY) && localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) === accountScopeForPush(ctx?.user)); }
    catch { return false; }
  };
  const pushOn = signedIn ? Boolean(shownN.push && localPushMatches()) : Boolean(shownN.push);
  const turnPush = async (on) => {
    if (pushBusy) return;
    setPushError("");
    if (on && perm === "default") { go("X10"); return; }
    if (!signedIn) { ctx?.requireLogin?.(); say?.("Sign in to enable push notifications"); return; }
    if (!accountReady) { setPushError("Account notification settings are unavailable. Retry loading them before changing push."); return; }
    setPushBusy(true);
    try {
      if (on) {
        const isCurrent = () => Object.is(currentScope.current, accountScope) && Boolean(ctx?.isCurrentBoundary?.(ctx.sessionBoundary));
        const result = await enableHowdiPush({ user: ctx.user, api: accountCtx.api, isCurrent });
        if (!result.ok) {
          const label = ({ FIREBASE_CONFIG_MISSING: "Push is not configured for this HOWDI build.", PERMISSION_DENIED: "Notifications are blocked in browser settings.", PERMISSION_REQUIRED: "Allow browser notifications first.", ACCOUNT_SCOPE_MISMATCH: "This device still has a token bound to another account. Sign out of that account and retry.", TOKEN_SCOPE_UNKNOWN: "An older push token has no verified account binding. Sign out and contact support before enabling push.", SERVICE_WORKER_CONFLICT: "Another service worker is active on this site; push setup is paused.", PUSH_UNSUPPORTED: "Web push is unavailable in this browser or connection.", MESSAGING_UNSUPPORTED: "This browser does not support Firebase Web Messaging.", TOKEN_UNAVAILABLE: "Firebase did not provide a push token.", SESSION_CHANGED: "Your account changed during setup. Please retry." })[result.code] || "Push could not be enabled. Please retry.";
          setPushError(label); return;
        }
        try {
          await accountCtx.api("/api/notifications/preferences/me", { method: "PUT", body: { push_enabled: true } });
        } catch {
          const rollback = await disableHowdiPush({ user: ctx.user, api: accountCtx.api });
          setPushError(rollback.ok
            ? "The device registered, but HOWDI could not save this preference. Push registration was rolled back; retry later."
            : "HOWDI could not save the preference or confirm token revocation. Push may still be registered; retry turning it off.");
          return;
        }
        setN(setPref("notif", { push: true }).notif); setSync("account"); say?.("Push is on for this browser");
      } else {
        const result = await disableHowdiPush({ user: ctx.user, api: accountCtx.api });
        if (!result.ok) {
          setPushError(result.code === "ACCOUNT_SCOPE_MISMATCH"
            ? "This device's token belongs to a different account. Sign out of that account to revoke it."
            : result.code === "WORKER_STATE_UNAVAILABLE"
              ? "HOWDI couldn't confirm this browser's push worker stopped. The setting remains on; retry."
              : "HOWDI could not confirm token revocation. Push remains on; retry.");
          return;
        }
        setN(setPref("notif", { push: false }).notif);
        try { await accountCtx.api("/api/notifications/preferences/me", { method: "PUT", body: { push_enabled: false } }); setSync("account"); }
        catch { setPushError("This browser's token was revoked, but the account preference could not be synced. Retry saving account settings."); }
      }
    } finally { setPushBusy(false); }
  };
  const off = !shownN.push;
  return (
    <Page id="XA01" bare>
      <Head title="Notifications" onBack={back} />
      {scopedSync === "load-error" ? <ZNote kind="err">Couldn't reach your account settings. Account-level changes won't sync until you retry. <ZLink onClick={retryLoad} aria-label="Retry loading account notification settings">Retry</ZLink></ZNote>
        : scopedSaveError ? <ZNote kind="err">Couldn't save the last change to your account. It is kept on this device. <ZLink onClick={() => void save(scopedSaveError)} disabled={saving} aria-label="Retry saving account notification settings">Retry</ZLink></ZNote>
          : <ZPreviewBanner>{saving ? "Saving your account settings…" : scopedSync === "account" ? "Push, messages, orders, offers, email and quiet hours are saved to your account. Mentions, followers, likes and rides are saved on this device." : scopedSync === "loading" ? "Loading your account settings…" : "Sign in to save these to your account. For now they are saved on this device."}</ZPreviewBanner>}
      {perm === "denied" && <ZNote kind="err" icon={ZI.alert}>Notifications are blocked for HOWDI in your browser or phone settings. Allow them there to receive any.</ZNote>}
      {perm === "unsupported" && <ZNote icon={ZI.info}>This browser can't show notifications. Push delivery is unavailable here.</ZNote>}
      {signedIn && shownN.push && !localPushMatches() && <ZNote icon={ZI.info}>Push preferences are on for your account, but this browser has no confirmed HOWDI device registration.</ZNote>}
      {pushError && <ZNote kind="err">{pushError}</ZNote>}
      <ZList><Switch title="Push notifications" sub="Register or revoke this browser's device token" on={pushOn && perm !== "denied"} onChange={turnPush} disabled={perm === "denied" || perm === "unsupported" || accountBusy || pushBusy} /></ZList>
      <div className="zm-lbl">Activity</div>
      <ZList>
        <Switch title="Messages" on={shownN.messages} onChange={(v) => upd({ messages: v })} disabled={off || accountBusy} />
        <Switch title="Mentions and replies" on={shownN.mentions} onChange={(v) => upd({ mentions: v })} disabled={off} />
        <Switch title="New followers" on={shownN.followers} onChange={(v) => upd({ followers: v })} disabled={off} />
        <Switch title="Likes and comments" on={shownN.likes} onChange={(v) => upd({ likes: v })} disabled={off} />
      </ZList>
      <div className="zm-lbl">Updates</div>
      <ZList>
        <Switch title="Orders and delivery" on={shownN.orders} onChange={(v) => upd({ orders: v })} disabled={off || accountBusy} />
        <Switch title="Rides" on={shownN.rides} onChange={(v) => upd({ rides: v })} disabled={off} />
        <Switch title="Offers and rewards" on={shownN.offers} onChange={(v) => upd({ offers: v })} disabled={off || accountBusy} />
      </ZList>
      <div className="zm-lbl">Quiet time</div>
      <ZList>
        <Switch title="Quiet hours" sub={shownN.quiet ? `${shownN.quietFrom} to ${shownN.quietTo}, no sounds` : "Off"} on={shownN.quiet} onChange={(v) => upd({ quiet: v })} disabled={off || accountBusy} />
        {shownN.quiet && !off && <div className="zk-row" style={{ gap: 12 }}>
          <ZField label="From" className="zm-grow"><ZInput type="time" value={shownN.quietFrom} disabled={accountBusy} onChange={(e) => upd({ quietFrom: e.target.value || "22:00" })} /></ZField>
          <ZField label="To" className="zm-grow"><ZInput type="time" value={shownN.quietTo} disabled={accountBusy} onChange={(e) => upd({ quietTo: e.target.value || "07:00" })} /></ZField>
        </div>}
        <Switch title="Email notifications" sub="Receipts and account notices are always sent" on={shownN.email} onChange={(v) => upd({ email: v })} disabled={accountBusy} />
      </ZList>
      <ZBtn kind="sec" disabled={accountBusy} onClick={() => { upd(DEFAULTS.notif); say("Back to the default settings"); }}>Reset to default</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- X10 Permission prompt (priming before the system dialog)
export function X10({ back, say, ctx }) {
  const supported = typeof Notification !== "undefined";
  const [perm, setPerm] = useState(() => (supported ? Notification.permission : "unsupported"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  useEffect(() => {
    const refreshPermission = () => setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    window.addEventListener("focus", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    return () => { window.removeEventListener("focus", refreshPermission); document.removeEventListener("visibilitychange", refreshPermission); };
  }, []);
  const ask = async () => {
    if (!supported) return;
    setBusy(true); setError("");
    try {
      const r = perm === "default" ? await Notification.requestPermission() : Notification.permission; setPerm(r);
      if (r !== "granted") { say("No problem. You can turn notifications on later in Settings"); if (r === "denied") back(); return; }
      if (!ctx?.user || typeof ctx?.api !== "function") {
        setError("Browser permission is granted. Sign in to HOWDI before this browser can register for account notifications.");
        return;
      }
      const isCurrent = () => Boolean(ctx?.isCurrentBoundary?.(ctx.sessionBoundary));
      const result = await enableHowdiPush({ user: ctx.user, api: accountCtx.api, isCurrent });
      if (!result.ok) {
        const messages = {
          FIREBASE_CONFIG_MISSING: "Browser permission is granted, but Firebase Web Push is not configured for this build.",
          ACCOUNT_SCOPE_MISMATCH: "This browser still has a push token for another account. Sign out of that account to continue.",
          TOKEN_SCOPE_UNKNOWN: "An older push token has no verified account binding. Sign out and contact support before enabling push.",
          SERVICE_WORKER_CONFLICT: "Another service worker is active, so HOWDI has paused push setup.",
          PUSH_UNSUPPORTED: "This browser or connection does not support web push.",
          MESSAGING_UNSUPPORTED: "This browser does not support Firebase Web Messaging.",
          SESSION_CHANGED: "Your account changed during setup. Please retry.",
        };
        setError(messages[result.code] || "HOWDI could not register this browser for push. Please retry.");
        return;
      }
      try {
        await accountCtx.api("/api/notifications/preferences/me", { method: "PUT", body: { push_enabled: true } });
      } catch {
        const rollback = await disableHowdiPush({ user: ctx.user, api: accountCtx.api });
        setError(rollback.ok
          ? "The token registered, but HOWDI could not save your preference. The registration was rolled back; retry later."
          : "HOWDI could not save your preference or confirm token revocation. Push may still be registered; retry in Settings.");
        return;
      }
      setPref("notif", { push: true });
      say("Push is on for this browser");
      back();
    }
    catch { setError("HOWDI couldn't finish push setup. Your browser permission is unchanged; retry in Settings."); }
    finally { setBusy(false); }
  };
  return (
    <Page id="X10" bare>
      <Head title="Permissions" onBack={back} />
      <div className="zm-hero"><span className="ic">{ZI.bell}</span><h2>Stay in the loop?</h2><p>We'll only notify you about things you choose, like messages, orders and class reminders.</p></div>
      <ZList>
        <ZRow icon={ZI.info} title="Why we ask" sub="You can change this any time in Settings" />
        <ZRow icon={ZI.bell} title="What we send" sub="Messages, orders, rides, class reminders" />
      </ZList>
      {perm === "denied" && <ZNote kind="err" icon={ZI.alert}>Notifications are blocked for HOWDI in your browser or phone settings. Allow them there, then come back.</ZNote>}
      {perm === "unsupported" && <ZNote icon={ZI.info}>This browser can't show notifications.</ZNote>}
      {error && <ZNote kind="err">{error}</ZNote>}
      <div style={{ flex: 1 }} />
      <BusyButton busy={busy} busyLabel={perm === "granted" ? "Registering" : "Asking"} onClick={ask} disabled={perm === "denied" || perm === "unsupported"}>{perm === "granted" ? (error ? "Retry setup" : "Enable notifications") : "Allow notifications"}</BusyButton>
      <ZBtn kind="ghost" onClick={back}>Not now</ZBtn>
      <p className="zm-sub" style={{ textAlign: "center" }}>Camera, contacts, location and microphone are asked only when you use something that needs them.</p>
    </Page>
  );
}

// ---------------------------------------------------------------- XA02 Data & storage
export function XA02({ back, go, say }) {
  const [d, setD] = useState(() => loadPrefs().data);
  const [est, setEst] = useState({ status: "loading" });
  const [sheet, setSheet] = useState(false); const [busy, setBusy] = useState(false);
  const measure = () => {
    if (!navigator.storage?.estimate) return setEst({ status: "unsupported" });
    setEst({ status: "loading" });
    navigator.storage.estimate().then((r) => setEst({ status: "ready", usage: r.usage || 0, quota: r.quota || 0 })).catch(() => setEst({ status: "error" }));
  };
  useEffect(measure, []);
  const upd = (patch) => setD(setPref("data", patch).data);
  const free = async () => {
    setBusy(true);
    try { const keys = await (window.caches ? caches.keys() : Promise.resolve([])); await Promise.all(keys.map((k) => caches.delete(k))); say(keys.length ? "Saved copies cleared. Your account and settings are untouched" : "Nothing to clear"); }
    catch { say("Couldn't clear. Try again"); }
    setBusy(false); setSheet(false); measure();
  };
  const Q = ({ k, label }) => <div className="zk-row zm-wrapr"><span className="zk-rt"><b>{label}</b>{k === "videoQ" && <small>High uses more data and storage</small>}</span>
    <div className="zm-seg3" role="group" aria-label={`${label} upload quality`}>{[["low", "Low"], ["standard", "Standard"], ["high", "High"]].map(([v, l]) => <button type="button" key={v} aria-pressed={d[k] === v} onClick={() => upd({ [k]: v })}>{l}</button>)}</div></div>;
  const pct = est.status === "ready" && est.quota ? Math.max(1, Math.round((est.usage / est.quota) * 100)) : 0;
  return (
    <Page id="XA02" bare>
      <Head title="Data & storage" onBack={back} />
      <ZCard>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><b>Stored on this device</b>{est.status === "ready" ? <b>{mb(est.usage)}</b> : est.status === "loading" ? <Spin /> : <small>—</small>}</div>
        {est.status === "ready" && <div style={{ marginTop: 10 }}><Bar pct={pct} /><small style={{ color: "var(--z-muted)", display: "block", marginTop: 8 }}>HOWDI can use up to {mb(est.quota)} on this device. A split by photos, videos and documents isn't available.</small></div>}
        {est.status === "unsupported" && <small style={{ color: "var(--z-muted)" }}>This browser doesn't report storage use.</small>}
        {est.status === "error" && <small className="zm-sub">Couldn't read storage use. <ZLink onClick={measure}>Try again</ZLink></small>}
        <ZBtn kind="sec" style={{ marginTop: 12 }} onClick={() => setSheet(true)}>Free up space</ZBtn>
      </ZCard>
      <div className="zm-lbl">Network use</div>
      <ZList>
        <ZRow title="Auto-download media" sub="Photos, video, audio, documents" chev onClick={() => go("XA03")} />
        <Switch title="Data saver" sub="Smaller images, no autoplay" on={d.saver} onChange={(v) => upd({ saver: v })} />
        <Switch title="Use less data for calls" sub="Lower call quality to save data" on={d.lowCalls} onChange={(v) => upd({ lowCalls: v })} />
      </ZList>
      <div className="zm-lbl">Upload quality</div>
      <ZList><Q k="photoQ" label="Photos" /><Q k="videoQ" label="Videos" /></ZList>
      <p className="zm-sub">Standard is the default. Your choice only changes what you send, never what others see in the original. Saved on this device.</p>
      {sheet && <ZSheet title="Free up space?" sub="This clears saved copies HOWDI keeps for speed. Your account, messages and settings are not touched. Some screens may load more slowly the first time." onClose={() => setSheet(false)}>
        <div className="zk-confirm"><ZBtn kind="sec" onClick={() => setSheet(false)}>Cancel</ZBtn><BusyButton busy={busy} busyLabel="Clearing" onClick={free}>Clear saved copies</BusyButton></div></ZSheet>}
    </Page>
  );
}

// ---------------------------------------------------------------- XA03 Auto-download
const KINDS = [["photos", "Photos", ""], ["videos", "Videos", "Large videos ask first"], ["audio", "Audio and voice notes", ""], ["docs", "Documents", "PDF, Word, sheets"]];
export function XA03({ back }) {
  const [a, setA] = useState(() => loadPrefs().auto); const [d] = useState(() => loadPrefs().data);
  const save = (n) => setA(setPref("auto", n).auto);
  const flip = (k, i) => { const row = a[k].slice(); row[i] = !row[i]; save({ ...a, [k]: row }); };
  const preset = Object.entries(AUTO_PRESETS).find(([, v]) => JSON.stringify(v) === JSON.stringify(a))?.[0];
  return (
    <Page id="XA03" bare>
      <Head title="Auto-download media" onBack={back} />
      <p className="zm-sub" style={{ fontSize: 14 }}>Choose what downloads by itself. Anything you skip is one tap away. Saved on this device.</p>
      <div className="zk-card np zm-grid" role="group" aria-label="Auto-download by network">
        <span /><span className="cap">WI-FI</span><span className="cap">DATA</span><span className="cap">ROAM</span>
        {KINDS.map(([k, label, sub]) => (<div key={k} style={{ display: "contents" }}>
          <div className="rowline" />
          <div className="k"><span><b>{label}</b>{sub && <small>{sub}</small>}</span></div>
          {["Wi-Fi", "mobile data", "roaming"].map((n, i) => <div className="c" key={n}><label><input type="checkbox" checked={a[k][i]} onChange={() => flip(k, i)} aria-label={`${label} on ${n}`} /></label></div>)}
        </div>))}
      </div>
      <div className="zm-lbl">Quick presets</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="group" aria-label="Presets">
        {[["balanced", "Balanced"], ["wifi", "Wi-Fi only"], ["never", "Never"]].map(([k, l]) => <button type="button" key={k} className={`zk-btn ${preset === k ? "pri" : "sec"}`} aria-pressed={preset === k} style={{ width: "auto", padding: "0 18px" }} onClick={() => save(AUTO_PRESETS[k])}>{l}</button>)}
      </div>
      <ZLink onClick={() => save(DEFAULTS.auto)} style={{ textAlign: "left", minHeight: 44 }}>Reset to default</ZLink>
      <p className="zm-sub">{d.saver ? "Data saver is on, so mobile data and roaming downloads pause no matter what is ticked here." : "When Data saver is on, mobile data and roaming downloads pause no matter what is ticked here."}</p>
    </Page>
  );
}

// ---------------------------------------------------------------- XA04 Change number / X05 Change email (no backend route yet: validates, sends nothing)
export function XA04({ ctx, back, say }) {
  const [num, setNum] = useState(""); const [pw, setPw] = useState("");
  const digits = num.replace(/\D/g, ""); const valid = digits.length === 10;
  const cur = maskPhone(ctx?.user?.phone || ctx?.user?.mobile);
  return (
    <Page id="XA04" bare>
      <Head title="Change your number" onBack={back} />
      <ZPreviewBanner>Changing your number isn't connected yet. Nothing is sent or changed. We'll switch this on when the secure service is ready.</ZPreviewBanner>
      <p className="zm-sub" style={{ fontSize: 14 }}>Your account, posts, orders and rewards stay the same. Only the number you log in with changes.</p>
      <ZCard><div className="zm-stack">
        <ZField label="Current number"><ZInput value={cur || "Not shown"} readOnly aria-readonly="true" /></ZField>
        <ZField label="New number" hint={num && !valid ? "Enter 10 digits" : undefined}><ZInput type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" value={num} onChange={(e) => setNum(e.target.value)} aria-invalid={Boolean(num) && !valid} /></ZField>
        <ZField label="Your password"><ZInput type="password" autoComplete="current-password" placeholder="Confirm it's you" value={pw} onChange={(e) => setPw(e.target.value)} /></ZField>
        <ZBtn disabled={!valid || !pw} onClick={() => say("Not connected yet. Nothing was sent")}>Send code to new number</ZBtn>
      </div></ZCard>
      <ZNote kind="shield">We'll text a 4-digit code to the new number, and send a notice to your old number and email so nobody can change it without you knowing.</ZNote>
      <p className="zm-sub" style={{ textAlign: "center" }}>After the code, you'll be logged out of other devices.</p>
      <ZLink onClick={() => say("Recovery help is in Help and support")} style={{ minHeight: 48 }}>I no longer have my old number</ZLink>
    </Page>
  );
}
export function X05({ ctx, back, say }) {
  const [email, setEmail] = useState("");
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim());
  const cur = maskEmail(ctx?.user?.email);
  return (
    <Page id="X05" bare>
      <Head title="Change your email" onBack={back} />
      <ZPreviewBanner>Changing your email isn't connected yet. Nothing is sent or changed.</ZPreviewBanner>
      <p className="zm-sub" style={{ fontSize: 14 }}>Use Gmail or any other email. We use it for receipts and account notices.</p>
      <ZCard><div className="zm-stack">
        <ZField label="Current email"><ZInput value={cur || "Not shown"} readOnly aria-readonly="true" /></ZField>
        <ZField label="New email" hint={email && !valid ? "Enter a full email address" : undefined}><ZInput type="email" autoComplete="email" placeholder="name@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(email) && !valid} /></ZField>
        <ZBtn disabled={!valid} onClick={() => say("Not connected yet. Nothing was sent")}>Send confirmation link</ZBtn>
      </div></ZCard>
      <ZCard><b style={{ fontSize: 14 }}>What happens next</b><ol className="zm-sub" style={{ margin: "8px 0 0", paddingInlineStart: 18, fontSize: 14, color: "var(--z-ink2)" }}><li>We email a link to the new address.</li><li>Open the link. The change only happens after you confirm.</li><li>We tell your old email and phone, so nobody can change it unseen.</li></ol></ZCard>
    </Page>
  );
}

// ---------------------------------------------------------------- X06 Accessibility (real: theme, text size, contrast, motion, plus bold/colour-blind/large targets)
export function X06({ back }) {
  const [v, setV] = useState(loadV8Prefs); const [p, setP] = useState(() => loadPrefs().a11y);
  const upd = (patch) => setV((x) => { const n = { ...x, ...patch }; saveV8Prefs(n); applyV8Prefs(n); return n; });
  const upa = (patch) => setP(setPref("a11y", patch).a11y);
  const size = v.textScale <= 95 ? 90 : v.textScale >= 110 ? 115 : 100;
  return (
    <Page id="X06" bare>
      <Head title="Accessibility" onBack={back} />
      <p className="zm-sub" style={{ fontSize: 14 }}>Always free. Changes apply right away.</p>
      <div className="zm-lbl">See</div>
      <ZList>
        <ZRow title="Text size" sub="Applies across HOWDI" right={<div className="zh-ta" role="group" aria-label="Text size">{[[90, 12, "Small"], [100, 15, "Default"], [115, 19, "Large"]].map(([s, f, n]) => <button type="button" key={s} aria-pressed={size === s} aria-label={`${n} text`} style={{ fontSize: f }} onClick={() => upd({ textScale: s })}>A</button>)}</div>} />
        <Switch title="Bold text" on={p.bold} onChange={(x) => upa({ bold: x })} />
        <Switch title="High contrast" sub="Stronger text and borders" on={v.highContrast} onChange={(x) => upd({ highContrast: x })} />
        <Switch title="Colour-blind friendly" sub="Icons and labels, not colour alone" on={p.colourblind} onChange={(x) => upa({ colourblind: x })} />
        <ZRow title="Theme" right={<ZSeg items={[["light", "Light"], ["dark", "Dark"], ["system", "Auto"]]} value={["light", "dark"].includes(v.theme) ? v.theme : "system"} onChange={(t) => upd({ theme: t })} />} />
      </ZList>
      <div className="zm-lbl">Move and touch</div>
      <ZList>
        <Switch title="Reduce motion" on={v.reducedMotion} onChange={(x) => upd({ reducedMotion: x })} />
        <Switch title="Larger touch targets" on={p.largeTargets} onChange={(x) => upa({ largeTargets: x })} />
        <Switch title="Vibration feedback" on={p.vibration} onChange={(x) => upa({ vibration: x })} />
      </ZList>
      <div className="zm-lbl">Hear and read</div>
      <ZList>
        <Switch title="Captions on videos" sub="Show when available" on={v.captions} onChange={(x) => upd({ captions: x })} />
        <Switch title="Describe images" sub="Short descriptions for screen readers" on={p.describe} onChange={(x) => upa({ describe: x })} />
      </ZList>
      <p className="zm-sub">HOWDI also follows your phone's own text size, screen reader and reduce-motion settings. Saved on this device.</p>
    </Page>
  );
}

// ---------------------------------------------------------------- X07 Blocked & muted
export function X07({ back, say, ctx }) {
  const [tab, setTab] = useState("blocked"); const [h, setH] = useState("");
  const signed = Boolean(ctx?.user && ctx?.api); const acct = signed && tab === "blocked";
  const accountScope = signed
    ? `account:${ctx.user.id != null ? `id:${ctx.user.id}` : ctx.user.public_username ? `handle:${ctx.user.public_username}` : `boundary:${ctx.sessionBoundary || "unverified"}`}:${ctx.sessionBoundary || "no-boundary"}:${ctx.authEpoch ?? "unknown"}`
    : null;
  const localScope = signed
    ? `account:${ctx.user.id != null ? `id:${ctx.user.id}` : ctx.user.public_username ? `handle:${ctx.user.public_username}` : `boundary:${ctx.sessionBoundary || "unverified"}`}`
    : `guest:${ctx?.authEpoch ?? ctx?.sessionBoundary ?? "initial"}`;
  const [localState, setLocalState] = useState(() => ({ scope: localScope, items: readX07Local(localScope) }));
  const localLists = useMemo(() => localState.scope === localScope ? localState.items : readX07Local(localScope), [localState, localScope]);
  const saveLocalLists = (items) => setLocalState({ scope: localScope, items: writeX07Local(localScope, items) });
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]);
  const [blState, setBlState] = useState({ scope: accountScope, status: signed ? "loading" : "local", items: [] }); const [busy, setBusy] = useState(false);
  const bl = blState.scope === accountScope ? blState : { scope: accountScope, status: signed ? "loading" : "local", items: [] };
  const [loadAttempt, setLoadAttempt] = useState(0);
  const retryLoad = () => setLoadAttempt((n) => n + 1);
  useEffect(() => {
    if (!signed) { setBlState({ scope: null, status: "local", items: [] }); return undefined; }
    let live = true; setBlState({ scope: accountScope, status: "loading", items: [] });
    accountCtx.api("/api/v8/safety/blocks")
      .then((d) => { if (live) setBlState({ scope: accountScope, status: "ok", items: Array.isArray(d?.blocks) ? d.blocks : [] }); })
      .catch((e) => { if (live) setBlState({ scope: accountScope, status: describeError(e).kind === "signin" ? "signin" : "error", items: [] }); });
    return () => { live = false; };
  }, [accountCtx, accountScope, signed, loadAttempt]);
  const local = localLists[tab]; const clean = cleanHandle(h);
  const list = acct ? bl.items.map((b) => b.handle) : local;
  const nameOf = (x) => (acct ? (bl.items.find((b) => b.handle === x) || {}).name : null);
  const add = async () => { if (!clean) return;
    if (!validHandle(clean)) return say("Enter a username like @name");
    if (acct) {
      if (bl.status !== "ok") return;
      if (list.some((x) => x.toLowerCase() === clean.toLowerCase())) return say("Already on the list");
      setBusy(true); try { await safetyApi(accountCtx.api).block(clean); say(`Blocked @${clean}`); setH(""); retryLoad(); } catch (e) { say(describeError(e).message); } finally { setBusy(false); } return;
    }
    if (local.some((x) => x.toLowerCase() === clean.toLowerCase())) return say("Already on the list");
    saveLocalLists({ ...localLists, [tab]: [...local, clean] }); setH("");
    say(tab === "blocked" ? `Saved @${clean} locally. Account blocking isn't active.` : `Saved @${clean} locally. Muting isn't active.`);
  };
  const remove = async (x) => {
    if (acct) {
      if (bl.status !== "ok") return;
      setBusy(true); try { await safetyApi(accountCtx.api).unblock(x); say(`@${x} unblocked`); retryLoad(); } catch (e) { say(describeError(e).message); } finally { setBusy(false); } return;
    }
    saveLocalLists({ ...localLists, [tab]: local.filter((y) => y !== x) }); say(`@${x} removed from this device's list`);
  };
  const previewText = acct
    ? bl.status === "ok" ? "Account blocks are saved across your devices. The person isn't notified." : bl.status === "loading" ? "Loading your account block list…" : bl.status === "signin" ? "Sign in again to manage account blocks. No device-only fallback is used." : "Your account block list couldn't load. Retry before making changes."
    : tab === "blocked" ? "Preview — this device-only list doesn't block messages, follows or profile views. Sign in to use account blocking."
      : "Preview — this device-only list doesn't filter feeds or notifications yet.";
  const infoText = acct
    ? "Blocked people can't message you, follow you or see your posts. They are not told."
    : tab === "blocked" ? "This list is saved on this device only. It doesn't restrict messaging, follows or profile views."
      : "This list is saved on this device only. Posts and notifications are not filtered yet.";
  return (
    <Page id="X07" bare>
      <Head title="Blocked and muted" onBack={back} />
      <ZSeg items={[["blocked", "Blocked"], ["muted", "Muted"]]} value={tab} onChange={setTab} />
      <ZPreviewBanner>{previewText}</ZPreviewBanner>
      <p className="zm-sub" style={{ fontSize: 14 }}>{infoText}</p>
      <form onSubmit={(e) => { e.preventDefault(); add(); }} style={{ display: "flex", gap: 8 }}>
        <ZInput aria-label="Username" placeholder="@username" value={h} onChange={(e) => setH(e.target.value)} disabled={acct && bl.status !== "ok"} style={{ flex: 1 }} />
        <ZBtn full={false} type="submit" disabled={!clean || busy || (acct && bl.status !== "ok")} style={{ width: "auto", padding: "0 18px" }}>{acct ? "Block" : "Save locally"}</ZBtn>
      </form>
      {acct && bl.status === "loading" && <ZNote>Loading your account block list…</ZNote>}
      {acct && bl.status === "signin" && <ZNote kind="err" icon={ZI.alert}>Please sign in again to manage your account block list. <ZLink onClick={() => ctx.requireLogin?.()}>Sign in</ZLink></ZNote>}
      {acct && bl.status === "error" && <ZNote kind="err" icon={ZI.alert}>Couldn't load your account block list. <ZLink onClick={retryLoad}>Try again</ZLink></ZNote>}
      {(!acct || bl.status === "ok") && (list.length ? <ZList>{list.map((x) => <ZRow key={x} avatar={x[0].toUpperCase()} title={`@${x}`} sub={nameOf(x) || undefined} right={<button type="button" className="zk-btn sec" style={{ minHeight: 40, padding: "0 14px", width: "auto" }} onClick={() => remove(x)}>{acct ? "Unblock" : "Remove"}</button>} />)}</ZList>
        : <ZCard><b>{acct ? "You haven't blocked anyone." : tab === "blocked" ? "No local block-list entries." : "No local mute-list entries."}</b><small className="zm-sub" style={{ display: "block", marginTop: 4 }}>{acct ? "Add a username above, or use the menu on a profile or post." : "This device-only list doesn't enforce account blocking or feed muting."}</small></ZCard>)}
    </Page>
  );
}

// ---------------------------------------------------------------- X08 Pause or delete account (informational: no destructive action without a backend route)
export function X08({ back, go }) {
  return (
    <Page id="X08" bare>
      <Head title="Pause or delete account" onBack={back} />
      <ZPreviewBanner>Pausing and deleting aren't connected yet, so nothing here can change your account. A real person can help you now.</ZPreviewBanner>
      <ZCard><b style={{ fontSize: 16 }}>Want a break instead?</b><p className="zm-sub" style={{ margin: "4px 0 0", fontSize: 14 }}>Pausing hides you without deleting anything, and you can come back any time. Ask support to pause your account.</p></ZCard>
      <div className="zm-lbl">If you delete</div>
      <ZCard><ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 14, lineHeight: 1.7, color: "var(--z-ink2)" }}><li>Your profile, posts and messages are removed.</li><li>Orders and rewards are closed.</li><li>Support will tell you exactly how long you have to change your mind.</li></ul></ZCard>
      <ZBtn onClick={() => go("G15")}>Contact support</ZBtn>
      <ZBtn kind="sec" onClick={back}>Keep my account</ZBtn>
    </Page>
  );
}

// ---------------------------------------------------------------- X09 About
export function X09({ back, say }) {
  return (
    <Page id="X09" bare>
      <Head title="About HOWDI" onBack={back} />
      <div className="zm-hero"><span className="ic" style={{ background: "none" }}><img src={ribbon} alt="HOWDI" width="64" height="64" style={{ borderRadius: 16 }} /></span><h2 style={{ fontSize: 17 }}>One identity. Many opportunities.</h2><p style={{ fontSize: 13 }}>Version {pkg.version || "—"} · {import.meta.env.MODE}</p></div>
      <ZList>
        <ZRow title="Replay the welcome animation" sub="Plays the intro once more" chev onClick={() => { try { window.location.assign(`${window.location.pathname}?intro=1`); } catch { say("Couldn't restart"); } }} />
        <ZRow title="Check for updates" sub="Updates install when you reload" chev onClick={() => say("Reload the page to get the latest version")} />
      </ZList>
      <div className="zm-lbl">Legal</div>
      <ZList>{["Terms of service", "Privacy policy", "Community guidelines", "Open-source licences"].map((t) => <ZRow key={t} title={t} sub="Published here when the legal pages are ready" />)}</ZList>
    </Page>
  );
}

// ---------------------------------------------------------------- X11 Report (collects locally, sends nothing)
export function X11({ back, say, params, ctx }) {
  const [why, setWhy] = useState(""); const [more, setMore] = useState(""); const [block, setBlock] = useState(false);
  const what = params?.what || "post";
  const hq = (() => { try { const m = /zen=X11\?([^#]*)$/.exec(window.location.hash || ""); return m ? Object.fromEntries(new URLSearchParams(m[1])) : {}; } catch { return {}; } })(); // review/test deep link, same convention as the other Zen screens
  const who = cleanHandle(params?.user || params?.username || hq.user || ""); // set only when opened from a profile; nothing is guessed
  const live = Boolean(ctx?.user && ctx?.api && validHandle(who));
  const [state, setState] = useState({ status: "idle", message: "" }); // idle | sending | done | error
  const send = async () => {
    if (!live) { say("Not connected yet. Nothing was sent"); return; }
    setState({ status: "sending", message: "" });
    try { const r = await safetyApi(ctx.api).report({ username: who, reasonLabel: why, details: more, alsoBlock: block }); setState({ status: "done", message: r?.message || "Thanks. The HOWDI team will review this." }); }
    catch (e) { setState({ status: "error", message: describeError(e).message }); }
  };
  return (
    <Page id="X11" bare>
      <Head title="Report" onBack={back} />
      {live ? null : <ZPreviewBanner>Reports aren't connected yet. Nothing is sent. Use Contact support in Help for anything urgent.</ZPreviewBanner>}
      <b style={{ fontSize: 15 }}>What's wrong with this {what}?</b>
      <div className="zk-card zk-list" role="radiogroup" aria-label="Reason">{["Scam or fake", "Harassment or hate", "Unsafe or illegal", "Wrong or misleading", "Something else"].map((r) => <button type="button" key={r} role="radio" aria-checked={why === r} className="zk-row radio" onClick={() => setWhy(r)}><span className="zk-dot" /><span className="zk-rt"><b>{r}</b></span></button>)}</div>
      <ZField label="Tell us more (optional)"><textarea className="zk-input zk-area" rows={3} placeholder="What happened?" value={more} onChange={(e) => setMore(e.target.value)} /></ZField>
      <label className="zk-check"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} /><span className="zk-cb" /><span>{live ? "Also block them" : "Also block them on this device"}</span></label>
      {state.status === "done" ? <ZNote kind="shield" data-testid="X11-done">{state.message}</ZNote> : <>
        {state.status === "error" && <ZNote kind="err" icon={ZI.alert} data-testid="X11-error">{state.message}</ZNote>}
        <ZBtn disabled={!why || state.status === "sending"} onClick={send}>Send report</ZBtn></>}
      <p className="zm-sub">{live ? "Reports are private. The person is not told who reported them." : "Reports are private. When this is connected, we'll tell you what we decide."}</p>
    </Page>
  );
}
