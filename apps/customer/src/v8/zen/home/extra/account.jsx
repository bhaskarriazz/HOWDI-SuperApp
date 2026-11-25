// Owner: A1 account-security. Zen V2 — Home module: G20 Security & recovery, G21 Audiences & data.
// Proofs: AMENDMENT-REVIEW-20261012 G20-Security.png / G21-Audiences-Data.png (approved).
//   G20  GET /api/auth/sessions/me (devices, opaque refs, "This device") · POST /api/auth/sessions/revoke (one other device)
//        POST /api/auth/logout-all-devices (sign out everywhere) · POST /api/auth/change-password · account deactivation
//        Passkey, recovery contacts, HPay PIN change: no backend yet -> shown inactive with the plain reason.
//   G21  GET /api/v8/me/export (download my data) · account deletion request (account-lifecycle.cjs, 30-day cancellation)
//        Default audiences / custom lists / correct my data: no backend yet -> inactive. Search history clears this device only.
// Nothing here invents data. No Shop, checkout, payment or cancellation write is touched.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZLink, ZNote, ZPill, ZRow, ZSheet } from "../../ZenKit.jsx";
import { Page, Head, Skel, signedIn, lsSet } from "../homeShared.jsx";
import { AddPasswordSheet } from "./addPassword.jsx";
import { AccountCloseSheet } from "./accountClose.jsx";
import { ChangePasswordSheet } from "./changePassword.jsx";
import { useLifecycle } from "../../../lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../../../lifecycle/LifecycleStatus.jsx";
import { jsonWrite, writeStatusView } from "../../../../components/onboardingWrite.js";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../../sessionRequest.mjs";
import "./activity.css";

