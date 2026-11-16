// SUPERSEDED — DO NOT IMPLEMENT (founder, 23 Oct 2026). Replaced by HowdiAuthV2.jsx (Zen V2 + founder 12-step board). Kept for audit only; not imported.
// HOWDI Auth screen — approved Auth visual (Founder, 2026-10-07): a dedicated sign-in / create-account screen opened by
// "Sign in", "Create an account" or any action that needs login. Guest HOWDI Home is unchanged; the locked global header and
// the floating dock stay in place, so this screen sits between them.
//   · desktop: ecosystem hero (headline · search · collage · eight pillars · trust row) | "Welcome back" card
//   · tablet: hero, pillars, then the card · phone: the card only (same visual language)
//   · card flow: identify → enter number → choose WhatsApp / SMS → enter code (one-time-code autofill + continuous typing)
//     → number verified → optional location → optional security setup; email/username go to a password step.
// Backend truth (no faking): the OTP length comes from the server (currently 6 digits; the approved product rule is 4),
// the delivery channel is sent but not yet honoured by the server, codes go to existing +91 accounts only, and Google /
// Apple / Passkey / biometrics are not connected — those controls say so instead of pretending.
import { useEffect, useMemo, useRef, useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import "./HowdiAuthScreen.css";

const PILLARS = [
  ["shop", "Shop", "Unique products", "shop", "#f97316"],
  ["work", "Works", "Find or hire help", "works", "#2563eb"],
  ["learn", "Learn & Earn", "Teach or learn", "learn", "#7c3aed"],
  ["vendors", "Vendors", "Local sellers", "box", "#e11d48"],
  ["move", "Move", "Rides & deliveries", "move", "#0d9488"],
  ["hpay", "HPay", "Safe payments", "wallet", "#1f5af6"],
  ["spark", "Spark", "AI & community", "spark", "#8b5cf6"],
  ["connect", "Connect", "People & communities", "users", "#16a34a"],
];
const COLLAGE = [
  ["shop", "Shop", "Handmade", "shop", "a"], ["work", "Works", "Find or Hire", "works", "b"],
  ["learn", "Learn & Earn", "New Skills", "learn", "c"], ["vendors", "Vendors", "Local Sellers", "box", "d"],
  ["move", "Move", "Rides & Deliveries", "move", "e"], ["hpay", "HPay", "Safe & Simple", "wallet", "f"],
  ["spark", "Spark", "AI & Community", "spark", "g"],
];
const COUNTRIES = [["IN", "India", "+91", "🇮🇳"], ["AE", "UAE", "+971", "🇦🇪"], ["US", "United States", "+1", "🇺🇸"], ["GB", "United Kingdom", "+44", "🇬🇧"],
  ["SG", "Singapore", "+65", "🇸🇬"], ["AU", "Australia", "+61", "🇦🇺"], ["CA", "Canada", "+1", "🇨🇦"], ["KE", "Kenya", "+254", "🇰🇪"]];
// The server decides the code length; until it says otherwise the current backend sends 6 digits (approved target: 4).
const DEFAULT_CODE_LENGTH = Number(import.meta.env?.VITE_HOWDI_OTP_LENGTH) || 6;
const SETUP_SEEN_KEY = "howdiPostAuthSetupSeen";

function detectCountry() {
  try {
    const tags = [...(navigator.languages || []), navigator.language].filter(Boolean);
    for (const t of tags) { const r = String(t).split("-")[1]; const hit = r && COUNTRIES.find((c) => c[0] === r.toUpperCase()); if (hit) return { code: hit[0], detected: true }; }
  } catch { /* ignore */ }
  return { code: "IN", detected: false };
}
const Logo = () => <span className="hauth-logo" aria-label="HOWDI">HOWD<span>i</span></span>;

export default function HowdiAuthScreen({
  apiBase = (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || (typeof window !== "undefined" && (window.location?.protocol === "https:" || window.location?.hostname?.includes("howdi.in") || (window.location?.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1")) ? window.location.origin : "http://localhost:5000"), authMode, setAuthMode,
  loginName, setLoginName, loginPhone, setLoginPhone, loginPassword, setLoginPassword,
  loginLoading, loginMessage, onRegister, onSession, onClose, onSearch, onExplore, onRequestLocation, onChooseLocation,
}) {
  const rootRef = useRef(null);
  const [top, setTop] = useState(72);
  const [stage, setStage] = useState(authMode === "signup" ? "signup" : "identify");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const initialCountry = useMemo(detectCountry, []);
  const [country, setCountry] = useState(initialCountry.code);
  const [number, setNumber] = useState("");
  const [channel, setChannel] = useState("whatsapp");
  const [codeLength, setCodeLength] = useState(DEFAULT_CODE_LENGTH);
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [verified, setVerified] = useState(null);
  const [heroQuery, setHeroQuery] = useState("");
  const codeRef = useRef(null);
  const cc = COUNTRIES.find((c) => c[0] === country) || COUNTRIES[0];
  const autoDetect = typeof window !== "undefined" && "OTPCredential" in window;

  // Sit between the locked header (measured) and the floating dock.
  useEffect(() => {
    const place = () => { const h = document.querySelector("header.header"); setTop(h ? Math.round(h.getBoundingClientRect().bottom) : 72); };
    place(); window.addEventListener("resize", place);
    const ro = typeof ResizeObserver === "function" && document.querySelector("header.header") ? new ResizeObserver(place) : null;
    if (ro) ro.observe(document.querySelector("header.header"));
    return () => { window.removeEventListener("resize", place); ro?.disconnect(); };
  }, []);
  useEffect(() => { setStage(authMode === "signup" ? "signup" : "identify"); setNotice(""); }, [authMode]);
  useEffect(() => { rootRef.current?.scrollTo?.({ top: 0 }); }, [stage]);
  // AUTH-P0 (founder defect 23 Oct): authentication is a full screen. The global header, the floating dock and the
  // 7 Oct ecosystem hero (service grid) are not shown over it; the class is removed when the screen closes.
  useEffect(() => { const el = document.documentElement; el.classList.add("howdi-auth-open"); return () => el.classList.remove("howdi-auth-open"); }, []);
  useEffect(() => { if (resendIn <= 0) return undefined; const t = window.setTimeout(() => setResendIn((n) => n - 1), 1000); return () => window.clearTimeout(t); }, [resendIn]);

  const go = (next) => { setNotice(""); setStage(next); };
  const back = () => {
    const prev = { password: "identify", number: "identify", method: "number", code: "method", signup: "identify" }[stage];
    if (prev) { if (stage === "signup") setAuthMode?.("login"); go(prev); } else onClose?.();
  };

  const post = async (path, body) => {
    const r = await fetch(`${apiBase}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.status === "error") throw new Error(data.message || "Something went wrong. Please try again.");
    return data;
  };

  // 1 · identify: a phone number goes to the code flow; email / username go to the password step.
  const submitIdentifier = (e) => {
    e.preventDefault();
    const v = identifier.trim();
    if (!v) { setNotice("Enter your mobile number, email or username."); return; }
    if (/^[+\d][\d\s-]{6,}$/.test(v)) { setNumber(v.replace(/\D/g, "").slice(-10)); go("number"); return; }
    go("password");
  };
  const submitPassword = async (e) => {
    e.preventDefault();
    if (!password) { setNotice("Enter your password."); return; }
    const v = identifier.trim(); const key = v.includes("@") ? "email" : "username";
    try { setBusy(true); setNotice(""); const data = await post("/api/auth/login", { [key]: v, password }); onSession?.(data); }
    catch (err) { setNotice(err.message === "Failed to fetch" ? "Cannot connect to HOWDI server." : err.message); }
    finally { setBusy(false); }
  };
  // 2 · number
  const submitNumber = (e) => {
    e.preventDefault();
    const n = number.replace(/\D/g, "");
    if (n.length < 6) { setNotice("Enter your mobile number."); return; }
    if (cc[0] !== "IN") { setNotice("Codes can only be sent to Indian (+91) numbers right now."); return; }
    if (n.length !== 10) { setNotice("Please enter a valid 10-digit mobile number."); return; }
    go("method");
  };
  // 3 · send code
  const sendCode = async (useChannel = channel) => {
    try {
      setBusy(true); setNotice("");
      const data = await post("/api/auth/otp/request", { phone: number.replace(/\D/g, "").slice(-10), channel: useChannel });
      const len = Number(data.code_length) || Number((/(\d+)-digit/.exec(data.message || "") || [])[1]) || DEFAULT_CODE_LENGTH;
      setCodeLength(len); setCode(""); setDevCode(data.dev_otp || ""); setChannel(useChannel); setResendIn(30); go("code");
    } catch (err) { setNotice(err.message === "Failed to fetch" ? "Cannot connect to HOWDI server." : err.message); }
    finally { setBusy(false); }
  };
  // 4 · verify (OS / browser one-time-code autofill where available, continuous typing otherwise)
  const verify = async (value = code) => {
    const c = String(value).replace(/\D/g, "");
    if (c.length !== codeLength) { setNotice(`Enter the ${codeLength}-digit code.`); return; }
    try {
      setBusy(true); setNotice("");
      const data = await post("/api/auth/otp/verify", { phone: number.replace(/\D/g, "").slice(-10), code: c });
      setVerified(data); onSession?.(data, { keepOpen: true }); go("success");
    } catch (err) { setNotice(err.message === "Failed to fetch" ? "Cannot connect to HOWDI server." : err.message); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (stage !== "code") return undefined;
    codeRef.current?.focus();
    if (!autoDetect) return undefined;
    const ctl = new AbortController();
    navigator.credentials?.get?.({ otp: { transport: ["sms"] }, signal: ctl.signal }).then((cred) => { if (cred?.code) { setCode(cred.code); verify(cred.code); } }).catch(() => {});
    return () => ctl.abort();
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => { try { localStorage.setItem(SETUP_SEEN_KEY, "1"); } catch { /* ignore */ } onClose?.(); };
  const afterVerified = () => { let seen = false; try { seen = localStorage.getItem(SETUP_SEEN_KEY) === "1"; } catch { /* ignore */ } if (seen) finish(); else go("location"); };
  const notConnected = (what) => setNotice(`${what} sign-in isn’t connected yet. Use your mobile number, email or username.`);
  const shownNotice = notice || (stage === "signup" ? loginMessage : "");
  const fmtNumber = `${cc[2]} ${number.replace(/\D/g, "").replace(/^(\d{5})(\d+)/, "$1 $2")}`;
  const BackBtn = () => <button type="button" className="hauth-back" onClick={back} aria-label={stage === "identify" ? "Close sign in" : "Back"}><HowdiIcon name="chev" size={18} /></button>;
  const Alternatives = () => (
    <>
      <div className="hauth-divider"><span>or continue with</span></div>
      <div className="hauth-alts">
        <button type="button" onClick={() => window.location.assign(`${apiBase}/api/auth/google/start`)}><b className="g">G</b><span>Google</span></button>
        <button type="button" onClick={() => notConnected("Apple")}><svg className="apple" width="20" height="22" viewBox="0 0 17 20" aria-hidden="true"><path fill="currentColor" d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM11.6 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3.1-1.5z"/></svg><span>Apple</span></button>
        <button type="button" onClick={() => notConnected("Passkey")}><HowdiIcon name="user" size={18} /><span>Passkey</span></button>
      </div>
    </>
  );

  const card = (() => {
    switch (stage) {
      case "password": return (
        <form className="hauth-step" onSubmit={submitPassword}>
          <BackBtn /><Logo />
          <h2>Enter your password</h2>
          <p className="hauth-sub">Signing in as <b>{identifier.trim()}</b></p>
          <label className="hauth-field"><span className="hauth-sr">Password</span>
            <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" autoFocus />
            <button type="button" className="hauth-eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? "Hide" : "Show"}</button>
          </label>
          <button type="submit" className="hauth-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"} <HowdiIcon name="chev" size={16} /></button>
          <button type="button" className="hauth-link" onClick={() => { setNotice(""); go("number"); }}>Forgot password? Sign in with a code instead</button>
        </form>
      );
      case "number": return (
        <form className="hauth-step" onSubmit={submitNumber}>
          <BackBtn /><Logo />
          <h2>Enter your mobile number</h2>
          <p className="hauth-sub">We’ll send a code to verify it’s you.</p>
          <div className="hauth-phone">
            <label className="hauth-cc"><span className="hauth-sr">Country code</span><span aria-hidden="true">{cc[3]}</span>
              <select value={country} onChange={(e) => setCountry(e.target.value)}>{COUNTRIES.map((c) => <option key={c[0]} value={c[0]}>{c[2]} {c[1]}</option>)}</select>
              <i aria-hidden="true">{cc[2]}</i>
            </label>
            <label className="hauth-field"><span className="hauth-sr">Mobile number</span>
              <input value={number} onChange={(e) => setNumber(e.target.value.replace(/[^\d\s]/g, "").slice(0, 14))} placeholder="98765 43210" inputMode="tel" autoComplete="tel-national" autoFocus />
            </label>
          </div>
          <p className="hauth-detect"><HowdiIcon name="pin" size={14} />{initialCountry.detected && country === initialCountry.code ? `Detected ${cc[1]} (${cc[2]}) from your device` : `Country code: ${cc[1]} (${cc[2]})`}
            <button type="button" onClick={() => document.querySelector(".hauth-cc select")?.focus()}>Change</button></p>
          <button type="submit" className="hauth-primary">Continue <HowdiIcon name="chev" size={16} /></button>
        </form>
      );
      case "method": return (
        <div className="hauth-step">
          <BackBtn /><Logo />
          <h2>Send code via</h2>
          <p className="hauth-sub">Choose how you want to receive the {DEFAULT_CODE_LENGTH}-digit code.</p>
          <div className="hauth-channels" role="radiogroup" aria-label="Code delivery">
            <button type="button" role="radio" aria-checked={channel === "whatsapp"} className={channel === "whatsapp" ? "on" : ""} onClick={() => setChannel("whatsapp")}>
              <span className="ic wa"><HowdiIcon name="comment" size={18} /></span><span><b>WhatsApp</b><small>Fast &amp; reliable</small></span><em>Recommended</em>
            </button>
            <button type="button" role="radio" aria-checked={channel === "sms"} className={channel === "sms" ? "on" : ""} onClick={() => setChannel("sms")}>
              <span className="ic sms"><HowdiIcon name="comment" size={18} /></span><span><b>SMS</b><small>Works on all phones</small></span><em className="std">Standard</em>
            </button>
          </div>
          <p className="hauth-secure"><span aria-hidden="true">🔒</span>Your number is secure and private. Used only for verification.</p>
          <button type="button" className="hauth-primary" disabled={busy} onClick={() => sendCode()}>{busy ? "Sending…" : `Send ${DEFAULT_CODE_LENGTH}-digit code`} <HowdiIcon name="chev" size={16} /></button>
        </div>
      );
      case "code": return (
        <form className="hauth-step" onSubmit={(e) => { e.preventDefault(); verify(); }}>
          <BackBtn /><Logo />
          <h2>Enter the {codeLength}-digit code</h2>
          <p className="hauth-sub">We’ve sent a code to <b>{fmtNumber}</b>{channel === "whatsapp" ? " via WhatsApp" : " via SMS"}.</p>
          <label className="hauth-otp" style={{ "--n": codeLength }}>
            <span className="hauth-sr">{codeLength}-digit code</span>
            <input ref={codeRef} value={code} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, codeLength); setCode(v); if (v.length === codeLength) verify(v); }}
              inputMode="numeric" autoComplete="one-time-code" pattern="\d*" maxLength={codeLength} aria-label={`${codeLength}-digit code`} />
            <span className="hauth-otp-boxes" aria-hidden="true">{Array.from({ length: codeLength }).map((_, i) => <i key={i} className={i === code.length ? "cur" : ""}>{code[i] || ""}</i>)}</span>
          </label>
          {autoDetect ? <p className="hauth-autodetect">Auto-detecting code… <HowdiIcon name="refresh" size={13} /></p> : null}
          {devCode ? <p className="hauth-dev">Development server (no message gateway): your code is <b>{devCode}</b></p> : null}
          <p className="hauth-resend">{resendIn > 0 ? <>Didn’t receive the code? <span>Resend in 00:{String(resendIn).padStart(2, "0")}</span></> : <button type="button" onClick={() => sendCode(channel)} disabled={busy}>Resend code</button>}</p>
          <button type="submit" className="hauth-primary" disabled={busy}>{busy ? "Verifying…" : "Verify"} <HowdiIcon name="chev" size={16} /></button>
          {channel === "whatsapp" ? <button type="button" className="hauth-link" onClick={() => sendCode("sms")} disabled={busy || resendIn > 0}>Try via SMS instead</button> : null}
        </form>
      );
      case "success": return (
        <div className="hauth-step hauth-center">
          <span className="hauth-check" aria-hidden="true"><HowdiIcon name="check" size={34} stroke={2.6} /></span>
          <h2>Number verified!</h2>
          <p className="hauth-number">{fmtNumber}</p>
          <ul className="hauth-ticks"><li><HowdiIcon name="check" size={14} stroke={2.4} />You can now sign in or create an account</li><li><HowdiIcon name="check" size={14} stroke={2.4} />Use this number for HPay &amp; more</li></ul>
          <button type="button" className="hauth-primary" onClick={afterVerified}>Continue <HowdiIcon name="chev" size={16} /></button>
        </div>
      );
      case "location": return (
        <div className="hauth-step hauth-center" data-hauth-optional="location">
          <span className="hauth-map" aria-hidden="true"><HowdiIcon name="pin" size={40} /></span>
          <h2>Use your current location?</h2>
          <p className="hauth-sub">We use your location to show nearby people, shops, services and opportunities.</p>
          <button type="button" className="hauth-primary" onClick={() => { onRequestLocation?.(); go("security"); }}>Allow location</button>
          <button type="button" className="hauth-secondary" onClick={() => { onChooseLocation?.(); go("security"); }}>Choose manually</button>
          <p className="hauth-fine">Optional — you can change this anytime in Settings.</p>
        </div>
      );
      case "security": return (
        <div className="hauth-step" data-hauth-optional="security">
          <Logo />
          <h2>Secure your account</h2>
          <p className="hauth-sub">Add extra security for a safer HOWDI experience.</p>
          <ul className="hauth-security">
            {[["Passkey", "Use Face ID, fingerprint or device passkey", "user"], ["Face ID", "Sign in with your face", "user"], ["Fingerprint", "Sign in with your fingerprint", "user"],
              ["Screen Lock", "Set a PIN or pattern", "check"], ["Voice ID (Hey HOWDI)", "Use your voice for quick actions — never a sign-in bypass", "mic"]].map(([t, d, ic]) => (
              <li key={t}><span className="ic"><HowdiIcon name={ic} size={17} /></span><span><b>{t}</b><small>{d}</small></span><em>Not available yet</em></li>
            ))}
          </ul>
          <button type="button" className="hauth-secondary" onClick={finish}>Skip for now</button>
        </div>
      );
      case "signup": return (
        <form className="hauth-step" onSubmit={onRegister}>
          <BackBtn /><Logo />
          <h2>Create your account</h2>
          <p className="hauth-sub">One account. Many possibilities.</p>
          <label className="hauth-field"><span className="hauth-sr">Full name</span><input value={loginName} onChange={(e) => setLoginName(e.target.value)} placeholder="Full name" autoComplete="name" autoFocus /></label>
          <div className="hauth-phone">
            <span className="hauth-cc static"><span aria-hidden="true">🇮🇳</span><i>+91</i></span>
            <label className="hauth-field"><span className="hauth-sr">Mobile number</span><input value={loginPhone} onChange={(e) => setLoginPhone(e.target.value)} placeholder="Mobile number" inputMode="tel" autoComplete="tel-national" maxLength={10} /></label>
          </div>
          <label className="hauth-field"><span className="hauth-sr">Password</span>
            <input type={showPassword ? "text" : "password"} value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Create a password" autoComplete="new-password" />
            <button type="button" className="hauth-eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? "Hide" : "Show"}</button>
          </label>
          <button type="submit" className="hauth-primary" disabled={loginLoading}>{loginLoading ? "Please wait…" : "Create account"} <HowdiIcon name="chev" size={16} /></button>
          <p className="hauth-switch">Already have an account? <button type="button" onClick={() => { setAuthMode?.("login"); go("identify"); }}>Sign in</button></p>
        </form>
      );
      default: return (
        <form className="hauth-step" onSubmit={submitIdentifier}>
          <BackBtn /><Logo />
          <div className="hauth-mobile-intro"><b>One account.</b><span>Many possibilities.</span>
            <div className="hauth-mini">{PILLARS.slice(0, 4).map(([k, , , ic, col]) => <i key={k} style={{ "--c": col }}><HowdiIcon name={ic} size={16} /></i>)}</div></div>
          <h2 className="hauth-welcome">Welcome back</h2>
          <p className="hauth-sub hauth-welcome">Sign in to continue to your HOWDI account.</p>
          <label className="hauth-field"><span className="hauth-sr">Mobile, email or username</span>
            <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Mobile / Email / Username" autoComplete="username" />
          </label>
          <button type="submit" className="hauth-primary">Continue <HowdiIcon name="chev" size={16} /></button>
          <Alternatives />
          <p className="hauth-new">New to HOWDI?</p>
          <button type="button" className="hauth-secondary" onClick={() => { setAuthMode?.("signup"); go("signup"); }}>Create an account</button>
          <p className="hauth-legal">By continuing, you agree to our <button type="button" onClick={() => setNotice("Terms of Service will open on a dedicated page.")}>Terms of Service</button> and <button type="button" onClick={() => setNotice("Privacy Policy will open on a dedicated page.")}>Privacy Policy</button>.</p>
        </form>
      );
    }
  })();

  const heroStage = stage === "identify" || stage === "signup" || stage === "password";
  return (
    <div ref={rootRef} className={`hauth-root hauth-stage-${stage}${heroStage ? "" : " hauth-flow"}`} style={{ top: 0 }} data-header-offset={top} role="dialog" aria-modal="true" aria-label="Sign in to HOWDI" data-howdi-auth>
      <div className="hauth-layout">
        <section className="hauth-hero" aria-label="HOWDI ecosystem">
          <div className="hauth-hero-top">
            <div className="hauth-hero-copy">
              <p className="hauth-eyebrow">One account. Many possibilities.</p>
              <h1>People.<br />Opportunities.<br /><span className="g1">Skills. A kinder,</span><br /><span className="g2">brighter you.</span></h1>
              <p className="hauth-lede">Work, learn, shop, sell, move, pay and connect — all on HOWDI.</p>
              <form className="hauth-search" role="search" onSubmit={(e) => { e.preventDefault(); if (heroQuery.trim()) onSearch?.(heroQuery.trim()); }}>
                <HowdiIcon name="search" size={18} />
                <input value={heroQuery} onChange={(e) => setHeroQuery(e.target.value)} placeholder="Search people, products, services…" aria-label="Search HOWDI" />
                <button type="submit" aria-label="Search"><HowdiIcon name="chev" size={16} /></button>
              </form>
            </div>
            <div className="hauth-collage" aria-hidden="true">
              {COLLAGE.map(([k, t, s, ic, slot]) => (
                <div key={k} className={`hauth-tile t-${slot}`}><span className="art"><HowdiIcon name={ic} size={44} /></span><span className="chip"><i><HowdiIcon name={ic} size={14} /></i><b>{t}</b><small>{s}</small></span></div>
              ))}
            </div>
          </div>
          <nav className="hauth-pillars" aria-label="HOWDI pillars">
            {PILLARS.map(([k, t, s, ic, col]) => (
              <button key={k} type="button" onClick={() => onExplore?.(k)} style={{ "--c": col }}><i><HowdiIcon name={ic} size={20} /></i><b>{t}</b><small>{s}</small></button>
            ))}
          </nav>
          <ul className="hauth-trust">
            <li><HowdiIcon name="check" size={22} /><span><b>Trusted &amp; Secure</b><small>Your data stays safe</small></span></li>
            <li><HowdiIcon name="users" size={22} /><span><b>Real People, Real Opportunities</b><small>Local and global</small></span></li>
            <li><HowdiIcon name="heart" size={22} /><span><b>Support a Kinder, Brighter World</b><small>Skilled people. Stronger communities.</small></span></li>
          </ul>
        </section>
        <section className="hauth-card" aria-label="Sign in">
          {card}
          {shownNotice ? <p className="hauth-notice" role="status">{shownNotice}</p> : null}
        </section>
      </div>
    </div>
  );
}
