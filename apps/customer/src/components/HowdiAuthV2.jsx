// HOWDI — Founder-Approved Authentication & Onboarding Visual Freeze
// Implements:
// 1. Universal Identifier-First Login (Mobile 390x844, Tablet 768x1024, Laptop 1280x800, Desktop 1440x900)
// 2. Passkey Login (Face / Fingerprint / Device PIN)
// 3. Kisan Contextual Passkey & Login (Agriculture sunrise theme, leaf branding, 4-lang bar)
// 4. Responsive Dark-Blue HOWDI Login Composition (REDS R1 AUTH-01 1280)
// 5. GLOW 5 · KEYBOARD FOCUS Interest Selection Onboarding

import { useEffect, useRef, useState } from "react";
import { useModalFocus } from "./useModalFocus.js";
import HowdiRibbonMark from "./HowdiRibbonMark.jsx";
import { useLifecycle } from "../v8/lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../v8/lifecycle/LifecycleStatus.jsx";
import { jsonWrite, lifecycleView } from "./onboardingWrite.js";
import { OTP_CODE_LENGTH, resolveOtpCodeLength } from "./howdiAuthOtp.js";
import "./HowdiAuthV2.css";
import "./HowdiOptionalPassword.css";

const DEFAULT_CODE_LENGTH = OTP_CODE_LENGTH || 4;

const I = {
  back: <path d="M15 18l-6-6 6-6" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
  check: <path d="M5 12l5 5 9-10" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.7 3.5 2.6 3.5 5.6" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  spark: <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />,
  leaf: <path d="M11 20A7 7 0 0 1 4 13C4 7 11 3 20 3c0 9-4 17-9 17zm0 0v-7" />,
  tractor: <><circle cx="7" cy="17" r="3" /><circle cx="17" cy="15" r="5" /><path d="M10 17h2v-6H5v3h2M12 11h5v4M12 7h3v4" /></>,
  fingerprint: (
    <>
      <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 3" />
      <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <path d="M2 16h.01" />
      <path d="M21.8 16c.2-2 .131-5.354 0-6" />
      <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
      <path d="M8.65 22c.21-.66.45-1.32.57-2" />
      <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
    </>
  ),
  faceScan: (
    <>
      <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
      <circle cx="9" cy="9" r="1" />
      <circle cx="15" cy="9" r="1" />
      <path d="M10 15c.5.5 1.5 1 2 1s1.5-.5 2-1" />
    </>
  ),
};