const RECENT_SEARCH_KEY = "howdi.zen.recentSearch";
const SOON = "Not available yet";
const fmtWhen = (iso) => { const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return ""; const m = Math.round((Date.now() - t) / 60000); if (m < 2) return "active now"; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} hr ago`; const d = Math.round(h / 24); return d === 1 ? "yesterday" : `${d} days ago`; };
const mask = (email) => { const s = String(email || ""); const i = s.indexOf("@"); return i > 1 ? `${s.slice(0, Math.min(4, i))}…` : ""; };

function useGet(path, ctx, enabled = true) {
  const [st, setSt] = useState({ status: enabled ? "loading" : "idle", data: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) { setSt({ status: "idle", data: null }); return undefined; }
    let live = true; setSt((s) => (s.status === "ready" ? s : { status: "loading", data: null }));
    Promise.resolve().then(() => ctx.api(path)).then((data) => live && setSt({ status: "ready", data }), () => live && setSt({ status: "error", data: null }));
    return () => { live = false; };
  }, [path, ctx, enabled, tick]);
  return [st, () => setTick((n) => n + 1)];
}
function Guest({ ctx, what }) {
  return <div className="zh-center zv-center"><div className="zh-ico-c">{ZI.lock}</div><h2>Sign in to see {what}</h2><p>It only shows what belongs to your HOWDI account.</p><ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div>;
}
const Soon = ({ title, sub }) => <button type="button" className="zk-row off" aria-disabled="true" data-soon="1"><span className="zk-rt"><b>{title}</b><small>{sub || SOON}</small></span><span className="zk-rch">{ZI.chev}</span></button>;
const Group = ({ label, children, testid }) => <div className="zk-card zk-list zv-grp" data-testid={testid}><div className="zv-lab">{label}</div>{children}</div>;

// One device: "This device" is marked; any other device can be signed out on its own (shared lifecycle; never replayed).
function DeviceRow({ s, ctx, onDone }) {
  const life = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const view = writeStatusView(life);
  const out = async () => {
    const res = await life.run((signal) => jsonWrite(`${ctx.apiBase || ""}/api/auth/sessions/revoke`, { method: "POST", headers: ctx.headers ? ctx.headers() : {}, body: { ref: s.ref } }, signal));
    if (res?.ok) onDone?.();
  };
  const name = [s.device_name, s.browser_name].filter(Boolean).join(" — ") || "Device";
  return <>
    <ZRow title={s.current ? `${name} (this device)` : name} sub={[fmtWhen(s.last_seen_at)].filter(Boolean).join(" · ")}
      right={s.current ? <ZPill>This device</ZPill> : <ZLink onClick={out} disabled={life.phase === "loading"} aria-label={`Sign out ${name}`}>{life.phase === "loading" ? "Signing out…" : "Sign out"}</ZLink>} />
    {view.state && <div className="zv-rownote"><LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={out} /></div>}
  </>;
}

// ---------------------------------------------------------------- G20 Security & recovery
export function G20({ back, ctx, say }) {
  const identity = ctx?.user?.id ?? ctx?.user?.public_username ?? ctx?.user?.username ?? "guest";
  const scope = JSON.stringify([moduleSessionKey(ctx), identity]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = () => activeScope.current === scope && moduleSessionReady(ctx);
  const accountCtx = sessionRequests(ctx);
  return <G20Screen key={scope} back={back} ctx={accountCtx} say={say} isCurrent={isCurrent} />;
}

function G20Screen({ back, ctx, say, isCurrent }) {
  const user = signedIn(ctx);
  const [ss, retry] = useGet("/api/auth/sessions/me", ctx, user);
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const signOutLock = useRef(false);
  const u = ctx.user || {};
  const phone = Boolean(u.phone || u.phone_number || u.mobile);
  const email = String(u.email || "");
  const sessions = Array.isArray(ss.data?.sessions) ? ss.data.sessions : [];
  const [pwState, retryPw] = useGet("/api/auth/password/status", ctx, user);
  const [addingPw, setAddingPw] = useState(false);
  const [closing, setClosing] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const hasPassword = pwState.data?.password_enabled === true;
  const signOutAll = async () => {
    if (busy || signOutLock.current || !isCurrent()) return; signOutLock.current = true; setBusy(true);
    try {
      await ctx.api("/api/auth/logout-all-devices", { method: "POST", body: {} });
      if (!isCurrent()) return;
      setConfirm(false); say?.("Signed out of all devices."); ctx.requireLogin?.();
    } catch {
      if (isCurrent()) { setBusy(false); say?.("Couldn't sign out of all devices. Try again."); }
    } finally { signOutLock.current = false; }
  };
  return (
    <Page id="G20" bare>
      <Head title="Security & recovery" onBack={back} />
      {!user ? <Guest ctx={ctx} what="your security settings" /> : !isCurrent() ? <ZNote kind="err" icon={ZI.alert}>Your sign-in changed. Reopen Security & recovery to continue.</ZNote> : <>
        <ZNote icon={ZI.shield}><span><b>Security check</b> · Passkeys and recovery contacts aren't available yet. Your sign-in methods and devices are below.</span></ZNote>
        <Group label="SIGN-IN METHODS" testid="G20-methods">
          <ZRow title="Phone number" sub="SMS sign-in codes are not active" right={<ZPill>{phone ? "On file" : "Not added"}</ZPill>} />
          <ZRow title="Email" sub={email ? mask(email) : "Not added"} right={<ZPill>{email ? "On" : "Off"}</ZPill>} />
          <ZRow title="Change phone number" sub="Secure number changes aren't connected yet" chev onClick={() => ctx.openZen?.("home", "XA04")} />
          <ZRow title="Change email address" sub="Email changes aren't connected yet" chev onClick={() => ctx.openZen?.("home", "X05")} />
          {user && <ZRow title="Password" data-testid="G20-password"
            sub={pwState.status === "loading" ? "Checking…" : pwState.status === "error" ? "Couldn't check. Try again later." : hasPassword ? "Added · change it" : "Not added · you sign in with a code"}
            right={<ZPill>{hasPassword ? "On" : "Off"}</ZPill>}
            chev={pwState.status === "ready"} onClick={pwState.status === "ready" ? () => (hasPassword ? setChangingPw(true) : setAddingPw(true)) : undefined} />}
          <Soon title="Passkey" sub="Sign in with your fingerprint or face · not available yet" />
        </Group>
        <Group label="ACTIVE SESSIONS" testid="G20-sessions">
          {ss.status === "loading" && <div className="zk-row" aria-hidden="true"><div style={{ flex: 1, display: "grid", gap: 7 }}><Skel w="55%" h={15} /><Skel w="40%" h={11} /></div></div>}
          {ss.status === "error" && <div className="zv-rownote"><ZNote kind="err" icon={ZI.alert}><span>Your devices didn't load. <ZLink onClick={retry}>Try again</ZLink></span></ZNote></div>}
          {ss.status === "ready" && !sessions.length && <p className="zv-none">No active devices to show.</p>}
          {sessions.map((s) => <DeviceRow key={s.ref} s={s} ctx={ctx} onDone={retry} />)}
          {ss.status === "ready" && sessions.length > 0 && <ZRow title="Sign out of all devices" sub="Includes this one." chev onClick={() => setConfirm(true)} />}
        </Group>
        <Group label="PIN & RECOVERY" testid="G20-recovery">
          <Soon title="HPay PIN" sub="Change · not available yet" />
          <Soon title="Recovery contacts" />
          <ZRow title="Recovery email" sub={email ? "Your sign-in email" : "Not added"} right={<ZPill>{email ? "On file" : "Off"}</ZPill>} />
          <ZRow title="Lost your phone?" chev onClick={() => ctx.openAccount("support")} />
          {user && <ZRow title="Deactivate account" sub="Take a break; come back within 30 days" chev data-testid="G20-deactivate" onClick={() => setClosing(true)} />}
        </Group>
      </>}
      {addingPw && <AddPasswordSheet ctx={ctx} onAdded={retryPw} onClose={() => { setAddingPw(false); retryPw(); }} />}
      {closing && <AccountCloseSheet ctx={ctx} mode="deactivate" onClose={() => setClosing(false)} />}
      {changingPw && <ChangePasswordSheet ctx={ctx} onClose={() => setChangingPw(false)} />}
      {confirm && (
        <ZSheet title="Sign out of all devices?" sub="You'll need to sign in again on every device, including this one." onClose={() => !busy && setConfirm(false)}>
          <div className="zv-sheetbody" data-testid="G20-confirm"><ZBtn onClick={signOutAll} disabled={busy}>{busy ? "Signing out…" : "Sign out everywhere"}</ZBtn><ZBtn kind="sec" onClick={() => setConfirm(false)} disabled={busy}>Cancel</ZBtn></div>
        </ZSheet>)}
    </Page>
  );
}

// ---------------------------------------------------------------- G21 Audiences & data
// The earlier DeleteSheet (GET/POST/DELETE /api/v8/me/deletion, closed by policy) is replaced by AccountCloseSheet.

export function G21({ back, ctx, say }) {
  const identity = ctx?.user?.id ?? ctx?.user?.public_username ?? ctx?.user?.username ?? "guest";
  const scope = JSON.stringify([moduleSessionKey(ctx), identity]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = () => activeScope.current === scope && moduleSessionReady(ctx);
  return <G21Screen key={scope} back={back} ctx={sessionRequests(ctx)} say={say} isCurrent={isCurrent} />;
}

function G21Screen({ back, ctx, say, isCurrent }) {
  const user = signedIn(ctx);
  const [sheet, setSheet] = useState(false); const [busy, setBusy] = useState(false);
  const link = useRef(null);
  const download = async () => {
    if (busy || !isCurrent()) return; setBusy(true);
    try {
      const data = await ctx.api("/api/v8/me/export");
      if (!isCurrent()) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = link.current || document.createElement("a"); a.href = url; a.download = "howdi-my-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
      say?.("Your data file is downloading.");
    } catch { if (isCurrent()) say?.("We couldn't prepare your data. Try again."); } finally { if (isCurrent()) setBusy(false); }
  };
  return (
    <Page id="G21" bare>
      <Head title="Audiences & data" onBack={back} />
      {!user ? <Guest ctx={ctx} what="your data settings" /> : !isCurrent() ? <ZNote kind="err" icon={ZI.alert}>Your sign-in changed. Reopen Audiences & data to continue.</ZNote> : <>
        <p className="zv-none" style={{ border: 0 }}><ZPill>Personal</ZPill> Organisation spaces never see these settings.</p>
        <Group label="DEFAULT AUDIENCE" testid="G21-audience">
          <Soon title="Posts" /><Soon title="Stories" /><Soon title="Moments" /><Soon title="Profile details" />
          <p className="zv-none">Choosing who sees each kind of post isn't available yet. Until then, each post uses the audience you pick when you share it.</p>
        </Group>
        <Group label="CUSTOM AUDIENCES" testid="G21-lists">
          <p className="zv-none">Custom lists aren't available yet.</p>
        </Group>
        <Group label="YOUR DATA" testid="G21-data">
          <ZRow title="Download my data" sub={busy ? "Preparing your file…" : "A file with your profile, orders and more"} chev onClick={download} />
          <Soon title="Correct my data" sub="Edit your details in Profile for now" />
          <ZRow title="Clear search history" sub="This device only" chev onClick={() => { lsSet(RECENT_SEARCH_KEY, []); say?.("Search history cleared on this device."); }} />
          <ZRow title={<span style={{ color: "var(--z-err, #d92d20)" }}>Delete account</span>} sub="Request deletion; 30 days to cancel" chev onClick={() => setSheet(true)} />
        </Group>
        <a ref={link} hidden aria-hidden="true" tabIndex={-1}>download</a>
      </>}
      {sheet && <AccountCloseSheet ctx={ctx} mode="delete" onClose={() => setSheet(false)} />}
    </Page>
  );
}

export const SCREENS = { G20, G21 };
