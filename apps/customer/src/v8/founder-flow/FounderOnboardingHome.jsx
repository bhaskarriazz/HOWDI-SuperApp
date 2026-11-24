import { useEffect, useMemo, useRef, useState } from "react";
import "./founder-onboarding-home.css";

export const FOUNDER_FLOW_SCREENS = Object.freeze(["splash", "welcome", "signup", "login", "pillars", "companion", "pass", "home"]);
export const HOWDI_PILLARS = Object.freeze(["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
const DESTINATIONS = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });
const UTILITIES = Object.freeze([["Search", "search", "⌕"], ["Ask HOWDI", "spark", "✦"], ["Location", "location", "⌖"], ["Notifications", "notifications", "♧"], ["Cart", "cart", "▣"], ["HPay", "hpay", "₹"], ["Profile", "profile", "●"]]);

const publicUser = (session) => {
  const value = session?.user || session?.publicUser || session || null;
  if (!value || typeof value !== "object") return null;
  return { name: String(value.name || value.full_name || "HOWDI member").slice(0, 80), public_username: String(value.public_username || value.username || "").replace(/^@/, "").slice(0, 30) };
};
const userMessage = error => error?.message || "HOWDI could not complete this step. Try again.";
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
const digitsOnly = value => String(value || "").replace(/\D/g, "");
const isPhone = value => { const digits = digitsOnly(value); return /^[+\d][\d\s()-]{7,}$/.test(String(value || "").trim()) && (digits.length === 10 || digits.length === 12 && digits.startsWith("91")); };

function HowdiMark({ size = 42 }) {
  return <span className="fhv-mark" style={{ width: size, height: size }} aria-hidden="true"><svg viewBox="0 0 48 48"><defs><linearGradient id="fhv-mark-blue" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#33b5f5"/><stop offset="1" stopColor="#0565b7"/></linearGradient></defs><rect width="48" height="48" rx="14" fill="url(#fhv-mark-blue)"/><path d="M14 10h7v12c5-3 9-7 12-12l5 3c-4 7-8 13-9 22h-7V25c-4 3-8 7-11 12l-5-3c4-7 7-15 8-24Z" fill="white"/></svg></span>;
}