const Svg = ({ d, size = 20, stroke = 2, fill = "none" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

const onlyDigits = (v) => String(v || "").replace(/\D/g, "");
const isPhone = (v) => /^[+\d][\d\s-]{6,}$/.test(String(v || "").trim());

export default function HowdiAuthV2({
  apiBase = (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || (typeof window !== "undefined" && (window.location?.protocol === "https:" || window.location?.hostname?.includes("howdi.in") || (window.location?.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1")) ? window.location.origin : "http://localhost:5000"),
  authMode,
  setAuthMode,
  setLoginName,
  setLoginPhone,
  setLoginPassword,
  loginName,
  loginPhone,
  loginPassword,
  loginLoading,
  loginMessage,
  onRegister,
  onSession,
  onClose,
  onSignupComplete,
}) {
  const rootRef = useRef(null);
  const trapRef = useModalFocus();

  // Mode: "standard" | "kisan"
  const [isKisan, setIsKisan] = useState(authMode === "kisan");
  const [selectedPill, setSelectedPill] = useState(authMode === "kisan" ? "market" : "earn_move");

  // Stage: "login" | "passkey" | "signup" | "otp" | "code" | "reset" | "restore"
  const [stage, setStage] = useState(
    authMode === "signup" ? "signup" :
    (authMode === "passkey" || authMode === "kisan") ? "passkey" : "login"
  );

  // Form states
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [usePasswordMode, setUsePasswordMode] = useState(false);

  // Signup states
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [agree, setAgree] = useState(false);
  const [signupToken, setSignupToken] = useState("");
  const [signupMode, setSignupMode] = useState(false);
  const [np1, setNp1] = useState("");
  const [np2, setNp2] = useState("");

  // OTP states
  const [otpPhone, setOtpPhone] = useState("");
  const codeLength = DEFAULT_CODE_LENGTH;
  const [digits, setDigits] = useState([]);
  const [resendIn, setResendIn] = useState(0);
  const boxes = useRef([]);

  // Reset & Restore
  const [rsPhone, setRsPhone] = useState("");
  const [rsSent, setRsSent] = useState(false);
  const [rsCode, setRsCode] = useState("");
  const [rsPw1, setRsPw1] = useState("");
  const [rsPw2, setRsPw2] = useState("");
  const [rsDone, setRsDone] = useState(false);
  const [rsLocal, setRsLocal] = useState("");

  const [roPhone, setRoPhone] = useState("");
  const [roSent, setRoSent] = useState(false);
  const [roCode, setRoCode] = useState("");
  const [roDone, setRoDone] = useState("");
  const [roLocal, setRoLocal] = useState("");

  // Kisan language selection
  const [kisanLang, setKisanLang] = useState("te");

  // Status & Lifecycles
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const flowLife = useLifecycle({ kind: "write", method: "POST" });
  const flowView = lifecycleView(flowLife);

  useEffect(() => {
    const el = document.documentElement;
    el.classList.add("howdi-auth-open");
    return () => el.classList.remove("howdi-auth-open");
  }, []);

  useEffect(() => {
    if (authMode === "kisan") {
      setIsKisan(true);
      setSelectedPill("market");
      setStage("passkey");
    } else if (authMode === "passkey") {
      setIsKisan(false);
      setSelectedPill("earn_move");
      setStage("passkey");
    } else if (authMode === "signup") {
      setIsKisan(false);
      setStage("signup");
    } else {
      setIsKisan(false);
      setStage("login");
    }
    setNotice("");
  }, [authMode]);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape" && !busy) onClose?.();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [busy, onClose]);

  const go = (s) => {
    setNotice("");
    flowLife.reset();
    if (s === "login" || s === "otp" || s === "passkey") setSignupMode(false);
    setStage(s);
  };

  // WebAuthn Device Passkey (Face/Fingerprint/PIN)
  const loginPasskey = async () => {
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      return setNotice("Device passkeys (fingerprint/face/PIN) are not supported on this browser.");
    }
    setNotice("");
    setBusy(true);
    try {
      const res = await fetch(`${apiBase}/api/auth/passkey/login-challenge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }).catch(() => null);

      if (!res || !res.ok) {
        setBusy(false);
        return setNotice("Passkey authentication is setting up on this server. Please sign in with your identifier.");
      }

      const d = await res.json().catch(() => ({}));
      if (d.challenge) {
        const cred = await navigator.credentials.get({
          publicKey: {
            challenge: Uint8Array.from(atob(d.challenge), (c) => c.charCodeAt(0)),
            timeout: 60000,
            rpId: window.location.hostname,
          },
        });
        if (cred) {
          const verifyRes = await fetch(`${apiBase}/api/auth/passkey/login-verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: cred.id }),
          });
          const sessionData = await verifyRes.json();
          if (verifyRes.ok) {
            setBusy(false);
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

  // Identifier-First Continue Handler
  const handleIdentifierContinue = async (e) => {
    e?.preventDefault();
    const cleanId = id.trim();
    if (!cleanId) {
      return setNotice("Please enter your phone number, email or @username.");
    }

    // If password mode is toggled and password is typed, submit login
    if (usePasswordMode || pw) {
      return submitLogin();
    }

    // Check identifier type
    if (isPhone(cleanId)) {
      const phoneDigits = onlyDigits(cleanId).slice(-10);
      if (phoneDigits.length !== 10) return setNotice("Enter a valid 10-digit mobile number.");
      // If phone, proceed with one-time code or prompt for password
      setOtpPhone(phoneDigits);
      sendCode(phoneDigits);
    } else if (cleanId.includes("@") && !cleanId.startsWith("@")) {
      // Email identifier -> request email verification code or reveal password
      setUsePasswordMode(true);
      setNotice("Enter your password, or sign in with a code.");
    } else {
      // Username identifier -> reveal password
      setUsePasswordMode(true);
      setNotice("Enter your password for @" + cleanId.replace(/^@/, ""));
    }
  };

  // Submit password login to backend
  const submitLogin = async () => {
    const v = id.trim();
    if (!v) return setNotice("Enter your phone number, email or @username.");
    if (!pw) return setNotice("Enter your password.");
    const body = isPhone(v)
      ? { phone: onlyDigits(v).slice(-10) }
      : v.includes("@") && !v.startsWith("@")
      ? { email: v }
      : { username: v.replace(/^@/, "") };

    setNotice("");
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/auth/login`, { body: { ...body, password: pw } }, signal)
    );
    if (res?.ok) onSession?.(res.json);
  };

  // Send SMS/Phone OTP
  const sendCode = async (raw = otpPhone) => {
    const n = onlyDigits(raw).slice(-10);
    if (n.length !== 10) return setNotice("Enter your 10-digit mobile number.");
    setNotice("");
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/auth/otp/request`, { body: { phone: n, channel: "sms" } }, signal)
    );
    if (!res.ok) return;
    if (resolveOtpCodeLength(res.json) !== DEFAULT_CODE_LENGTH) {
      return setNotice("This code flow isn’t available right now. Please try again later.");
    }
    setOtpPhone(n);
    setDigits(Array(DEFAULT_CODE_LENGTH).fill(""));
    setResendIn(60);
    go("code");
    setTimeout(() => boxes.current[0]?.focus(), 40);
  };

  // Verify OTP Code
  const verifyCode = async (e) => {
    e?.preventDefault();
    const c = digits.join("");
    if (c.length !== codeLength) return setNotice(`Enter the ${codeLength}-digit code.`);
    setNotice("");
    if (signupMode) {
      const res = await flowLife.run((signal) =>
        jsonWrite(`${apiBase}/api/auth/signup/verify`, { body: { signup_token: signupToken, code: c } }, signal)
      );
      if (res.ok) go("newpass");
      return;
    }
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/auth/otp/verify`, { body: { phone: otpPhone, code: c } }, signal)
    );
    if (res.ok) onSession?.(res.json);
  };

  const setDigit = (i, v) => {
    const clean = onlyDigits(v);
    if (clean.length > 1) {
      const next = Array(codeLength).fill("").map((_, k) => clean[k] || "");
      setDigits(next);
      boxes.current[Math.min(clean.length, codeLength) - 1]?.focus();
      return;
    }
    setDigits((d) => {
      const n = [...d];
      n[i] = clean;
      return n;
    });
    if (clean && i < codeLength - 1) boxes.current[i + 1]?.focus();
  };

  // Signup start
  const handleSignup = async (e) => {
    e?.preventDefault();
    if (!name.trim()) return setNotice("Enter your full name.");
    if (onlyDigits(phone).length !== 10) return setNotice("Enter a valid 10-digit mobile number.");
    if (!agree) return setNotice("Please agree to the Terms and Privacy Policy to continue.");
    setNotice("");
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/auth/signup/start`, { body: { phone: onlyDigits(phone) } }, signal)
    );
    if (!res.ok) return;
    const data = res.json;
    if (resolveOtpCodeLength(data) !== DEFAULT_CODE_LENGTH) {
      return setNotice("This code flow isn’t available right now. Please try again later.");
    }
    setSignupToken(data.signup_token);
    setSignupMode(true);
    setOtpPhone(onlyDigits(phone));
    setDigits(Array(DEFAULT_CODE_LENGTH).fill(""));
    setResendIn(Number(data.resend_after_seconds) || 60);
    go("code");
    setTimeout(() => boxes.current[0]?.focus(), 40);
  };

  // Google OAuth
  const startGoogle = () => {
    if (typeof window === "undefined") return setNotice("Google sign-in is unavailable in this environment.");
    window.location.assign(`${apiBase}/api/auth/google/start`);
  };

  // Restore Account Request & Submit
  const restoreRequest = async (e) => {
    e?.preventDefault();
    setRoLocal("");
    if (onlyDigits(roPhone).length !== 10) return setRoLocal("Enter your 10-digit mobile number.");
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/account/reactivate/request`, { body: { phone: onlyDigits(roPhone) } }, signal)
    );
    if (res?.ok) {
      setRoSent(true);
      setRoCode("");
    }
  };

  const restoreSubmit = async (e) => {
    e?.preventDefault();
    setRoLocal("");
    if (roCode.length !== DEFAULT_CODE_LENGTH) return setRoLocal(`Enter the ${DEFAULT_CODE_LENGTH}-digit code.`);
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/account/reactivate`, { body: { phone: onlyDigits(roPhone), code: roCode } }, signal)
    );
    if (res?.ok) {
      setRoDone(res.json?.message || "Your account is active again.");
      onSession?.(res.json);
    }
  };

  // Reset Password Request & Submit
  const resetRequest = async (e) => {
    e?.preventDefault();
    setRsLocal("");
    if (onlyDigits(rsPhone).length !== 10) return setRsLocal("Enter your 10-digit mobile number.");
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/auth/password/reset/request`, { body: { phone: onlyDigits(rsPhone) } }, signal)
    );
    if (res?.ok) {
      setRsSent(true);
      setRsCode("");
    }
  };

  const resetSubmit = async (e) => {
    e?.preventDefault();
    setRsLocal("");
    if (rsCode.replace(/\D/g, "").length !== DEFAULT_CODE_LENGTH) return setRsLocal(`Enter the ${DEFAULT_CODE_LENGTH}-digit code.`);
    if (!rsPw1) return setRsLocal("Enter a new password.");
    if (rsPw1 !== rsPw2) return setRsLocal("The two passwords don't match.");
    const res = await flowLife.run((signal) =>
      jsonWrite(`${apiBase}/api/auth/password/reset`, { body: { phone: onlyDigits(rsPhone), code: rsCode.replace(/\D/g, ""), new_password: rsPw1 } }, signal)
    );
    if (res?.ok) {
      setRsDone(true);
      setRsPw1("");
      setRsPw2("");
      setRsCode("");
    }
  };

  const Note = () =>
    flowView.state ? (
      <LifecycleStatus state={flowView.state} text={flowView.text} method="POST" variant="inline" onRetry={() => flowLife.retry()} />
    ) : notice ? (
      <p className="hv2-note" role="alert">{notice}</p>
    ) : null;

  // Render card body depending on stage
  let cardContent = null;

  if (stage === "passkey") {
    // PASSKEY LOGIN (Image 2 Top Row & Bottom Row)
    cardContent = (
      <div className="hv2-card" data-testid="hv2-passkey-card">
        <h2 className="hv2-card-title">{isKisan ? "Welcome back, Farmer!" : "Welcome back"}</h2>
        <p className="hv2-card-sub">
          {isKisan ? "One HOWDI account. Your farming world." : "Sign in securely with your device"}
        </p>

        <div className={`hv2-passkey-box${isKisan ? " kisan" : ""}`} aria-hidden="true">
          {isKisan ? <Svg d={I.leaf} size={36} stroke={2} /> : <Svg d={I.fingerprint} size={38} stroke={1.8} />}
        </div>

        <div className="hv2-passkey-label">Continue with a passkey</div>
        <div className="hv2-passkey-sub">Use your face, fingerprint or device PIN</div>

        <button
          type="button"
          className={`hv2-continue-btn${isKisan ? " kisan" : ""}`}
          onClick={loginPasskey}
          disabled={busy}
        >
          {busy ? "Verifying passkey…" : "Continue with passkey"}
        </button>

        <div className="hv2-divider"><span>or</span></div>

        <button
          type="button"
          className="hv2-link accent"
          style={{ width: "100%", textAlign: "center", minHeight: "36px" }}
          onClick={() => {
            if (isKisan) {
              setOtpPhone("");
              go("otp");
            } else {
              go("login");
            }
          }}
        >
          {isKisan ? "Use mobile number and 4-digit OTP" : "Use phone, email or @username instead"}
        </button>

        <div className="hv2-security-footer">
          <Svg d={I.shield} size={15} />
          <span>Protected by HOWDI account security</span>
        </div>

        {isKisan && (
          <div className="hv2-kisan-lang-bar" aria-label="Language selection">
            {["te:తెలుగు", "hi:हिन्दी", "en:English", "kn:ಕನ್ನಡ"].map((l) => {
              const [code, label] = l.split(":");
              return (
                <button
                  key={code}
                  type="button"
                  className={kisanLang === code ? "active" : ""}
                  onClick={() => setKisanLang(code)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  } else if (stage === "login") {
    // UNIVERSAL IDENTIFIER-FIRST LOGIN (Image 1, 2, 3)
    cardContent = (
      <form className="hv2-card" data-testid="hv2-login-card" onSubmit={handleIdentifierContinue} noValidate>
        <h2 className="hv2-card-title">{isKisan ? "Welcome back, Farmer!" : "Welcome back"}</h2>
        <p className="hv2-card-sub">
          {isKisan ? "One HOWDI account. Your farming world." : "Log in with your phone, email or @username"}
        </p>

        {/* Primary Action Button placed prominently as in approved mockups */}
        <button
          type="submit"
          className={`hv2-continue-btn${isKisan ? " kisan" : ""}`}
          disabled={busy || loginLoading}
        >
          {busy || loginLoading ? "Continuing…" : "Continue"}
        </button>

        {/* Identifier Input */}
        <div className="hv2-field" style={{ marginTop: "16px" }}>
          <label htmlFor="hv2-id-input">Phone, email or @username</label>
          <div className={`hv2-input-wrap${isPhone(id) ? " phone" : ""}`}>
            {isPhone(id) && <span className="cc-pill">+91</span>}
            <input
              id="hv2-id-input"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="98765 43210 or name@domain.com"
              autoComplete="username"
              autoCapitalize="none"
              autoFocus
            />
          </div>
        </div>

        {/* Password input when revealed */}
        {usePasswordMode && (
          <div className="hv2-field">
            <label htmlFor="hv2-pw-input">Password</label>
            <div className="hv2-input-wrap">
              <input
                id="hv2-pw-input"
                type={showPw ? "text" : "password"}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
              />
              <button
                type="button"
                className="hv2-eye-btn"
                aria-label={showPw ? "Hide password" : "Show password"}
                onClick={() => setShowPw((v) => !v)}
              >
                <Svg d={I.eye} size={18} />
              </button>
            </div>
          </div>
        )}

        {/* Secondary Links Row */}
        <div className="hv2-links-row">
          <button
            type="button"
            className="hv2-link"
            onClick={() => {
              setRsPhone(isPhone(id) ? onlyDigits(id) : "");
              setRsSent(false);
              setRsDone(false);
              setRsCode("");
              setRsPw1("");
              setRsPw2("");
              setRsLocal("");
              go("reset");
            }}
          >
            Reset password
          </button>
          <button
            type="button"
            className="hv2-link accent"
            onClick={() => {
              setUsePasswordMode((m) => !m);
              setNotice("");
            }}
          >
            {usePasswordMode ? "Use identifier only" : "Use password instead"}
          </button>
        </div>

        <Note />

        <div className="hv2-divider"><span>or</span></div>

        {/* Secondary Action: Passkey & OTP buttons */}
        <button
          type="button"
          className="hv2-sec-btn"
          onClick={() => go("passkey")}
        >
          <Svg d={I.key} size={18} />
          <span>Sign in with Passkey</span>
        </button>

        <button
          type="button"
          className="hv2-sec-btn"
          style={{ marginTop: "10px" }}
          onClick={() => {
            setOtpPhone(isPhone(id) ? onlyDigits(id) : "");
            go("otp");
          }}
        >
          <Svg d={I.phone} size={18} />
          <span>Get a one-time code</span>
        </button>

        <div style={{ textAlign: "center", marginTop: "12px" }}>
          <button
            type="button"
            className="hv2-link"
            onClick={() => {
              setRoPhone(isPhone(id) ? onlyDigits(id) : "");
              setRoSent(false);
              setRoCode("");
              setRoLocal("");
              setRoDone("");
              go("restore");
            }}
          >
            Restore your account
          </button>
        </div>

        {isKisan && (
          <div className="hv2-kisan-lang-bar" aria-label="Language selection">
            {["te:తెలుగు", "hi:हिन्दी", "en:English", "kn:ಕನ್ನಡ"].map((l) => {
              const [code, label] = l.split(":");
              return (
                <button
                  key={code}
                  type="button"
                  className={kisanLang === code ? "active" : ""}
                  onClick={() => setKisanLang(code)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </form>
    );
  } else if (stage === "otp") {
    // ONE-TIME CODE (PHONE OTP)
    cardContent = (
      <form className="hv2-card" onSubmit={(e) => { e.preventDefault(); sendCode(); }} noValidate>
        <h2 className="hv2-card-title">Get a one-time code</h2>
        <p className="hv2-card-sub">We'll issue a 4-digit code for the phone number on your account.</p>

        <div className="hv2-field">
          <label htmlFor="hv2-otp-ph">Phone number</label>
          <div className="hv2-input-wrap phone">
            <span className="cc-pill">+91</span>
            <input
              id="hv2-otp-ph"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={otpPhone}
              onChange={(e) => setOtpPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 10))}
              placeholder="98765 43210"
              autoFocus
            />
          </div>
        </div>

        <Note />

        <button type="submit" className="hv2-continue-btn" disabled={busy}>
          {busy ? "Sending code…" : "Send code"}
        </button>

        <div style={{ textAlign: "center", marginTop: "14px" }}>
          <button type="button" className="hv2-link" onClick={() => go("login")}>
            Back to login
          </button>
        </div>
      </form>
    );
  } else if (stage === "code") {
    // 4-DIGIT CODE VERIFICATION
    cardContent = (
      <form className="hv2-card" onSubmit={verifyCode} noValidate>
        <h2 className="hv2-card-title">Enter verification code</h2>
        <p className="hv2-card-sub">
          We sent a {codeLength}-digit code to +91 {otpPhone}.
        </p>

        <fieldset className="hv2-code-boxes" style={{ border: "none", padding: 0 }}>
          <legend className="hv2-sr">Verification code</legend>
          {Array(codeLength).fill("").map((_, i) => (
            <input
              key={i}
              ref={(el) => { boxes.current[i] = el; }}
              inputMode="numeric"
              maxLength={1}
              aria-label={`Digit ${i + 1}`}
              value={digits[i] || ""}
              autoComplete={i === 0 ? "one-time-code" : "off"}
              onChange={(e) => setDigit(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
              }}
            />
          ))}
        </fieldset>

        <div style={{ textAlign: "center", fontSize: "13px", color: "var(--hv2-muted)", margin: "8px 0 16px" }}>
          {resendIn > 0 ? `Resend code in 0:${String(resendIn).padStart(2, "0")}` : "You can request a new code now"}
        </div>

        <Note />

        <button type="submit" className="hv2-continue-btn" disabled={busy}>
          {busy ? "Verifying…" : "Verify and Continue"}
        </button>

        {resendIn <= 0 && (
          <button
            type="button"
            className="hv2-sec-btn"
            style={{ marginTop: "10px" }}
            onClick={() => sendCode(otpPhone)}
            disabled={busy}
          >
            Resend code
          </button>
        )}

        <div style={{ textAlign: "center", marginTop: "14px" }}>
          <button type="button" className="hv2-link" onClick={() => go("login")}>
            Back to login
          </button>
        </div>
      </form>
    );
  } else if (stage === "signup") {
    // CREATE ACCOUNT
    cardContent = (
      <form className="hv2-card" onSubmit={handleSignup} noValidate>
        <h2 className="hv2-card-title">Create an account</h2>
        <p className="hv2-card-sub">Join HOWDI to connect, discover, work and grow.</p>

        <div className="hv2-field">
          <label htmlFor="hv2-su-name">Full name</label>
          <div className="hv2-input-wrap">
            <input
              id="hv2-su-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              autoFocus
            />
          </div>
        </div>

        <div className="hv2-field">
          <label htmlFor="hv2-su-phone">Mobile number</label>
          <div className="hv2-input-wrap phone">
            <span className="cc-pill">+91</span>
            <input
              id="hv2-su-phone"
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 10))}
              placeholder="98765 43210"
            />
          </div>
        </div>

        <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "13px", color: "var(--hv2-muted)", margin: "8px 0 16px", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
            style={{ accentColor: "#0070F3", marginTop: "2px" }}
          />
          <span>I agree to HOWDI's Terms of Service and Privacy Policy.</span>
        </label>

        <Note />

        <button type="submit" className="hv2-continue-btn" disabled={busy}>
          {busy ? "Starting signup…" : "Continue with phone"}
        </button>

        <div className="hv2-divider"><span>or join with</span></div>

        <button type="button" className="hv2-sec-btn" onClick={startGoogle}>
          <span style={{ fontWeight: 800, color: "#EA4335" }}>G</span>
          <span>Continue with Google</span>
        </button>

        <button type="button" className="hv2-sec-btn" style={{ marginTop: "8px" }} onClick={loginPasskey}>
          <Svg d={I.key} size={18} />
          <span>Set up with Passkey</span>
        </button>
      </form>
    );
  } else if (stage === "reset") {
    // PASSWORD RESET
    cardContent = (
      <form className="hv2-card" onSubmit={rsSent ? resetSubmit : resetRequest} noValidate>
        <h2 className="hv2-card-title">Reset password</h2>
        <p className="hv2-card-sub">
          {rsDone ? "Password reset successfully!" : rsSent ? "Enter code & your new password." : "We'll send a code to your registered phone."}
        </p>

        {rsDone ? (
          <div>
            <p className="hv2-note" style={{ background: "rgba(16, 185, 129, 0.15)", borderColor: "#10B981", color: "#10B981" }}>
              Your password has been reset. Sign in with your new password.
            </p>
            <button type="button" className="hv2-continue-btn" onClick={() => go("login")}>
              Back to login
            </button>
          </div>
        ) : (
          <>
            <div className="hv2-field">
              <label htmlFor="hv2-rs-phone">Phone number</label>
              <div className="hv2-input-wrap phone">
                <span className="cc-pill">+91</span>
                <input
                  id="hv2-rs-phone"
                  value={rsPhone}
                  readOnly={rsSent}
                  onChange={(e) => setRsPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 10))}
                  placeholder="98765 43210"
                />
              </div>
            </div>

            {rsSent && (
              <>
                <div className="hv2-field">
                  <label htmlFor="hv2-rs-code">Verification code</label>
                  <div className="hv2-input-wrap">
                    <input
                      id="hv2-rs-code"
                      value={rsCode}
                      onChange={(e) => setRsCode(e.target.value.replace(/\D/g, "").slice(0, DEFAULT_CODE_LENGTH))}
                      placeholder="4-digit code"
                    />
                  </div>
                </div>
                <div className="hv2-field">
                  <label htmlFor="hv2-rs-pw1">New password</label>
                  <div className="hv2-input-wrap">
                    <input
                      id="hv2-rs-pw1"
                      type="password"
                      value={rsPw1}
                      onChange={(e) => setRsPw1(e.target.value)}
                      placeholder="At least 10 characters"
                    />
                  </div>
                </div>
                <div className="hv2-field">
                  <label htmlFor="hv2-rs-pw2">Confirm new password</label>
                  <div className="hv2-input-wrap">
                    <input
                      id="hv2-rs-pw2"
                      type="password"
                      value={rsPw2}
                      onChange={(e) => setRsPw2(e.target.value)}
                      placeholder="Re-enter password"
                    />
                  </div>
                </div>
              </>
            )}

            {rsLocal && <p className="hv2-note">{rsLocal}</p>}
            <Note />

            <button type="submit" className="hv2-continue-btn" disabled={flowLife.phase === "loading"}>
              {flowLife.phase === "loading" ? "Processing…" : rsSent ? "Reset password" : "Send code"}
            </button>
          </>
        )}

        <div style={{ textAlign: "center", marginTop: "14px" }}>
          <button type="button" className="hv2-link" onClick={() => go("login")}>
            Back to login
          </button>
        </div>
      </form>
    );
  } else if (stage === "restore") {
    // RESTORE ACCOUNT
    cardContent = (
      <form className="hv2-card" onSubmit={roSent ? restoreSubmit : restoreRequest} noValidate>
        <h2 className="hv2-card-title">Restore your account</h2>
        <p className="hv2-card-sub">Within 30 days of deactivation, bring your account back.</p>

        {roDone ? (
          <div>
            <p className="hv2-note" style={{ background: "rgba(16, 185, 129, 0.15)", borderColor: "#10B981", color: "#10B981" }}>
              {roDone}
            </p>
            <button type="button" className="hv2-continue-btn" onClick={() => go("login")}>
              Back to login
            </button>
          </div>
        ) : (
          <>
            <div className="hv2-field">
              <label htmlFor="hv2-ro-ph">Phone number</label>
              <div className="hv2-input-wrap phone">
                <span className="cc-pill">+91</span>
                <input
                  id="hv2-ro-ph"
                  value={roPhone}
                  readOnly={roSent}
                  onChange={(e) => setRoPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 10))}
                  placeholder="98765 43210"
                />
              </div>
            </div>

            {roSent && (
              <div className="hv2-field">
                <label htmlFor="hv2-ro-c">Verification code</label>
                <div className="hv2-input-wrap">
                  <input
                    id="hv2-ro-c"
                    value={roCode}
                    onChange={(e) => setRoCode(e.target.value.replace(/\D/g, "").slice(0, DEFAULT_CODE_LENGTH))}
                    placeholder="4-digit code"
                  />
                </div>
              </div>
            )}

            {roLocal && <p className="hv2-note">{roLocal}</p>}
            <Note />

            <button type="submit" className="hv2-continue-btn" disabled={flowLife.phase === "loading"}>
              {flowLife.phase === "loading" ? "Processing…" : roSent ? "Restore account" : "Send code"}
            </button>
          </>
        )}

        <div style={{ textAlign: "center", marginTop: "14px" }}>
          <button type="button" className="hv2-link" onClick={() => go("login")}>
            Back to login
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      ref={(n) => { rootRef.current = n; trapRef.current = n; }}
      className={`hv2-root${isKisan ? " hv2-kisan-theme" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="HOWDI Authentication"
    >
      <div className="hv2-desktop-container">
        {/* Left Side: Brand & Value Proposition (Laptop / Desktop) or Top Header (Mobile / Tablet) */}
        <section className="hv2-brand-side" aria-label="HOWDI Value Proposition">
          <div className="hv2-brand-logo-row">
            <div className={`hv2-app-icon${isKisan ? " kisan" : ""}`} aria-hidden="true">
              {isKisan ? <Svg d={I.leaf} size={26} stroke={2.5} /> : "H"}
            </div>
            <div className="hv2-brand-name">
              HOWDI
              {isKisan && <span className="kisan-tag">Kisan</span>}
            </div>
          </div>

          <h1 className="hv2-brand-h1">
            {isKisan ? "For a better tomorrow, together." : "One identity.\nMany opportunities."}
          </h1>

          {/* 3 Interactive Feature Pill Badges */}
          <div className="hv2-pill-row" role="group" aria-label="Ecosystem Features">
            {isKisan ? (
              <>
                <button
                  type="button"
                  className={`hv2-badge-pill${selectedPill === "market" ? " active" : ""}`}
                  onClick={() => setSelectedPill("market")}
                >
                  <Svg d={I.leaf} size={16} />
                  <span>Market</span>
                </button>
                <button
                  type="button"
                  className={`hv2-badge-pill${selectedPill === "services" ? " active" : ""}`}
                  onClick={() => setSelectedPill("services")}
                >
                  <Svg d={I.tractor} size={16} />
                  <span>Services</span>
                </button>
                <button
                  type="button"
                  className={`hv2-badge-pill${selectedPill === "community" ? " active" : ""}`}
                  onClick={() => setSelectedPill("community")}
                >
                  <Svg d={I.users} size={16} />
                  <span>Community</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`hv2-badge-pill${selectedPill === "connect" ? " active" : ""}`}
                  onClick={() => setSelectedPill("connect")}
                >
                  <Svg d={I.users} size={16} />
                  <span>Connect</span>
                </button>
                <button
                  type="button"
                  className={`hv2-badge-pill${selectedPill === "discover" ? " active" : ""}`}
                  onClick={() => setSelectedPill("discover")}
                >
                  <Svg d={I.search} size={16} />
                  <span>Discover</span>
                </button>
                <button
                  type="button"
                  className={`hv2-badge-pill${selectedPill === "earn_move" ? " active" : ""}`}
                  onClick={() => setSelectedPill("earn_move")}
                >
                  <Svg d={I.spark} size={16} />
                  <span>Earn & move</span>
                </button>
              </>
            )}
          </div>
        </section>

        {/* Right Side: Frosted Glassmorphism Card */}
        <section className="hv2-card-side">
          {cardContent}

          {/* Under Card Link */}
          <div className="hv2-under-card">
            {stage === "signup" ? (
              <>
                Already have an account?
                <button type="button" onClick={() => go("login")}>Log in</button>
              </>
            ) : (
              <>
                New to HOWDI?
                <button type="button" onClick={() => go("signup")}>Create an account</button>
              </>
            )}
          </div>

          {/* Contextual Mode Switch (Universal vs Kisan) */}
          <div className="hv2-mode-switch">
            <button
              type="button"
              onClick={() => {
                setIsKisan((k) => !k);
                setNotice("");
              }}
            >
              {isKisan ? "🌐 Switch to Universal Login" : "🌾 Kisan (Farmer) Login"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
