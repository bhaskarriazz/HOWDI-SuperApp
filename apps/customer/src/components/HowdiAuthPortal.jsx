import React from "react";
import { createPortal } from "react-dom";
import HowdiAuthV2 from "./HowdiAuthV2.jsx";
import { useLifecycle } from "../v8/lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../v8/lifecycle/LifecycleStatus.jsx";
import { jsonWrite, lifecycleView } from "./onboardingWrite.js";
import { HandleStep, RoleSelectStep, AreaRoleStep, KisanLanguageStep, NativeRoleWorkspaceReady, savedOnboardingStep, saveOnboardingStep, onboardingWho } from "./HowdiOnboardingV2.jsx";
import { INTERESTS, toggleInterest } from "../howdiInterests.js";
import { accountKey } from "../v8/connect/connect-auth-lifecycle.mjs";
import { discardRoleDraft, LEGACY_ROLE_DRAFT_KEY, tabRoleStorage } from "./nativeRoleDraft.mjs";

// GLOW 5 · KEYBOARD FOCUS — Approved Interest-Selection Onboarding (Founder visual freeze)
// Responsive Light/Dark layout, 2-column grid, 6 visible interest tiles, selected & focus states, Continue & Skip.

const ICONS = {
  connect: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" />
    </>
  ),
  discover: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  earn: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="12" y1="12" x2="12" y2="12.01" />
    </>
  ),
  grow: (
    <>
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5" />
    </>
  ),
  move: (
    <>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  all: (
    <path d="M12 2l2.4 6.8L21 11l-6.6 2.2L12 20l-2.4-6.8L3 11l6.6-2.2z" />
  ),
};

