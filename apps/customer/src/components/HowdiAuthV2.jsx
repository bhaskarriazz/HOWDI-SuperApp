// HOWDI Zen V2 — Auth & Onboarding (founder board 23 Oct 2026, frames 05–08; Zen V2 design project "HOWDI Zen V2 — Auth &
// Onboarding", 15 Oct 2026: Welcome, Log in, Create account, Verify code, New password, Tablet, Laptop/desktop welcome).
// Replaces the 7 Oct auth layout (HowdiAuthScreen.jsx, now unused). Full screen: no global header, Home content or floating dock.
// Backend truth is unchanged: /api/auth/login (phone, email or @username + password, SR-02 throttle, SR-05 policy),
// /api/auth/otp/request|verify (existing accounts; 4-digit codes, length confirmed by the server), registration through
// the App's existing handleRegister. Google, WhatsApp and Passkey are NOT connected and say so.
import { useEffect, useRef, useState } from "react";
import { useModalFocus } from "./useModalFocus.js";
import HowdiRibbonMark from "./HowdiRibbonMark.jsx";
import { useLifecycle } from "../v8/lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../v8/lifecycle/LifecycleStatus.jsx";
import { jsonWrite, lifecycleView } from "./onboardingWrite.js";
import { OTP_CODE_LENGTH, resolveOtpCodeLength } from "./howdiAuthOtp.js";
import "./HowdiAuthV2.css";
import "./HowdiOptionalPassword.css";

