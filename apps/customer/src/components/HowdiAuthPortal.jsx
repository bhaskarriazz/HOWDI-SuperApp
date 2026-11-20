import React from "react";
import { createPortal } from "react-dom";
import HowdiAuthV2 from "./HowdiAuthV2.jsx";
import { useLifecycle } from "../v8/lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../v8/lifecycle/LifecycleStatus.jsx";
import { jsonWrite, lifecycleView } from "./onboardingWrite.js";
import { HandleStep, RoleSelectStep, AreaRoleStep, KisanLanguageStep, isKisanRoleSelected, isOrganisationRoleSelected, savedOnboardingStep, saveOnboardingStep, onboardingWho } from "./HowdiOnboardingV2.jsx";
import { INTERESTS, toggleInterest } from "../howdiInterests.js";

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

  return createPortal(
    <div className={`glow5-onb-root${isLight ? " light" : " dark"}`} role="dialog" aria-modal="true" aria-labelledby="glow5-onb-h">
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
    </div>,
    document.body
  );
}

function kisanAuthHeaders() {
  try {
    const t = localStorage.getItem("howdiSessionToken") || "";
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

function OnboardingFlow({ apiBase, user, onRequestLocation, onDone, onUpdateUser }) {
  const who = onboardingWho(user);
  const [step, setStep] = React.useState(() => {
    try {
      const p = new URLSearchParams(window.location.search).get("step");
      if (p) return p;
    } catch {}
    return savedOnboardingStep(who) || "handle";
  });
  React.useEffect(() => {
    saveOnboardingStep(who, step);
  }, [who, step]);

  const finish = (list, opts) => {
    saveOnboardingStep(who, null);
    onDone && onDone(list, opts);
  };

  const kisanLife = useLifecycle({ kind: "write", method: "PUT" });
  const kisanView = lifecycleView(kisanLife);
  const kisanStatus = kisanView.state ? (
    <LifecycleStatus state={kisanView.state} text={kisanView.text} method="PUT" variant="inline" onRetry={() => kisanLife.retry()} />
  ) : null;

  const finishKisan = async (area) => {
    const res = await kisanLife.run((signal) =>
      jsonWrite(`${apiBase}/api/kisan/profile`, { method: "PUT", headers: kisanAuthHeaders(), body: { location_text: area || null } }, signal)
    );
    if (res.ok) finish(null, { kisan: true });
  };

  const onHandleDone = (res) => {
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
    return createPortal(<HandleStep apiBase={apiBase} user={user} onNext={onHandleDone} />, document.body);
  }
  if (step === "role") {
    return createPortal(
      <RoleSelectStep
        apiBase={apiBase}
        onBack={() => setStep("handle")}
        onNext={() =>
          isOrganisationRoleSelected()
            ? finish(null, { organisation: true })
            : setStep(isKisanRoleSelected() ? "kisan-language" : "area")
        }
      />,
      document.body
    );
  }
  if (step === "kisan-language") {
    return createPortal(<KisanLanguageStep apiBase={apiBase} onBack={() => setStep("role")} onNext={() => setStep("area")} />, document.body);
  }
  if (step === "area") {
    return createPortal(
      <AreaRoleStep
        onRequestLocation={onRequestLocation}
        status={kisanStatus}
        busy={kisanLife.phase === "loading"}
        onBack={() => setStep(isKisanRoleSelected() ? "kisan-language" : "role")}
        onNext={(v) => (isKisanRoleSelected() ? finishKisan(v?.area) : setStep("interests"))}
      />,
      document.body
    );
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
  onCloseOnboarding,
  onUpdateUser,
  user,
  apiBase,
  onRequestLocation,
}) {
  if (!open) return null;
  if (onboardingPending) {
    return (
      <OnboardingFlow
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
