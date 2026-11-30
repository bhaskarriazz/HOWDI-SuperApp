import React, { useState } from "react";
import { call } from "./live.js";

// Real staff sign-in: email + password, then MFA (verify, recovery code, or first-time enrolment). Activation by invite token.
export default function SignIn({ onSignedIn, expired, route }) {
  const activating = route.path === "activate";
  const [step, setStep] = useState(activating ? "activate" : "creds");
  const [f, setF] = useState({ email: "", password: "", code: "", recovery: "", invite: route.params.token || "", pw2: "" });
  const [pending, setPending] = useState("");
  const [enroll, setEnroll] = useState(null);     // { secret_base32, otpauth_uri }
  const [codes, setCodes] = useState(null);       // recovery codes (shown once)
  const [session, setSession] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [useRecovery, setUseRecovery] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const fail = (r, fallback) => {
    const message = r.kind === "unavailable"
      ? (r.message || "The Admin service is temporarily unavailable. Try again shortly.")
      : r.status === 401
        ? fallback
        : r.message || (r.status === 403
          ? "Admin access was denied. Contact a HOWDI administrator."
          : r.status === 429
            ? "Too many attempts. Please wait before trying again."
            : fallback);
    setErr(message); setBusy(false);
  };

  const routeMfa = async (data) => {
    if (!["enroll", "verify"].includes(data.step) || typeof data.pending_token !== "string" || !data.pending_token.trim()) {
      setBusy(false); setErr("The Admin service couldn’t confirm the next verification step.");
      return;
    }
    setPending(data.pending_token); setErr(""); setF((x) => ({ ...x, code: "", recovery: "" }));
    if (data.step === "enroll") { const r = await call("/api/admin/staff/mfa/enroll", { method: "POST", auth: false, body: { pending_token: data.pending_token } }); if (!r.ok) return fail(r, "Couldn't start authenticator setup."); setEnroll(r.data); setStep("enroll"); }
    else setStep("verify");
    setBusy(false);
  };
  const login = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await call("/api/admin/staff/login", { method: "POST", auth: false, body: { email: f.email.trim(), password: f.password } });
    if (!r.ok) return fail(r, "Those details didn't work.");
    if (r.data.status === "mfa_required") return routeMfa(r.data);
    setBusy(false); setErr("Unexpected response.");
  };
  const verify = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    const body = useRecovery ? { pending_token: pending, recovery_code: f.recovery.trim() } : { pending_token: pending, code: f.code.trim() };
    const r = await call("/api/admin/staff/mfa/verify", { method: "POST", auth: false, body });
    if (!r.ok) return fail(r, "That code didn't work.");
    if (r.data.status === "mfa_required") { setUseRecovery(false); return routeMfa(r.data); }   // recovery accepted → set up a new authenticator
    if (typeof r.data.token !== "string" || !r.data.token.trim()) {
      setBusy(false); setErr("The Admin service couldn’t confirm your sign-in."); return;
    }
    onSignedIn(r.data.token);
  };
  const confirm = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await call("/api/admin/staff/mfa/confirm", { method: "POST", auth: false, body: { pending_token: pending, code: f.code.trim() } });
    if (!r.ok) return fail(r, "That code didn't match. Check your authenticator and try again.");
    if (typeof r.data.token !== "string" || !r.data.token.trim() ||
        !Array.isArray(r.data.recovery_codes) || !r.data.recovery_codes.length ||
        !r.data.recovery_codes.every((code) => typeof code === "string" && code.trim())) {
      setBusy(false); setErr("Setup couldn’t be confirmed. Return to sign-in if the code no longer works."); return;
    }
    setSession(r.data.token); setCodes(r.data.recovery_codes); setStep("codes"); setBusy(false);
  };
  const activate = async (e) => {
    e.preventDefault(); setErr("");
    if (f.password !== f.pw2) { setErr("The two passwords don't match."); return; }
    setBusy(true);
    const r = await call("/api/admin/staff/activate", { method: "POST", auth: false, body: { token: f.invite.trim(), password: f.password } });
    if (!r.ok) return fail(r, "That invite link isn't valid or has expired.");
    setBusy(false); setStep("activated"); setF((x) => ({ ...x, password: "", pw2: "" }));
  };

  const card = (title, body) => (
    <div className="gate">
      <form className="card gatecard" onSubmit={body.onSubmit} aria-label={title}>
        <div className="pad">
          <div className="wordmark" style={{ padding: 0, marginBottom: 6 }}><b>HOWDI</b><span>Admin</span></div>
          <div className="kicker">{title}</div>
          {expired && step === "creds" && <p role="status" className="hint">Your session ended. Sign in again.</p>}
          {body.children}
          {err && <p role="alert" style={{ color: "var(--danger)", fontSize: 12.5, marginTop: 10 }}>{err}</p>}
        </div>
      </form>
    </div>
  );
  const field = (id, label, props) => (<><label className="flabel" htmlFor={id}>{label}</label><input id={id} className="input" {...props} /></>);

  if (step === "activate") return card("ACTIVATE YOUR STAFF ACCOUNT", { onSubmit: activate, children: (
    <>
      {field("ac-t", "Invite code", { value: f.invite, onChange: set("invite"), autoComplete: "off" })}
      {field("ac-p", "Choose a password (12+ characters)", { type: "password", value: f.password, onChange: set("password"), autoComplete: "new-password" })}
      {field("ac-p2", "Repeat password", { type: "password", value: f.pw2, onChange: set("pw2"), autoComplete: "new-password" })}
      <div className="row" style={{ marginTop: 16 }}><button className="btn primary" type="submit" disabled={busy}>Activate</button></div>
    </>) });
  if (step === "activated") return card("ACCOUNT ACTIVATED", { onSubmit: (e) => { e.preventDefault(); window.location.hash = "#/"; setStep("creds"); }, children: (
    <><p>Your password is set. Sign in to finish by adding an authenticator app.</p><div className="row" style={{ marginTop: 16 }}><button className="btn primary" type="submit">Go to sign-in</button></div></>) });
  if (step === "verify") return card("TWO-STEP VERIFICATION", { onSubmit: verify, children: (
    <>
      {useRecovery
        ? <>{field("mf-r", "Recovery code", { value: f.recovery, onChange: set("recovery"), autoComplete: "off", placeholder: "xxxx-xxxx-xxxx" })}
            <p className="hint">Using a recovery code signs out all your sessions and asks you to set up a new authenticator.</p></>
        : field("mf-c", "6-digit code from your authenticator", { value: f.code, onChange: set("code"), inputMode: "numeric", autoComplete: "one-time-code", placeholder: "000000" })}
      <div className="row" style={{ marginTop: 16, gap: 10 }}>
        <button className="btn primary" type="submit" disabled={busy}>Verify</button>
        <button className="btn" type="button" onClick={() => { setUseRecovery((v) => !v); setErr(""); }}>{useRecovery ? "Use authenticator code" : "Use a recovery code"}</button>
      </div>
      <p className="hint" style={{ marginTop: 12 }}>Lost both? A manager can reset your two-step verification after verifying who you are.</p>
    </>) });
  if (step === "enroll") return card("SET UP AN AUTHENTICATOR", { onSubmit: confirm, children: (
    <>
      <p style={{ fontSize: 13 }}>Add this key to an authenticator app (manual entry), then enter the 6-digit code.</p>
      <p className="codes" data-testid="enroll-secret"><code>{enroll && enroll.secret_base32}</code></p>
      {field("en-c", "6-digit code", { value: f.code, onChange: set("code"), inputMode: "numeric", autoComplete: "one-time-code", placeholder: "000000" })}
      <div className="row" style={{ marginTop: 16 }}><button className="btn primary" type="submit" disabled={busy}>Confirm and sign in</button></div>
    </>) });
  if (step === "codes") return card("SAVE YOUR RECOVERY CODES", { onSubmit: (e) => { e.preventDefault(); onSignedIn(session); }, children: (
    <>
      <p style={{ fontSize: 13 }}>Each code works once if you lose your authenticator. They are shown <b>only now</b>. Store them somewhere safe.</p>
      <div className="codes" data-testid="recovery-codes">{(codes || []).map((c) => <code key={c}>{c}</code>)}</div>
      <div className="row"><button className="btn primary" type="submit">I've saved them — continue</button></div>
    </>) });
  return card("STAFF SIGN-IN", { onSubmit: login, children: (
    <>
      {field("si-e", "Work email", { type: "email", value: f.email, onChange: set("email"), autoComplete: "username" })}
      {field("si-p", "Password", { type: "password", value: f.password, onChange: set("password"), autoComplete: "current-password" })}
      <div className="row" style={{ marginTop: 16 }}><button className="btn primary" type="submit" disabled={busy}>Continue</button></div>
      <p className="hint" style={{ marginTop: 14 }}>Individual staff accounts only. Two-step verification is required.</p>
    </>) });
}