const DEFAULT_CODE_LENGTH = OTP_CODE_LENGTH; // approved Zen V2 code length; the server confirms it in `code_length`
const I = {
  back: <path d="M15 18l-6-6 6-6" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  wa: <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z M9 9.5c.3 2 2.5 4.3 4.5 4.5l1-1 1.8.8" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
  check: <path d="M5 12l5 5 9-10" />,
  dot: <circle cx="12" cy="12" r="4" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.7 3.5 2.6 3.5 5.6" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  spark: <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />,
};
const Svg = ({ d, size = 22, stroke = 2 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const onlyDigits = (v) => String(v || "").replace(/\D/g, "");
const isPhone = (v) => /^[+\d][\d\s-]{6,}$/.test(String(v || "").trim());

export default function HowdiAuthV2({
  apiBase = (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || (typeof window !== "undefined" && (window.location?.protocol === "https:" || window.location?.hostname?.includes("howdi.in") || (window.location?.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1")) ? window.location.origin : "http://localhost:5000"), authMode, setAuthMode,
  setLoginName, setLoginPhone, setLoginPassword, loginName, loginPhone, loginPassword,
  loginLoading, loginMessage, onRegister, onSession, onClose, onSignupComplete,
}) {
  const rootRef = useRef(null);
  const trapRef = useModalFocus();
  const [stage, setStage] = useState(authMode === "signup" ? "welcome" : "login");
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [agree, setAgree] = useState(false);
  const [np1, setNp1] = useState("");
  const [np2, setNp2] = useState("");
  const [otpPhone, setOtpPhone] = useState("");
  const [otpFrom, setOtpFrom] = useState("login");
  const codeLength = DEFAULT_CODE_LENGTH;
  const [digits, setDigits] = useState([]);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [registering, setRegistering] = useState(false);
  // DEP-010 create-account verification: the pending-signup token lives only in this tab (sessionStorage).
  const [signupToken, setSignupToken] = useState("");
  const [signupMode, setSignupMode] = useState(false);
  const boxes = useRef([]);
  // Customer Beta: Email authentication state
  const [emailAddress, setEmailAddress] = useState("");
  const [emailName, setEmailName] = useState("");
  const [emailDigits, setEmailDigits] = useState(Array(DEFAULT_CODE_LENGTH).fill(""));
  const [emailResendIn, setEmailResendIn] = useState(0);
  const [emailProvider, setEmailProvider] = useState(null); // 'yahoo' | 'zoho' | 'any' | null
  const emailBoxes = useRef([]);
  // Shared lifecycle for the account-creation write (Set password / Skip for now). Writes are never replayed automatically.
  const flowLife = useLifecycle({ kind: "write", method: "POST" });
  // Forgot password (reset an existing password with a code). Passwordless accounts use "Log in with a code" instead.
  // Restore a deactivated account or cancel a deletion request (fresh verification; signs in on success).
  const [roPhone, setRoPhone] = useState(""); const [roSent, setRoSent] = useState(false); const [roCode, setRoCode] = useState(""); const [roLocal, setRoLocal] = useState(""); const [roDone, setRoDone] = useState("");
  const [rsPhone, setRsPhone] = useState(""); const [rsSent, setRsSent] = useState(false); const [rsCode, setRsCode] = useState("");
  const [rsPw1, setRsPw1] = useState(""); const [rsPw2, setRsPw2] = useState(""); const [rsDone, setRsDone] = useState(false); const [rsLocal, setRsLocal] = useState("");
  // Resume read after a refresh: a safe read on the shared lifecycle (auto-retried once when back online; Try again shown).
  const statusLife = useLifecycle({ kind: "read", method: "GET" });
  const resumeToken = useRef("");
  const resumeGone = statusLife.phase === "failed" && statusLife.result?.status >= 400 && statusLife.result?.status < 500;
  const statusView = resumeGone ? { state: null } : lifecycleView(statusLife);
  const flowView = lifecycleView(flowLife);

  useEffect(() => { const el = document.documentElement; el.classList.add("howdi-auth-open"); return () => el.classList.remove("howdi-auth-open"); }, []);
  useEffect(() => { setStage(authMode === "signup" ? "welcome" : "login"); setNotice(""); }, [authMode]);
  useEffect(() => { rootRef.current?.scrollTo?.({ top: 0 }); }, [stage]);
  useEffect(() => { if (resendIn <= 0) return undefined; const t = setTimeout(() => setResendIn((n) => n - 1), 1000); return () => clearTimeout(t); }, [resendIn]);
  useEffect(() => { const k = (e) => { if (e.key === "Escape" && !busy) onClose?.(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [busy, onClose]);
  // Registration goes through the App's existing handleRegister, which reads the App's form state. Run it once that
  // state holds exactly what this screen collected (frame 06 name + phone, frame 08 password).
  useEffect(() => {
    if (!registering) return;
    if (loginName === name && onlyDigits(loginPhone) === onlyDigits(phone) && loginPassword === np1) { setRegistering(false); onRegister?.(); }
  }, [registering, loginName, loginPhone, loginPassword]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (emailResendIn <= 0) return undefined; const t = setTimeout(() => setEmailResendIn((n) => n - 1), 1000); return () => clearTimeout(t); }, [emailResendIn]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      const authErr = params.get("auth_error") || params.get("error");
      if (authErr) {
        if (authErr === "google_oauth_unavailable") setNotice("Google sign-in is not configured on this server.");
        else if (authErr === "access_denied") setNotice("Google sign-in was cancelled.");
        else setNotice(`Sign-in error: ${authErr}`);
      }
    } catch {}
  }, []);

  const go = (s) => { setNotice(""); flowLife.reset(); if (s === "login" || s === "otp" || s === "welcome" || s === "email_input") setSignupMode(false); setStage(s); };
  const notConnected = (what) => setNotice(`${what} sign-in isn't connected yet. Use your phone number, email or @username.`);
  const startGoogle = () => {
    if (typeof window === "undefined") return setNotice("Google sign-in is unavailable in this environment.");
    window.location.assign(`${apiBase}/api/auth/google/start`);
  };

  const selectEmailProvider = (p) => {
    setEmailProvider(p);
    setNotice("");
    if (p === "yahoo") {
      const cur = emailAddress.trim();
      if (!cur || !cur.includes("@")) {
        const prefix = cur.replace(/@.*$/, "");
        if (prefix) setEmailAddress(`${prefix}@yahoo.com`);
      }
    } else if (p === "zoho") {
      const cur = emailAddress.trim();
      if (!cur || !cur.includes("@")) {
        const prefix = cur.replace(/@.*$/, "");
        if (prefix) setEmailAddress(`${prefix}@zoho.com`);
      }
    }
    go("email_input");
  };

  const applyDomainPill = (domain) => {
    const raw = emailAddress.trim();
    if (!raw) {
      setEmailAddress(domain);
      return;
    }
    const atIdx = raw.indexOf("@");
    if (atIdx === -1) {
      setEmailAddress(`${raw}${domain}`);
    } else {
      const userPart = raw.slice(0, atIdx);
      setEmailAddress(`${userPart}${domain}`);
    }
  };

  // Customer Beta: Email verification handlers
  const requestEmailCode = async (e) => {
    e?.preventDefault?.();
    const cleanEmail = emailAddress.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) return setNotice("Please enter a valid email address.");
    setNotice("");
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/email/verify-request`, { body: { email: cleanEmail } }, signal));
    if (!res?.ok) return;
    const resendSec = Number(res.json?.resend_after_seconds) || 60;
    setEmailResendIn(resendSec);
    setEmailDigits(Array(DEFAULT_CODE_LENGTH).fill(""));
    go("email_code");
    setTimeout(() => emailBoxes.current[0]?.focus(), 30);
  };

  const resendEmailCode = async () => {
    if (emailResendIn > 0) return;
    const cleanEmail = emailAddress.trim().toLowerCase();
    if (!cleanEmail) return;
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/email/verify-request`, { body: { email: cleanEmail } }, signal));
    if (!res?.ok) return;
    const resendSec = Number(res.json?.resend_after_seconds) || 60;
    setEmailResendIn(resendSec);
    setEmailDigits(Array(DEFAULT_CODE_LENGTH).fill(""));
    setTimeout(() => emailBoxes.current[0]?.focus(), 30);
  };

  const verifyEmailCode = async (e) => {
    e?.preventDefault?.();
    const c = emailDigits.join("");
    if (c.length !== DEFAULT_CODE_LENGTH) return setNotice(`Enter the ${DEFAULT_CODE_LENGTH}-digit code.`);
    setNotice("");
    const cleanEmail = emailAddress.trim().toLowerCase();
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/email/verify`, { body: { email: cleanEmail, code: c, name: emailName.trim() } }, signal));
    if (!res?.ok) return;
    if (res.json?.is_new_user) {
      (onSignupComplete || onSession)?.(res.json);
    } else {
      onSession?.(res.json);
    }
  };

  const setEmailDigit = (i, v) => {
    const clean = onlyDigits(v);
    if (clean.length > 1) {
      const next = Array(DEFAULT_CODE_LENGTH).fill("").map((_, k) => clean[k] || "");
      setEmailDigits(next);
      emailBoxes.current[Math.min(clean.length, DEFAULT_CODE_LENGTH) - 1]?.focus();
      return;
    }
    setEmailDigits((d) => { const n = [...d]; n[i] = clean; return n; });
    if (clean && i < DEFAULT_CODE_LENGTH - 1) emailBoxes.current[i + 1]?.focus();
  };

  // 05 · Log in (phone, email or @username + password — the existing, throttled /api/auth/login)
  const login = async (e) => {
    e.preventDefault();
    const v = id.trim();
    if (!v) return setNotice("Enter your phone number, email or @username.");
    if (!pw) return setNotice("Enter your password.");
    const body = isPhone(v) ? { phone: onlyDigits(v).slice(-10) } : v.includes("@") && !v.startsWith("@") ? { email: v } : { username: v };
    setNotice("");
    // Password sign-in is an auth write on the shared lifecycle: its status shows in the same Note line as the other auth writes.
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/login`, { body: { ...body, password: pw } }, signal));
    if (res?.ok) onSession?.(res.json);
  };
  // 07 · one-time code (existing accounts only; the server must match the four-digit contract)
  const sendCode = async (raw = otpPhone) => {
    if (signupMode) return resendSignup();
    const n = onlyDigits(raw).slice(-10);
    if (n.length !== 10) return setNotice("Enter your 10-digit mobile number.");
    setNotice("");
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/otp/request`, { body: { phone: n, channel: "sms" } }, signal));
    if (!res.ok) return;
    if (resolveOtpCodeLength(res.json) !== DEFAULT_CODE_LENGTH) {
      return setNotice("This code flow isn’t available right now. Please try again later.");
    }
    setOtpPhone(n); setDigits(Array(DEFAULT_CODE_LENGTH).fill("")); setResendIn(60); go("code");
    setTimeout(() => boxes.current[0]?.focus(), 30);
  };
  const verify = async (e) => {
    e?.preventDefault();
    const c = digits.join("");
    if (c.length !== codeLength) return setNotice(`Enter the ${codeLength}-digit code.`);
    setNotice("");
    if (signupMode) {
      const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/signup/verify`, { body: { signup_token: signupToken, code: c } }, signal));
      if (res.ok) go("newpass");
      return;
    }
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/otp/verify`, { body: { phone: otpPhone, code: c } }, signal));
    if (res.ok) onSession?.(res.json);
  };
  const setDigit = (i, v) => {
    const clean = onlyDigits(v);
    if (clean.length > 1) { const next = Array(codeLength).fill("").map((_, k) => clean[k] || ""); setDigits(next); boxes.current[Math.min(clean.length, codeLength) - 1]?.focus(); return; }
    setDigits((d) => { const n = [...d]; n[i] = clean; return n; });
    if (clean && i < codeLength - 1) boxes.current[i + 1]?.focus();
  };
  // 06 · Create account → 08 · Set password → existing registration
  const signupNext = async (e) => {
    e.preventDefault();
    if (!name.trim()) return setNotice("Enter your full name.");
    if (onlyDigits(phone).length !== 10) return setNotice("Enter a valid 10-digit mobile number.");
    if (!agree) return setNotice("Please agree to the Terms and Privacy Policy to continue.");
    setNotice("");
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/signup/start`, { body: { phone: onlyDigits(phone) } }, signal));
    if (!res.ok) return;
    const data = res.json;
    if (resolveOtpCodeLength(data) !== DEFAULT_CODE_LENGTH) {
      return setNotice("This code flow isn’t available right now. Please try again later.");
    }
    try { sessionStorage.setItem("howdiSignupToken", data.signup_token); } catch { }
    setSignupToken(data.signup_token); setSignupMode(true);
    setOtpPhone(onlyDigits(phone)); setDigits(Array(DEFAULT_CODE_LENGTH).fill("")); setResendIn(Number(data.resend_after_seconds) || 60);
    go("code"); setTimeout(() => boxes.current[0]?.focus(), 30);
  };
  const resendSignup = async () => {
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/signup/resend`, { body: { signup_token: signupToken } }, signal));
    if (!res.ok) return;
    setDigits(Array(codeLength).fill("")); setResendIn(Number(res.json.resend_after_seconds) || 60); boxes.current[0]?.focus();
  };
  // Resume after a refresh: the server reports where the pending signup stands.
  useEffect(() => {
    let saved = "";
    try { saved = sessionStorage.getItem("howdiSignupToken") || ""; } catch { }
    if (!saved || authMode !== "signup") return undefined;
    resumeToken.current = saved;
    statusLife.run((signal) => jsonWrite(`${apiBase}/api/auth/signup/status`, { method: "GET", headers: { "x-signup-token": saved } }, signal));
  }, [authMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // The result is handled here, so a first run and a Try again end the same way.
  useEffect(() => {
    if (statusLife.phase !== "done" && statusLife.phase !== "failed") return;
    const res = statusLife.result; const saved = resumeToken.current;
    if (!res || !saved) return;
    const clear = () => { resumeToken.current = ""; try { sessionStorage.removeItem("howdiSignupToken"); } catch { } };
    // A 4xx means the pending signup is gone or invalid: forget it quietly. A network or server failure keeps it, and the status line offers Try again.
    if (!res.ok && res.status >= 400 && res.status < 500) { clear(); return; }
    if (!res.ok) return;
    const d = res.json || {};
    if (d.stage === "expired" || d.stage === "completed") { clear(); return; }
    resumeToken.current = "";
    setSignupToken(saved); setSignupMode(true);
    if (d.stage === "verified") go("newpass");
    else { setDigits(Array(DEFAULT_CODE_LENGTH).fill("")); setResendIn(0); go("code"); }
  }, [statusLife.phase, statusLife.result]); // eslint-disable-line react-hooks/exhaustive-deps
  const loginPasskey = async () => {
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      return setNotice("Device passkeys (fingerprint/face/PIN) are not supported on this browser.");
    }
    setNotice("");
    setBusy(true);
    try {
      const res = await fetch(`${apiBase}/api/auth/passkey/login-challenge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      }).catch(() => null);
      if (!res || !res.ok) {
        setBusy(false);
        return setNotice("Passkey authentication is setting up on this server. Please sign in with your password, code or Google.");
      }
      const d = await res.json().catch(() => ({}));
      if (d.challenge) {
        const cred = await navigator.credentials.get({
          publicKey: {
            challenge: Uint8Array.from(atob(d.challenge), (c) => c.charCodeAt(0)),
            timeout: 60000,
            rpId: window.location.hostname
          }
        });
        if (cred) {
          const verifyRes = await fetch(`${apiBase}/api/auth/passkey/login-verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: cred.id })
          });
          const sessionData = await verifyRes.json();
          if (verifyRes.ok) {
            onSession?.(sessionData);
            return;
          }
        }
      }
      setBusy(false);
      setNotice("Could not sign in with device passkey. Please use your password or code.");
    } catch (err) {
      setBusy(false);
      if (err && err.name === "NotAllowedError") {
        return setNotice("Device passkey verification was cancelled.");
      }
      setNotice("Could not sign in with device passkey. Please use your password or code.");
    }
  };

  const rules = [[np1.length >= 10 && np1.length <= 128, "10 to 128 characters"], [/[a-z]/i.test(np1) && /\d/.test(np1), "A letter and a number"], [np1 && np1 === np2, "Both passwords match"]];
  // passwordless = "Skip for now": the account is created with NO password (password_enabled = false, hash NULL).
  // Nothing is generated. Authentication stays OTP/session; a password can be added later from Account > Security.
  const completeSignup = async (passwordless = false) => {
    if (!name.trim()) { go("signup"); return setNotice("Enter your full name to finish creating your account."); }
    setNotice("");
    const body = passwordless
      ? { signup_token: signupToken, name: name.trim(), passwordless: true }
      : { signup_token: signupToken, name: name.trim(), password: np1 };
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/signup/complete`, { body }, signal));
    if (!res.ok) return; // the shared status line shows why, with retry where it is safe
    try { sessionStorage.removeItem("howdiSignupToken"); } catch { }
    setSignupMode(false);
    (onSignupComplete || onSession)?.(res.json);
  };
  const createAccount = (e) => {
    e.preventDefault();
    if (!rules[0][0] || !rules[1][0]) return setNotice("Choose a password with 10 to 128 characters, including a letter and a number.");
    if (np1 !== np2) return setNotice("The two passwords don't match.");
    if (signupMode) return completeSignup();
    setNotice(""); setLoginName?.(name.trim()); setLoginPhone?.(onlyDigits(phone)); setLoginPassword?.(np1); setRegistering(true);
  };

  const shown = notice || (stage === "newpass" ? loginMessage : "");
  const Back = ({ to }) => <button type="button" className="hv2-back" aria-label="Back" onClick={() => (to ? go(to) : onClose?.())}><Svg d={I.back} /></button>;
  // One message line for the whole auth journey: the shared lifecycle status when a write fails or is loading, else the local notice.
  const Note = () => (flowView.state ? <LifecycleStatus state={flowView.state} text={flowView.text} method="POST" variant="inline" onRetry={() => flowLife.retry()} /> : shown ? <p className="hv2-note" role="alert">{shown}</p> : null);
  const ResumeStatus = () => (statusView.state && authMode === "signup" ? <LifecycleStatus state={statusView.state} text={statusView.text} method="GET" variant="inline" onRetry={() => statusLife.retry()} /> : null);
  const Footer = ({ q, a, to }) => <div className="hv2-foot">{q} <button type="button" className="hv2-link" onClick={() => go(to)}>{a}</button></div>;
  const Legal = () => <p className="hv2-legal">By continuing you agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms</a> and <a href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</p>;

  const rsBusy = flowLife.phase === "loading";
  const restoreRequest = async (e) => {
    e?.preventDefault?.(); setRoLocal("");
    if (onlyDigits(roPhone).length !== 10) { setRoLocal("Enter your 10-digit mobile number."); return; }
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/account/reactivate/request`, { body: { phone: onlyDigits(roPhone) } }, signal));
    if (res?.ok) { setRoSent(true); setRoCode(""); }
  };
  const restoreSubmit = async (e) => {
    e?.preventDefault?.(); setRoLocal("");
    if (roCode.length !== DEFAULT_CODE_LENGTH) { setRoLocal(`Enter the ${DEFAULT_CODE_LENGTH}-digit code.`); return; }
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/account/reactivate`, { body: { phone: onlyDigits(roPhone), code: roCode } }, signal));
    if (res?.ok) { setRoDone(res.json?.message || "Your account is active again."); onSession?.(res.json); }
  };
  const resetRequest = async (e) => {
    e?.preventDefault?.(); setRsLocal("");
    if (onlyDigits(rsPhone).length !== 10) { setRsLocal("Enter your 10-digit mobile number."); return; }
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/password/reset/request`, { body: { phone: onlyDigits(rsPhone) } }, signal));
    if (res?.ok) { setRsSent(true); setRsCode(""); }
  };
  const resetSubmit = async (e) => {
    e?.preventDefault?.(); setRsLocal("");
    if (rsCode.replace(/\D/g, "").length !== DEFAULT_CODE_LENGTH) { setRsLocal(`Enter the ${DEFAULT_CODE_LENGTH}-digit code.`); return; }
    if (!rsPw1) { setRsLocal("Enter a new password."); return; }
    if (rsPw1 !== rsPw2) { setRsLocal("The two passwords don't match."); return; }
    const res = await flowLife.run((signal) => jsonWrite(`${apiBase}/api/auth/password/reset`, { body: { phone: onlyDigits(rsPhone), code: rsCode.replace(/\D/g, ""), new_password: rsPw1 } }, signal));
    if (res?.ok) { setRsDone(true); setRsPw1(""); setRsPw2(""); setRsCode(""); }
  };

  let body;
  if (stage === "welcome") body = (
    <div className="hv2-screen hv2-top">
      <div className="hv2-logo"><HowdiRibbonMark size={48} /></div>
      <h1 className="hv2-h1 big">One identity. Many opportunities.</h1>
      <p className="hv2-sub">Connect, discover, earn, learn and move — all with one HOWDI account.</p>
      <div className="hv2-methods">
        <button type="button" className="hv2-m" onClick={loginPasskey}><span className="ic"><Svg d={I.key} size={18} /></span><span className="l">Continue with passkey</span><em>Face, fingerprint or PIN</em></button>
        <button type="button" className="hv2-m primary" onClick={() => selectEmailProvider("any")}><span className="ic"><Svg d={I.mail} size={18} /></span><span className="l">Continue with email</span></button>
        <button type="button" className="hv2-m" onClick={startGoogle}><span className="ic g">G</span><span className="l">Continue with Google</span></button>
        <button type="button" className="hv2-m" onClick={() => selectEmailProvider("yahoo")}><span className="ic y" style={{ color: "#6001d2", fontWeight: 800, fontSize: "14px" }}>Y!</span><span className="l">Continue with Yahoo Mail</span><em>Email OTP</em></button>
        <button type="button" className="hv2-m" onClick={() => selectEmailProvider("zoho")}><span className="ic z" style={{ color: "#e42528", fontWeight: 800, fontSize: "14px" }}>Z</span><span className="l">Continue with Zoho Mail</span><em>Email OTP</em></button>
        <button type="button" className="hv2-m" onClick={() => go("signup")}><span className="ic"><Svg d={I.phone} size={18} /></span><span className="l">Continue with phone number</span></button>
        <button type="button" className="hv2-m" onClick={() => notConnected("WhatsApp")} aria-describedby="hv2-nc"><span className="ic"><Svg d={I.wa} size={18} /></span><span className="l">Continue with WhatsApp</span><em>Not connected yet</em></button>
      </div>
      <p className="hv2-small" id="hv2-nc">Google sign-in connects instantly with your Google account. Email verification sends a 4-digit code.</p>
      <Note />
      <div className="hv2-end"><Footer q="Already have an account?" a="Log in" to="login" /><Legal /></div>
    </div>
  );
  else if (stage === "login") body = (
    <form className="hv2-screen hv2-top" onSubmit={login} noValidate>
      <div className="hv2-row"><Back /></div>
      <div className="hv2-logo"><HowdiRibbonMark size={48} /></div>
      <h1 className="hv2-h1">Welcome back</h1>
      <p className="hv2-sub">Log in with your Google account, email, phone number or @username.</p>
      <div className="hv2-methods" style={{ marginBottom: "16px" }}>
        <button type="button" className="hv2-m" onClick={loginPasskey}><span className="ic"><Svg d={I.key} size={18} /></span><span className="l">Continue with passkey</span><em>Device unlock</em></button>
        <button type="button" className="hv2-m" onClick={startGoogle}><span className="ic g">G</span><span className="l">Continue with Google</span></button>
        <button type="button" className="hv2-m" onClick={() => selectEmailProvider("any")}><span className="ic"><Svg d={I.mail} size={18} /></span><span className="l">Continue with email</span></button>
      </div>
      <div className="hv2-or"><span>or with password / one-time code</span></div>
      <div className="hv2-card">
        <div><label htmlFor="hv2-id">Phone, email or @username</label>
          <div className="hv2-phone">{isPhone(id) && <span className="cc">+91</span>}<input id="hv2-id" value={id} onChange={(e) => setId(e.target.value)} placeholder="98765 43210" autoComplete="username" autoCapitalize="none" /></div></div>
        <div><label htmlFor="hv2-pw">Password</label>
          <div className="hv2-pw"><input id="hv2-pw" type={showPw ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Your password" autoComplete="current-password" />
            <button type="button" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw((v) => !v)}><Svg d={I.eye} /></button></div></div>
        <div className="hv2-right" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <button type="button" className="hv2-link" onClick={() => { setRsPhone(isPhone(id) ? onlyDigits(id) : ""); setRsSent(false); setRsDone(false); setRsCode(""); setRsPw1(""); setRsPw2(""); setRsLocal(""); go("reset"); }}>Reset password</button>
          <button type="button" className="hv2-link" onClick={() => { setOtpFrom("forgot"); setOtpPhone(isPhone(id) ? onlyDigits(id) : ""); go("otp"); }}>Log in with a code</button></div>
        <Note />
        <button type="submit" className="hv2-btn" disabled={busy || loginLoading}>{busy ? "Logging in…" : "Log in"}</button>
      </div>
      <div className="hv2-or"><span>or</span></div>
      <button type="button" className="hv2-btn ghost" onClick={() => { setOtpFrom("login"); setOtpPhone(isPhone(id) ? onlyDigits(id) : ""); go("otp"); }}><Svg d={I.key} size={18} />Get a one-time code instead</button>
      <div className="hv2-right" style={{ justifyContent: "center", display: "flex" }}><button type="button" className="hv2-link" onClick={() => { setRoPhone(isPhone(id) ? onlyDigits(id) : ""); setRoSent(false); setRoCode(""); setRoLocal(""); setRoDone(""); go("restore"); }}>Restore your account</button></div>
      <div className="hv2-end"><Footer q="New to HOWDI?" a="Create an account" to="welcome" /></div>
    </form>
  );
  else if (stage === "restore") body = (
    <form className="hv2-screen" data-testid="hv2-restore" onSubmit={roSent ? restoreSubmit : restoreRequest} noValidate>
      <div className="hv2-row"><Back to="login" /></div>
      <div className="hv2-tile"><Svg d={I.key} size={28} /></div>
      <h1 className="hv2-h1">Restore your account</h1>
      <p className="hv2-sub">Deactivated your account, or asked to delete it? Within 30 days you can bring it back by verifying your phone number.</p>
      <div className="hv2-card">
        {roDone ? <p className="hv2-note" role="status">{roDone}</p> : <>
          <div><label htmlFor="hv2-ro-ph">Phone number</label>
            <div className="hv2-phone"><span className="cc">+91</span><input id="hv2-ro-ph" type="tel" inputMode="numeric" autoComplete="tel-national" value={roPhone} readOnly={roSent} onChange={(e) => setRoPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))} placeholder="98765 43210" /></div></div>
          {roSent && <div><label htmlFor="hv2-ro-code">Code</label><div className="hv2-pw"><input id="hv2-ro-code" inputMode="numeric" autoComplete="one-time-code" maxLength={DEFAULT_CODE_LENGTH} value={roCode} onChange={(e) => setRoCode(e.target.value.replace(/\D/g, "").slice(0, DEFAULT_CODE_LENGTH))} /></div></div>}
          {roLocal && <p className="hv2-note" role="alert">{roLocal}</p>}
          <Note />
          <button type="submit" className="hv2-btn" disabled={rsBusy}>{rsBusy ? (roSent ? "Restoring…" : "Sending…") : (roSent ? "Restore account" : "Send code")}</button>
          {roSent && <button type="button" className="hv2-link" onClick={() => restoreRequest()} disabled={rsBusy}>Send a new code</button>}
        </>}
      </div>
      <p className="hv2-small">Suspended accounts can't be restored here; contact support.</p>
    </form>
  );
  else if (stage === "reset") body = (
    <form className="hv2-screen" data-testid="hv2-reset" onSubmit={rsSent ? resetSubmit : resetRequest} noValidate>
      <div className="hv2-row"><Back to="login" /></div>
      <div className="hv2-tile"><Svg d={I.key} size={28} /></div>
      <h1 className="hv2-h1">Reset password</h1>
      <p className="hv2-sub">{rsDone ? "Your password was reset." : rsSent ? "Enter the code and choose a new password." : "We'll issue a one-time code for the phone number on your account."}</p>
      <div className="hv2-card">
        {rsDone ? <>
          <p className="hv2-note" role="status">Password reset. Sign in with your new password. You were signed out on every device.</p>
          <button type="button" className="hv2-btn" onClick={() => go("login")}>Log in</button>
        </> : <>
          <div><label htmlFor="hv2-rs-ph">Phone number</label>
            <div className="hv2-phone"><span className="cc">+91</span><input id="hv2-rs-ph" type="tel" inputMode="numeric" autoComplete="tel-national" value={rsPhone} readOnly={rsSent} onChange={(e) => setRsPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))} placeholder="98765 43210" /></div></div>
          {rsSent && <>
            <div><label htmlFor="hv2-rs-code">Code</label><div className="hv2-pw"><input id="hv2-rs-code" inputMode="numeric" autoComplete="one-time-code" maxLength={DEFAULT_CODE_LENGTH} value={rsCode} onChange={(e) => setRsCode(e.target.value.replace(/\D/g, "").slice(0, DEFAULT_CODE_LENGTH))} /></div></div>
            <div><label htmlFor="hv2-rs-pw1">New password</label><div className="hv2-pw"><input id="hv2-rs-pw1" type="password" autoComplete="new-password" value={rsPw1} onChange={(e) => setRsPw1(e.target.value)} /></div></div>
            <div><label htmlFor="hv2-rs-pw2">Confirm new password</label><div className="hv2-pw"><input id="hv2-rs-pw2" type="password" autoComplete="new-password" value={rsPw2} onChange={(e) => setRsPw2(e.target.value)} /></div></div>
          </>}
          {rsLocal && <p className="hv2-note" role="alert">{rsLocal}</p>}
          <Note />
          <button type="submit" className="hv2-btn" disabled={rsBusy}>{rsBusy ? (rsSent ? "Resetting…" : "Sending…") : (rsSent ? "Reset password" : "Send code")}</button>
          {rsSent && <button type="button" className="hv2-link" onClick={() => resetRequest()} disabled={rsBusy}>Send a new code</button>}
        </>}
      </div>
      <p className="hv2-small">Accounts created without a password don't need one: use "Log in with a code", then add a password from Account &gt; Security if you want one.</p>
    </form>
  );
  else if (stage === "otp") body = (
    <form className="hv2-screen" onSubmit={(e) => { e.preventDefault(); sendCode(); }} noValidate>
      <div className="hv2-row"><Back to="login" /></div>
      <div className="hv2-tile"><Svg d={I.phone} size={28} /></div>
      <h1 className="hv2-h1">Log in with a code</h1>
      <p className="hv2-sub">We'll issue a one-time code for the phone number on your account.</p>
      <div className="hv2-card">
        <div><label htmlFor="hv2-op">Phone number</label>
          <div className="hv2-phone"><span className="cc">+91</span><input id="hv2-op" type="tel" inputMode="numeric" autoComplete="tel-national" value={otpPhone} onChange={(e) => setOtpPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))} placeholder="98765 43210" /></div></div>
        <Note />
        <button type="submit" className="hv2-btn" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
      </div>
      <p className="hv2-small">Codes are for Indian (+91) numbers that already have a HOWDI account. Text-message and WhatsApp delivery aren't connected yet.</p>
    </form>
  );
  else if (stage === "code") body = (
    <form className="hv2-screen" onSubmit={verify} noValidate>
      <div className="hv2-row"><Back to={signupMode ? "signup" : "otp"} /></div>
      <div className="hv2-tile"><Svg d={I.phone} size={28} /></div>
      <h1 className="hv2-h1">Enter the code</h1>
      <p className="hv2-sub">Enter the {codeLength}-digit code for <strong>+91 {otpPhone.replace(/^(\d{5})(\d+)/, "$1 $2")}</strong>. <button type="button" className="hv2-link" onClick={() => go(signupMode ? "signup" : "otp")}>Change</button></p>
      <fieldset className="hv2-code" style={{ "--n": codeLength }}><legend className="hv2-sr">{codeLength}-digit code</legend>
        {digits.map((d, i) => <input key={i} ref={(el) => { boxes.current[i] = el; }} className="box" inputMode="numeric" maxLength={codeLength} aria-label={`Digit ${i + 1}`} value={d}
          autoComplete={i === 0 ? "one-time-code" : "off"} onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus(); }} />)}
      </fieldset>
      <p className="hv2-resend"><Svg d={I.clock} size={18} />{resendIn > 0 ? `Resend code in 0:${String(resendIn).padStart(2, "0")}` : "You can resend the code now"}</p>
      <Note />
      <button type="submit" className="hv2-btn" disabled={busy}>{busy ? "Checking…" : "Verify"}</button>
      <button type="button" className="hv2-btn text" disabled={busy || resendIn > 0} onClick={() => sendCode(otpPhone)}>Resend code</button>
      <div className="hv2-end"><div className="hv2-info"><Svg d={I.shield} size={18} /><span>HOWDI will never ask for this code on a call or chat. Don't share it with anyone.</span></div></div>
    </form>
  );
  else if (stage === "signup") body = (
    <form className="hv2-screen" onSubmit={signupNext} noValidate>
      <div className="hv2-row"><Back to="welcome" /></div>
      <h1 className="hv2-h1">Create your account</h1>
      <p className="hv2-sub">One account for Connect, Shop, Move, Work and Learn.</p>
      <div className="hv2-card">
        <div><label htmlFor="hv2-nm">Full name</label><input id="hv2-nm" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" /></div>
        <div><label htmlFor="hv2-ph">Phone number</label>
          <div className="hv2-phone"><span className="cc">+91</span><input id="hv2-ph" type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))} placeholder="98765 43210" /></div></div>
        <label className="hv2-check" htmlFor="hv2-tc"><input id="hv2-tc" type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms</a> and <a href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span></label>
        <Note />
        <button type="submit" className="hv2-btn">Continue</button>
      </div>
      <div className="hv2-end"><Footer q="Already have an account?" a="Log in" to="login" /></div>
    </form>
  );
  else if (stage === "newpass") body = (
    <form className="hv2-screen" onSubmit={createAccount} noValidate>
      <div className="hv2-row"><Back to="signup" /></div>
      <h1 className="hv2-h1">Set your password</h1>
      <p className="hv2-sub">A password is another secure way to sign in to HOWDI. You can skip this and sign in with a code.</p>
      <div className="hv2-card">
        <div><label htmlFor="hv2-p1">New password</label><input id="hv2-p1" type="password" autoComplete="new-password" value={np1} onChange={(e) => setNp1(e.target.value)} placeholder="At least 8 characters" /></div>
        <ul className="hv2-rules">{rules.map(([ok, t]) => <li key={t} className={ok ? "ok" : ""}><Svg d={ok ? I.check : I.dot} size={18} />{t}</li>)}</ul>
        <div><label htmlFor="hv2-p2">Confirm password</label><input id="hv2-p2" type="password" autoComplete="new-password" value={np2} onChange={(e) => setNp2(e.target.value)} placeholder="Type it again" /></div>
        <Note />
        <button type="submit" className="hv2-btn" disabled={registering || loginLoading || flowLife.phase === "loading"}>{registering || loginLoading || flowLife.phase === "loading" ? "Creating your account…" : "Create account"}</button>
        <button type="button" className="hv2-link hv2-skip" disabled={flowLife.phase === "loading"} onClick={() => completeSignup(true)}>Skip for now</button>
      </div>
      <div className="hv2-end"><div className="hv2-info"><Svg d={I.shield} size={18} /><span>HOWDI also refuses common passwords and ones that contain your name or number.</span></div></div>
    </form>
  );
  else if (stage === "email_input") {
    const providerTitle = emailProvider === "yahoo" ? "Continue with Yahoo Mail" : emailProvider === "zoho" ? "Continue with Zoho Mail" : "Continue with email";
    const providerSub = emailProvider === "yahoo"
      ? "Enter your Yahoo Mail address to log in or create your account via 4-digit code."
      : emailProvider === "zoho"
      ? "Enter your Zoho Mail address to log in or create your account via 4-digit code."
      : "Enter your email address to log in or create your HOWDI account.";
    body = (
    <form className="hv2-screen hv2-top" onSubmit={requestEmailCode} noValidate>
      <div className="hv2-row"><Back to="welcome" /></div>
      <div className="hv2-tile"><Svg d={I.mail} size={28} /></div>
      <h1 className="hv2-h1">{providerTitle}</h1>
      <p className="hv2-sub">{providerSub}</p>
      <div className="hv2-card">
        <div>
          <label htmlFor="hv2-em">Email address</label>
          <input
            id="hv2-em"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            value={emailAddress}
            onChange={(e) => setEmailAddress(e.target.value)}
            placeholder={emailProvider === "yahoo" ? "name@yahoo.com" : emailProvider === "zoho" ? "name@zoho.com" : "name@example.com"}
          />
          <div className="hv2-pills" role="group" aria-label="Suggested email providers">
            {["@gmail.com", "@yahoo.com", "@zoho.com", "@outlook.com"].map((dom) => (
              <button
                key={dom}
                type="button"
                className={`hv2-pill-btn ${emailAddress.toLowerCase().endsWith(dom) ? "active" : ""}`}
                onClick={() => applyDomainPill(dom)}
              >
                {dom}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="hv2-em-nm">Full name (optional)</label>
          <input
            id="hv2-em-nm"
            type="text"
            autoComplete="name"
            value={emailName}
            onChange={(e) => setEmailName(e.target.value)}
            placeholder="Your name"
          />
        </div>
        <Note />
        <button type="submit" className="hv2-btn" disabled={flowLife.phase === "loading"}>
          {flowLife.phase === "loading" ? "Sending code…" : "Continue"}
        </button>
      </div>
      <p className="hv2-small">Supported providers include Gmail, Outlook, Yahoo, Zoho, Titan, and verified business domains.</p>
      <div className="hv2-end"><Footer q="Prefer another method?" a="All options" to="welcome" /><Legal /></div>
    </form>
    );
  }
  else if (stage === "email_code") body = (
    <form className="hv2-screen" onSubmit={verifyEmailCode} noValidate>
      <div className="hv2-row"><Back to="email_input" /></div>
      <div className="hv2-tile"><Svg d={I.mail} size={28} /></div>
      <h1 className="hv2-h1">Enter the verification code</h1>
      <p className="hv2-sub">
        Enter the {DEFAULT_CODE_LENGTH}-digit code sent to <strong>{emailAddress}</strong>.{" "}
        <button type="button" className="hv2-link" onClick={() => go("email_input")}>Change</button>
      </p>
      <fieldset className="hv2-code" style={{ "--n": DEFAULT_CODE_LENGTH }}>
        <legend className="hv2-sr">{DEFAULT_CODE_LENGTH}-digit verification code</legend>
        {emailDigits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { emailBoxes.current[i] = el; }}
            className="box"
            inputMode="numeric"
            maxLength={DEFAULT_CODE_LENGTH}
            aria-label={`Digit ${i + 1}`}
            value={d}
            autoComplete={i === 0 ? "one-time-code" : "off"}
            onChange={(e) => setEmailDigit(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !emailDigits[i] && i > 0) emailBoxes.current[i - 1]?.focus();
            }}
          />
        ))}
      </fieldset>
      <p className="hv2-resend">
        <Svg d={I.clock} size={18} />
        {emailResendIn > 0 ? `Resend code in 0:${String(emailResendIn).padStart(2, "0")}` : "You can resend the code now"}
      </p>
      <Note />
      <button type="submit" className="hv2-btn" disabled={flowLife.phase === "loading"}>
        {flowLife.phase === "loading" ? "Checking…" : "Verify and continue"}
      </button>
      <button
        type="button"
        className="hv2-btn text"
        disabled={flowLife.phase === "loading" || emailResendIn > 0}
        onClick={resendEmailCode}
      >
        Resend code
      </button>
      <div className="hv2-end">
        <div className="hv2-info">
          <Svg d={I.shield} size={18} />
          <span>HOWDI will never ask for this code on a call or chat. Don't share it with anyone.</span>
        </div>
      </div>
    </form>
  );

  return (
    <div ref={(n) => { rootRef.current = n; trapRef.current = n; }} className="hv2-root" role="dialog" aria-modal="true" aria-label="Log in or join HOWDI" data-howdi-auth data-stage={stage}>
      <div className="hv2-brand" aria-hidden="true">
        <div className="hv2-logo light"><HowdiRibbonMark size={52} /></div>
        <h2>One identity. Many opportunities.</h2>
        <p>Connect, discover, earn, learn and move — all with one HOWDI account.</p>
        <ul>
          <li><span><Svg d={I.users} size={18} /></span>Connect with people and communities</li>
          <li><span><Svg d={I.search} size={18} /></span>Discover products and services</li>
          <li><span><Svg d={I.spark} size={18} /></span>Earn, learn and move</li>
        </ul>
      </div>
      <div className="hv2-main">
        <ResumeStatus />
        {body}
      </div>
    </div>
  );
}