export function FounderDesktopHeader({ onOpenNative = () => {}, user = null, theme = "light", onThemeChange, homeHref = "/" }) {
  return <header className="fhv-header" aria-label="HOWDI global utilities">
    <a className="fhv-brand" href={homeHref} onClick={event => { event.preventDefault(); onOpenNative("home"); }} aria-label="HOWDI Home"><HowdiMark size={34}/><b>howdi</b></a>
    <nav className="fhv-utilities" aria-label="Global utilities">
      {UTILITIES.map(([label, area, icon]) => area === "hpay"
        ? <span key={area} className="fhv-utility disabled" aria-disabled="true" title="HPay transactions are disabled"><i>{icon}</i><span>{label}</span></span>
        : <button key={area} className="fhv-utility" type="button" onClick={() => onOpenNative(area)} aria-label={label}><i aria-hidden="true">{icon}</i><span>{label}</span>{label === "Location" && <small>Khammam · pilot</small>}{label === "Profile" && user?.public_username && <em>@{user.public_username}</em>}</button>)}
      <button type="button" className="fhv-theme" onClick={() => onThemeChange?.(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? "☾" : "☼"}</button>
    </nav>
  </header>;
}

export function FounderPillarDock({ active = "Connect", onOpenNative = () => {} }) {
  return <nav className="fhv-dock" aria-label="HOWDI pillars">
    {HOWDI_PILLARS.map((label, index) => <button key={label} type="button" className={`${active === label ? "active" : ""} ${index === 2 ? "spark" : ""}`} onClick={() => onOpenNative(DESTINATIONS[label])} aria-current={active === label ? "page" : undefined}>
      <i aria-hidden="true">{["♧", "▣", "✦", "⌖", "▤", "⌂"][index]}</i><span>{label}</span>
    </button>)}
  </nav>;
}

function FlowBackdrop() { return <div className="fhv-landscape" aria-hidden="true"><i className="fhv-cloud cloud-one"/><i className="fhv-cloud cloud-two"/><i className="fhv-sun"/><i className="fhv-hill hill-back"/><i className="fhv-hill hill-front"/><i className="fhv-ground"/></div>; }
function Companion({ small = false, aura = "blue" }) { return <div className={`fhv-companion ${small ? "small" : ""} aura-${aura}`} role="img" aria-label="HOWDI companion"><i/><i/><b/></div>; }
function PillarButtons({ selected = HOWDI_PILLARS, onSelect, compact = false }) {
  const icons = { Connect: "♧", Shop: "▣", Spark: "✦", Move: "⌖", Work: "▤", Learn: "⌂" };
  return <div className={`fhv-pillar-grid ${compact ? "compact" : ""}`}>{HOWDI_PILLARS.map(label => <button key={label} type="button" aria-pressed={selected.includes(label)} onClick={() => onSelect?.(label)}><i aria-hidden="true">{icons[label]}</i><span>{label}</span>{!compact && <small>{label === "Connect" ? "Posts · Stories · Vibe" : label === "Shop" ? "Shop discovery" : label === "Spark" ? "Search and Ask HOWDI" : label === "Move" ? "Move services" : label === "Work" ? "Work and services" : "Courses and learning"}</small>}</button>)}</div>;
}

export default function FounderOnboardingHome({
  session = null,
  authClient = null,
  preferences = null,
  onSessionChange,
  onRequestSignOut,
  onOpenNative,
  onGuestExplore,
  onSavePreferences,
  onNavigate,
  initialScreen,
  initialTheme = "light",
}) {
  const user = publicUser(session);
  const [screen, setScreen] = useState(initialScreen || (user ? "home" : "splash"));
  const [theme, setTheme] = useState(initialTheme);
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [passwordShown, setPasswordShown] = useState(false);
  const [code, setCode] = useState("");
  const [otp, setOtp] = useState(null);
  const [signupToken, setSignupToken] = useState("");
  const [username, setUsername] = useState("");
  const [selected, setSelected] = useState(() => preferences?.selectedPillars?.filter(item => HOWDI_PILLARS.includes(item)) || HOWDI_PILLARS.slice(0, 3));
  const [aura, setAura] = useState(preferences?.aura || "blue");
  const [nickname, setNickname] = useState(preferences?.nickname || "Ask HOWDI");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const codeRef = useRef(null);
  const normalizedIdentifier = useMemo(() => identifier.trim(), [identifier]);

  useEffect(() => { if (initialScreen) setScreen(initialScreen); }, [initialScreen]);
  useEffect(() => { if (user && !initialScreen) setScreen("home"); }, [user?.public_username, user?.name, initialScreen]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (!authError) return;
    setError(authError === "google_oauth_unavailable"
      ? "Google sign-in is not configured on this HOWDI server. Use another sign-in method or try later."
      : "Google sign-in did not complete. Please try again or use another sign-in method.");
    params.delete("auth_error");
    const query = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, []);
  useEffect(() => { if (screen === "otp") codeRef.current?.focus(); }, [screen]);
  useEffect(() => { setSelected(preferences?.selectedPillars?.filter(item => HOWDI_PILLARS.includes(item)) || HOWDI_PILLARS.slice(0, 3)); setAura(preferences?.aura || "blue"); setNickname(preferences?.nickname || "Ask HOWDI"); }, [preferences]);

  const go = (next, replace = false) => {
    setHistory(previous => replace ? previous : [...previous, screen]);
    setScreen(next);
    onNavigate?.(next, { replace });
    if (next === "welcome") { try { localStorage.setItem("howdiFounderWelcomeSeen", "1"); } catch { /* welcome remains usable without storage */ } }
    setError(""); setNotice("");
  };
  const back = () => {
    const previous = history.at(-1) || (user ? "home" : "welcome");
    setHistory(items => items.slice(0, -1));
    setScreen(previous);
    onNavigate?.(previous);
    setError(""); setNotice("");
  };
  const invoke = async (action) => {
    if (busy) return null;
    if (!authClient || typeof action !== "function") { setError("Authentication is unavailable until HOWDI connects the approved account service."); return null; }
    setBusy(true); setError(""); setNotice("");
    try { return await action(); }
    catch (e) { setError(userMessage(e)); return null; }
    finally { setBusy(false); }
  };
  const establishSession = async (result, reason) => {
    if (!result?.token || !result?.user) { setError("HOWDI did not return a complete authenticated session. Please try again."); return false; }
    if (typeof onSessionChange !== "function") { setError("HOWDI could not hand this session to the shared account shell."); return false; }
    try {
      const accepted = await onSessionChange(result, reason);
      if (accepted === false || accepted?.ok === false) { setError(accepted?.message || "HOWDI could not establish this account session."); return false; }
    } catch (e) { setError(userMessage(e)); return false; }
    setPassword(""); setCode(""); setOtp(null);
    return true;
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    const result = await invoke(() => authClient?.login?.(normalizedIdentifier, password));
    if (result && await establishSession(result, "password-login")) go("home");
  };

  const startVerification = async (event, isSignup = screen === "signup") => {
    event?.preventDefault?.();
    const value = normalizedIdentifier;
    const phone = isPhone(value); const email = validEmail(value);
    if (!phone && !email) { setError("Enter a valid phone number or email address."); return; }
    if (isSignup && !name.trim()) { setError("Enter your name to create a HOWDI account."); return; }
    const result = await invoke(async () => {
      if (phone) {
        const capability = await authClient.phoneCapabilities?.();
        if (!capability?.available || capability.delivery !== "sms") throw new Error("Phone verification is unavailable because an approved SMS delivery service is not connected.");
        return isSignup ? await authClient.startSignup(value) : await authClient.phoneCode(value);
      }
      return await authClient.emailCode(value);
    });
    if (!result) return;
    const kind = phone ? isSignup ? "phone-signup" : "phone-login" : isSignup ? "email-signup" : "email-login";
    const nextSignupToken = kind === "phone-signup" ? String(result.signup_token || "") : "";
    if (kind === "phone-signup" && !nextSignupToken) { setError("HOWDI did not return a sign-up verification session."); return; }
    setSignupToken(nextSignupToken); setOtp({ kind, address: value, resendAt: Date.now() + (Number(result.resend_after_seconds) || 60) * 1000 }); go("otp");
  };

  const verifyCode = async (event) => {
    event.preventDefault();
    if (!/^\d{4}$/.test(code) || !otp) { setError("Enter the four-digit code sent by HOWDI."); return; }
    const result = await invoke(async () => {
      if (otp.kind === "phone-signup") {
        await authClient.verifySignup(signupToken, code);
        return await authClient.completeSignup(signupToken, name.trim(), password);
      }
      if (otp.kind === "email-signup") return await authClient.verifyEmail(otp.address, code, name.trim());
      if (otp.kind === "phone-login") return await authClient.verifyPhone(otp.address, code);
      return await authClient.verifyEmail(otp.address, code);
    });
    if (result && await establishSession(result, otp.kind.includes("signup") ? "verified-signup" : "verified-login")) go(otp.kind.includes("signup") ? "pillars" : "home");
  };

  const resendCode = async () => {
    if (!otp) return;
    const result = await invoke(async () => {
      if (otp.kind === "phone-signup") return authClient.resendSignup(signupToken);
      if (otp.kind === "email-signup" || otp.kind === "email-login") return authClient.emailCode(otp.address);
      const capability = await authClient.phoneCapabilities?.();
      if (!capability?.available || capability.delivery !== "sms") throw new Error("Phone verification cannot be resent because SMS is unavailable.");
      return authClient.phoneCode(otp.address);
    });
    if (result) setNotice("HOWDI accepted the verification resend request.");
  };

  const continuePillars = async () => {
    const clean = username.trim().replace(/^@/, "").toLowerCase();
    if (!user?.public_username && !/^[a-z0-9._]{3,30}$/.test(clean)) { setError("Choose a public @username with 3–30 letters, numbers, dots or underscores."); return; }
    if (!user?.public_username) {
      const result = await invoke(() => authClient?.setUsername?.(clean));
      if (!result) return;
      const returnedHandle = result?.public_username || result?.user?.public_username || result?.user?.username;
      if (!returnedHandle || String(returnedHandle).replace(/^@/, "").toLowerCase() !== clean) { setError("HOWDI did not confirm the requested public username."); return; }
    }
    go("companion");
  };
  const saveCompanion = async () => {
    if (typeof onSavePreferences !== "function") { setError("Account preference storage is unavailable; HOWDI has not saved these settings."); return; }
    const result = await invoke(() => onSavePreferences({ selectedPillars: selected, aura, nickname: nickname.trim().slice(0, 32) }));
    if (result?.ok === true) { setNotice("HOWDI confirmed your preferences."); go("pass"); }
    else if (result) setError(result.message || "HOWDI did not confirm the preference update.");
  };

  const native = area => { if (typeof onOpenNative === "function") onOpenNative(area); else setNotice("This HOWDI destination is not connected in this preview."); };
  const currentUser = user;
  const signIn = () => { setIdentifier(""); setPassword(""); go("login"); };
  const signUp = () => { setName(""); setIdentifier(""); setPassword(""); go("signup"); };
  const startGoogleSignIn = () => {
    if (typeof authClient?.googleUrl !== "function") { setError("Google sign-in is unavailable on this HOWDI server."); return; }
    try {
      const target = new URL(authClient.googleUrl(), window.location.href);
      if (!/^https?:$/.test(target.protocol)) throw new Error("HOWDI returned an invalid Google sign-in destination.");
      window.location.assign(target.href);
    }
    catch (e) { setError(userMessage(e)); }
  };
  const authScreen = ["signup", "login", "otp"].includes(screen);

  return <div className={`fhv-root ${theme}`} data-screen={screen}>
    <FlowBackdrop/>
    {screen === "home" && currentUser && <FounderDesktopHeader user={currentUser} theme={theme} onThemeChange={setTheme} onOpenNative={native}/>}
    {authScreen && <div className="fhv-auth-header"><button type="button" className="fhv-plain" onClick={back}>← Back</button><button type="button" className="fhv-theme-button" onClick={() => setTheme(value => value === "light" ? "dark" : "light")}>{theme === "light" ? "Dark theme" : "Light theme"}</button></div>}
    <main className={`fhv-content screen-${screen}`}>
      {screen === "splash" && <section className="fhv-entry-card">
        <div className="fhv-entry-logo"><HowdiMark size={104}/><h1>howdi</h1><p>ONE IDENTITY, MANY OPPORTUNITIES</p></div>
        <div className="fhv-entry-actions"><button className="fhv-primary" onClick={() => go("welcome")}>Enter World <span aria-hidden="true">→</span></button><button className="fhv-subtle" onClick={signIn}>Sign in to HOWDI</button></div>
      </section>}

      {screen === "welcome" && <section className="fhv-welcome-grid">
        <div className="fhv-welcome-copy"><span className="fhv-eyebrow">ONE IDENTITY · MANY OPPORTUNITIES</span><Companion/><h1>Welcome to HOWDI</h1><p>One account connects you to Connect, Shop, Spark, Move, Work and Learn.</p><div className="fhv-welcome-actions"><button className="fhv-primary" onClick={signUp}>Create your HOWDI account</button><button className="fhv-subtle" onClick={signIn}>Sign in to an existing account</button><button className="fhv-link" onClick={() => onGuestExplore?.()}>Explore public areas as a guest</button></div></div>
        <div className="fhv-reference-card"><span>YOUR HOWDI WORLDS</span><PillarButtons compact/><p>Private account features require sign-in.</p></div>
      </section>}

      {(screen === "signup" || screen === "login") && <section className="fhv-auth-grid">
        <aside className="fhv-auth-brand"><span className="fhv-eyebrow">HOWDI ACCOUNT</span><HowdiMark size={72}/><h1>{screen === "signup" ? "Create your account" : "Welcome back"}</h1><p>{screen === "signup" ? "Use a verified phone or email. HOWDI will confirm your account before you continue." : "Sign in using your verified phone, email or public @username."}</p><Companion small/></aside>
        <form className="fhv-auth-form" onSubmit={screen === "signup" ? event => startVerification(event, true) : submitPassword}>
          <h2>{screen === "signup" ? "Sign up" : "Sign in"}</h2>
          {screen === "signup" && <label>Your name<input autoComplete="name" value={name} onChange={event => setName(event.target.value)} required maxLength={80}/></label>}
          <label>{screen === "signup" ? "Phone number or email" : "Phone, email or @username"}<input autoComplete="username" value={identifier} onChange={event => setIdentifier(event.target.value)} required maxLength={254} placeholder={screen === "signup" ? "+91… or name@example.com" : "@username or phone/email"}/></label>
          {screen === "login" && <label>Password <span className="fhv-password"><input type={passwordShown ? "text" : "password"} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={256}/><button type="button" onClick={() => setPasswordShown(value => !value)}>{passwordShown ? "Hide" : "Show"}</button></span></label>}
          {screen === "signup" && <label>Password <input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} minLength={8} placeholder="Optional if HOWDI supports passwordless sign-up"/></label>}
          {error && <p className="fhv-message error" role="alert">{error}</p>}{notice && <p className="fhv-message" role="status">{notice}</p>}
          <button className="fhv-primary" type="submit" disabled={busy || !authClient}>{busy ? "Contacting HOWDI…" : screen === "signup" ? "Continue to verification" : "Sign in with password"}</button>
          {screen === "login" && <button className="fhv-subtle" type="button" disabled={busy || !authClient} onClick={event => startVerification(event, false)}>Use a verification code</button>}
          {screen === "login" && <button className="fhv-subtle" type="button" disabled={busy || typeof authClient?.passkeyLogin !== "function"} onClick={async () => { const result = await invoke(() => authClient?.passkeyLogin?.()); if (result && await establishSession(result, "passkey-login")) go("home"); }}>Sign in with a device passkey</button>}
          {screen === "login" && typeof authClient?.googleUrl === "function" && <button className="fhv-subtle" type="button" disabled={busy} onClick={startGoogleSignIn}>Continue with Google</button>}
          {screen === "login" && <small className="fhv-auth-note">Google sign-in uses the verified HOWDI server flow.</small>}
          <div className="fhv-auth-switch">{screen === "signup" ? <>Already have an account? <button type="button" onClick={signIn}>Sign in</button></> : <>New to HOWDI? <button type="button" onClick={signUp}>Create account</button></>}</div>
        </form>
      </section>}

      {screen === "otp" && <section className="fhv-otp-card"><span className="fhv-eyebrow">ACCOUNT VERIFICATION</span><h1>Enter the code from HOWDI</h1><p>Check {otp?.address}. HOWDI will verify this code before granting account access.</p><form onSubmit={verifyCode}><label>Four-digit code<input ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} onChange={event => setCode(digitsOnly(event.target.value).slice(0, 4))}/></label><button className="fhv-primary" type="submit" disabled={busy || code.length !== 4}>{busy ? "Verifying…" : "Verify and continue"}</button></form><button className="fhv-subtle" type="button" disabled={busy} onClick={() => void resendCode()}>Resend code</button><button className="fhv-link" type="button" onClick={() => { setOtp(null); setSignupToken(""); setCode(""); go(screen === "otp" && otp?.kind.includes("signup") ? "signup" : "login"); }}>Change phone or email</button>{error && <p className="fhv-message error" role="alert">{error}</p>}{notice && <p className="fhv-message" role="status">{notice}</p>}</section>}

      {screen === "pillars" && currentUser && <section className="fhv-onboarding-card"><span className="fhv-step">01 · HOWDI SETUP</span><h1>Choose your HOWDI worlds</h1><p>Select what you want prioritized. Every pillar remains available.</p><PillarButtons selected={selected} onSelect={label => setSelected(value => value.includes(label) ? value.filter(item => item !== label) : [...value, label])}/><label className="fhv-handle-input">Public @username<input autoComplete="username" value={username || currentUser.public_username || ""} onChange={event => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, "").slice(0, 31))} placeholder="yourname" disabled={Boolean(currentUser.public_username)}/></label>{error && <p className="fhv-message error" role="alert">{error}</p>}<button className="fhv-primary" type="button" disabled={busy} onClick={() => void continuePillars()}>{busy ? "Saving…" : "Continue"}</button></section>}

      {screen === "companion" && currentUser && <section className="fhv-onboarding-card fhv-companion-card"><span className="fhv-step">02 · YOUR COMPANION</span><Companion aura={aura}/><h1>Meet Ask HOWDI</h1><p>Choose an aura and name for your HOWDI companion.</p><div className="fhv-aura-choices" aria-label="Companion aura">{[["blue", "Ocean blue"], ["mint", "Mint"], ["violet", "Violet"], ["amber", "Amber"]].map(([key,label]) => <button key={key} type="button" aria-pressed={aura === key} className={`aura-${key}`} onClick={() => setAura(key)}>{label}</button>)}</div><label>Companion name<input maxLength={32} value={nickname} onChange={event => setNickname(event.target.value)}/></label>{error && <p className="fhv-message error" role="alert">{error}</p>}<button className="fhv-primary" type="button" disabled={busy} onClick={() => void saveCompanion()}>{busy ? "Saving preferences…" : "Save and continue"}</button></section>}

      {screen === "pass" && currentUser && <section className="fhv-pass-card"><span className="fhv-step">03 · YOUR ACCOUNT</span><HowdiMark size={62}/><h1>Your HOWDI account</h1><p>Continue across HOWDI with your verified account. HPay transactions remain disabled.</p><div className="fhv-pass-identity"><b>{currentUser.name}</b>{currentUser.public_username && <span>@{currentUser.public_username}</span>}</div><PillarButtons compact/><button className="fhv-primary" onClick={() => go("home")}>Continue to Home</button></section>}

      {screen === "home" && currentUser && <div className="fhv-home">
        <section className="fhv-home-welcome"><div><span className="fhv-eyebrow">YOUR HOWDI</span><h1>Welcome, {currentUser.name.split(/\s+/)[0]}</h1><p>Your existing HOWDI areas are ready where their account and service contracts are available.</p></div><Companion small aura={aura}/></section>
        <div className="fhv-home-body"><section className="fhv-home-pillars"><header><div><span className="fhv-eyebrow">ALL SIX PILLARS</span><h2>Open a HOWDI area</h2></div><button type="button" className="fhv-link" onClick={() => native("profile")}>My Profile</button></header><div className="fhv-home-grid">{HOWDI_PILLARS.map(label => <article key={label}><div className={`fhv-pillar-icon icon-${label.toLowerCase()}`}>{label === "Spark" ? "✦" : label === "Shop" ? "▣" : label === "Move" ? "⌖" : label === "Work" ? "▤" : label === "Learn" ? "⌂" : "♧"}</div><h3>{label}</h3><p>{label === "Connect" ? "Posts, Stories, Vibe and messages" : label === "Shop" ? "Shop discovery and your cart" : label === "Spark" ? "Search and Ask HOWDI" : label === "Move" ? "Move services" : label === "Work" ? "Work and service discovery" : "Courses and learning"}</p><button type="button" onClick={() => native(DESTINATIONS[label])}>Open {label} <span aria-hidden="true">→</span></button></article>)}</div></section>
          <aside className="fhv-home-side"><span className="fhv-eyebrow">MY HOWDI</span><h2>Account</h2><p>{currentUser.public_username ? `@${currentUser.public_username}` : "Public username not set"}</p><p>Companion: {nickname || "Ask HOWDI"}</p><button type="button" onClick={() => go("pillars")}>Edit setup preferences</button><button type="button" className="fhv-logout" onClick={() => onRequestSignOut?.()}>Sign out</button></aside></div>
        <FounderPillarDock active="Connect" onOpenNative={native}/>
      </div>}
    </main>
    {notice && !["home", "otp"].includes(screen) && <div className="fhv-toast" role="status">{notice}</div>}
  </div>;
}