function InterestPicker({ onDone }) {
  const [sel, setSel] = React.useState(["connect"]); // default has connect selected as illustrated

  React.useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") onDone(null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onDone]);

  const isLight = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("theme") === "light";

  return (
    <section className={`glow5-onb-root nr4-interest-page${isLight ? " light" : " dark"}`} aria-labelledby="glow5-onb-h">
      <div className="glow5-onb-wrap">
        {/* Top Glowing Squircle HOWDI App Icon */}
        <div className="glow5-icon-glow" aria-hidden="true">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 4v16M18 4v16M6 12h12" />
          </svg>
        </div>

        <h1 id="glow5-onb-h" className="glow5-h1">
          One identity.<br />Many opportunities.
        </h1>

        {/* 6 Interest Tiles in 2 Columns (Image 4) */}
        <div className="glow5-grid" role="group" aria-label="Choose your primary interests">
          {INTERESTS.map((c) => {
            const isAll = c.key === "all";
            const on = sel.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                className={`glow5-tile${isAll ? " all" : ""}${on ? " selected" : ""}`}
                aria-pressed={on}
                onClick={() => setSel((x) => toggleInterest(x, c.key))}
              >
                <div className="glow5-tile-icon" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    {ICONS[c.key]}
                  </svg>
                </div>
                <span className="glow5-tile-label">{c.label}</span>

                {on && (
                  <span className="glow5-check-badge" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Actions: Continue (wide blue pill) and Skip */}
        <div className="glow5-actions">
          <button
            type="button"
            className="glow5-btn-continue"
            onClick={() => onDone(sel)}
          >
            Continue
          </button>
          <button
            type="button"
            className="glow5-btn-skip"
            onClick={() => onDone(null)}
          >
            Skip
          </button>
        </div>
      </div>
    </section>
  );
}

function NativeOnboardingPage({ children }) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    const app = host?.querySelector(".howdi-app");
    if (!app) return undefined;
    const oldInert = app.inert;
    const oldHidden = app.getAttribute("aria-hidden");
    const oldVisibility = app.style.visibility;
    app.inert = true;
    app.setAttribute("aria-hidden", "true");
    app.style.visibility = "hidden";
    return () => {
      app.inert = oldInert;
      app.style.visibility = oldVisibility;
      if (oldHidden === null) app.removeAttribute("aria-hidden");
      else app.setAttribute("aria-hidden", oldHidden);
    };
  }, []);
  return <main ref={ref} className="nr4-onboarding-page" data-howdi-onboarding-page aria-label="HOWDI account setup">{children}</main>;
}

function onboardingMountTarget() {
  return document.querySelector(".howdi-founder-pillar-host") || document.getElementById("root") || document.body;
}

function browserSessionFor(user) {
  try {
    const owner = accountKey(user);
    const stored = JSON.parse(localStorage.getItem("howdiUser") || "null");
    return owner && owner === accountKey(stored) ? localStorage.getItem("howdiSessionToken") || "" : "";
  } catch { return ""; }
}

function subscribeToBrowserSession(update) {
  const events = ["storage", "howdi:auth-change", "howdi:user", "pageshow"];
  for (const event of events) window.addEventListener(event, update);
  return () => { for (const event of events) window.removeEventListener(event, update); };
}

export function NativeOnboardingCompletion({ ready, sessionScope, user, apiBase, onContinue, onDismiss }) {
  const token = React.useSyncExternalStore(subscribeToBrowserSession, () => browserSessionFor(user), () => "");
  const isCurrent = () => Boolean(token && ready.isCurrent() && sessionScope.isCurrent() && browserSessionFor(user) === token);
  if (!isCurrent()) return null;
  return <NativeRoleWorkspaceReady
    user={user} apiBase={apiBase} sessionToken={token} isCurrent={isCurrent} persona={ready.persona}
    onContinue={() => { if (isCurrent()) onContinue(ready.persona); }}
    onDismiss={onDismiss}
  />;
}

function NativeOnboardingBoundary({ sessionScope, user, ...props }) {
  const token = React.useSyncExternalStore(subscribeToBrowserSession, () => browserSessionFor(user), () => "");
  // Capture the native entry before destination routing normalizes the URL.
  const [requestedStep] = React.useState(() => new URLSearchParams(window.location.search).get("step"));
  const boundary = sessionScope?.boundary;
  const [binding, setBinding] = React.useState(() => ({ boundary, token }));
  const previousToken = React.useRef(token);
  React.useLayoutEffect(() => {
    if (previousToken.current && previousToken.current !== token) discardRoleDraft(tabRoleStorage());
    previousToken.current = token;
  }, [token]);
  if (binding.boundary !== boundary) {
    setBinding({ boundary, token });
    return null;
  }
  // Only a fresh verified host boundary may accept a replacement credential.
  const isCurrent = () => Boolean(token && binding.token === token && sessionScope?.isCurrent() && browserSessionFor(user) === token);
  if (!isCurrent()) {
    const checking = sessionScope?.phase === "hydrating" && token;
    return createPortal(
      <NativeOnboardingPage>
        <section className="nr4-session-required" aria-labelledby="nr4-session-title">
        <h1 id="nr4-session-title">Continue with your HOWDI account</h1>
        <p role="status">{checking ? "Checking your HOWDI session…" : "Sign in again to continue onboarding."}</p>
        <a href="/auth/login">Sign in</a>
        </section>
      </NativeOnboardingPage>,
      onboardingMountTarget()
    );
  }
  return createPortal(
    <NativeOnboardingPage>
      <OnboardingFlow key={boundary} user={user} sessionToken={token} isCurrent={isCurrent} requestedStep={requestedStep} {...props} />
    </NativeOnboardingPage>,
    onboardingMountTarget()
  );
}

function OnboardingFlow({ apiBase, user, sessionToken, isCurrent, requestedStep, onRequestLocation, onDone, onUpdateUser }) {
  const who = onboardingWho(user);
  const [confirmedPersona, setConfirmedPersona] = React.useState(null);
  const [step, setStep] = React.useState(() => {
    if (requestedStep) return requestedStep;
    const resume = savedOnboardingStep(who);
    return resume === "area" ? "restore-area" : resume || "handle";
  });
  React.useEffect(() => {
    if (isCurrent() && step !== "restore-area") saveOnboardingStep(who, step);
  }, [who, step]);
  React.useLayoutEffect(() => {
    const title = document.querySelector("[data-howdi-onboarding-page] h1");
    if (!title) return;
    if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
    title.focus({ preventScroll: true });
  }, [step]);

  const finish = (list, opts) => {
    if (!isCurrent()) return;
    discardRoleDraft(tabRoleStorage());
    saveOnboardingStep(who, null);
    const persona = opts?.persona || confirmedPersona;
    const workspace = persona && !opts?.organisation && !opts?.kisan ? { persona, isCurrent } : null;
    onDone?.(list, { ...opts, workspace });
  };

  const restoreArea = useLifecycle({ kind: "read", method: "GET", signedIn: true });
  React.useEffect(() => {
    const resumed = ["restore-area", "area", "general-area", "kisan-language", "kisan-area", "interests"].includes(step);
    if (!resumed || confirmedPersona || !isCurrent()) return;
    let active = true;
    // The old area step did not distinguish Kisan. Only the current account's
    // server persona can recover that branch after the device draft is retired.
    void restoreArea.run(async (signal) => {
      const res = await jsonWrite(`${apiBase}/api/onboarding/state`, {
        method: "GET",
        headers: { Authorization: `Bearer ${sessionToken}` },
      }, signal);
      if (active && !signal.aborted && isCurrent() && res.ok && res.json?.state) {
        const savedPersona = res.json.state.primary_persona;
        setConfirmedPersona(savedPersona || null);
        if (step === "restore-area") setStep(savedPersona === "KISAN" ? "kisan-area" : "general-area");
      }
      return res;
    });
    return () => { active = false; };
  }, [apiBase, sessionToken, step, confirmedPersona, restoreArea.run]);

  const kisanLife = useLifecycle({ kind: "write", method: "PUT" });
  const kisanView = lifecycleView(kisanLife);
  const kisanStatus = kisanView.state ? (
    <LifecycleStatus state={kisanView.state} text={kisanView.text} method="PUT" variant="inline" onRetry={() => kisanLife.retry()} />
  ) : null;

  const finishKisan = async (area) => {
    if (!isCurrent()) return;
    const res = await kisanLife.run((signal) =>
      jsonWrite(`${apiBase}/api/kisan/profile`, { method: "PUT", headers: { Authorization: `Bearer ${sessionToken}` }, body: { location_text: area || null } }, signal)
    );
    if (res.ok && isCurrent()) finish(null, { kisan: true });
  };

  const onHandleDone = (res) => {
    if (!isCurrent()) return;
    if (res?.handle) {
      const updated = { ...(user || {}), public_username: res.handle };
      try {
        localStorage.setItem("howdiUser", JSON.stringify(updated));
      } catch {}
      onUpdateUser && onUpdateUser(updated);
    }
    setStep("role");
  };

  if (step === "handle") {
    return <HandleStep apiBase={apiBase} user={user} onNext={onHandleDone} isCurrent={isCurrent} />;
  }
  if (step === "role") {
    return <RoleSelectStep
        apiBase={apiBase}
        user={user}
        sessionToken={sessionToken}
        isCurrent={isCurrent}
        onBack={() => setStep("handle")}
        onNext={(persona) => {
          setConfirmedPersona(persona);
          if (persona === "ORGANISATION") finish(null, { organisation: true, persona });
          else setStep(persona === "KISAN" ? "kisan-language" : "general-area");
        }}
      />;
  }
  if (step === "kisan-language") {
    return <KisanLanguageStep apiBase={apiBase} sessionToken={sessionToken} isCurrent={isCurrent} onBack={() => setStep("role")} onNext={() => { if (isCurrent()) setStep("kisan-area"); }} />;
  }
  if (step === "restore-area") {
    return (
      <section className="hv2-onb nr4-page-stage nr4-restore-page">
        <p role="status">{restoreArea.phase === "failed" || restoreArea.phase === "done" ? "Couldn't confirm your onboarding step." : "Checking your onboarding step…"}</p>
        <button type="button" onClick={() => setStep("role")}>Choose role again</button>
      </section>
    );
  }
  if (step === "area" || step === "general-area" || step === "kisan-area") {
    const kisan = step === "kisan-area";
    return <AreaRoleStep
        onRequestLocation={onRequestLocation}
        status={kisanStatus}
        busy={kisanLife.phase === "loading"}
        onBack={() => setStep(kisan ? "kisan-language" : "role")}
        onNext={(v) => (kisan ? finishKisan(v?.area) : setStep("interests"))}
      />;
  }

  return <InterestPicker onDone={(list) => finish(list)} />;
}

export default function HowdiAuthPortal({
  open,
  onClose,
  authMode,
  setAuthMode,
  loginName,
  setLoginName,
  loginPhone,
  setLoginPhone,
  loginPassword,
  setLoginPassword,
  loginLoading,
  loginMessage,
  onRegister,
  onOtpSuccess,
  onSignupComplete,
  onboardingPending,
  onboardingSessionScope,
  onCloseOnboarding,
  onUpdateUser,
  user,
  apiBase,
  onRequestLocation,
}) {
  React.useEffect(() => {
    try { discardRoleDraft(localStorage, LEGACY_ROLE_DRAFT_KEY); } catch { /* storage blocked */ }
  }, []);
  if (!open) return null;
  if (onboardingPending) {
    return (
      <NativeOnboardingBoundary
        sessionScope={onboardingSessionScope}
        apiBase={apiBase}
        user={user}
        onRequestLocation={onRequestLocation}
        onDone={(list, opts) => onCloseOnboarding && onCloseOnboarding(list, opts)}
        onUpdateUser={onUpdateUser}
      />
    );
  }

  return createPortal(
    <HowdiAuthV2
      apiBase={apiBase}
      authMode={authMode}
      setAuthMode={setAuthMode}
      loginName={loginName}
      setLoginName={setLoginName}
      loginPhone={loginPhone}
      setLoginPhone={setLoginPhone}
      loginPassword={loginPassword}
      setLoginPassword={setLoginPassword}
      loginLoading={loginLoading}
      loginMessage={loginMessage}
      onRegister={onRegister}
      onSession={onOtpSuccess}
      onSignupComplete={onSignupComplete}
      onClose={() => {
        if (!loginLoading) onClose?.();
      }}
    />,
    document.body
  );
}
