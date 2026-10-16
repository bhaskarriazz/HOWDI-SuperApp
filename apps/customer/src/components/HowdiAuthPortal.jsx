import React from "react";
import { createPortal } from "react-dom";
import HowdiAuthScreen from "./HowdiAuthScreen.jsx";

// Dedicated sign-in / create-account screen (approved Auth visual 2026-10-07, see HowdiAuthScreen.jsx) rendered via a portal
// between the locked global header and the floating dock, plus the one-time "What brings you to HOWDI today?" onboarding step
// shown right after a fresh signup. Session handling stays in the App (onLogin / onRegister / onOtpSuccess).
export default function HowdiAuthPortal({
  open, onClose, authMode, setAuthMode,
  loginName, setLoginName,
  loginPhone, setLoginPhone,
  loginPassword, setLoginPassword,
  loginLoading, loginMessage, onRegister,
  onOtpSuccess,
  onboardingPending, onCloseOnboarding,
  apiBase, onSearch, onExplore, onRequestLocation, onChooseLocation,
}) {
  const [onbSelected, setOnbSelected] = React.useState("shopping");
  if (!open) return null;

  // "What brings you to HOWDI today?" onboarding step (Step 1 of 3). Rendered
  // as a dimmed-backdrop centered card ONLY — the real signed-in app shell
  // (header + nav) stays mounted and visible behind it, matching the
  // reference, since by this point the account is real and signed in.
  const ONBOARDING_CHOICES = [
    { key: "shopping", icon: "🛍️", label: "Shopping", desc: "Discover and support handmade, local and unique products" },
    { key: "local_help", icon: "👥", label: "Finding local help", desc: "Connect with people for trusted, local services" },
    { key: "learning", icon: "🎓", label: "Learning a skill", desc: "Find and join workshops and learn from real people" },
    { key: "connecting", icon: "♥", label: "Connecting", desc: "Meet like-minded people in your community" },
  ];

  if (onboardingPending) {
    return createPortal(
      <>
        <style>{`
          .howdi-onb-root{position:fixed;inset:0;z-index:2147483600;display:grid;place-items:center;padding:20px;background:rgba(13,26,58,.5);backdrop-filter:blur(4px);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
          .howdi-onb-root *{box-sizing:border-box}
          .howdi-onb-card{width:min(560px,100%);max-height:92vh;overflow-y:auto;border-radius:22px;background:#fff;box-shadow:0 30px 80px rgba(13,26,58,.32);padding:30px 32px 26px}
          .howdi-onb-progress{display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:14px}
          .howdi-onb-dot{width:9px;height:9px;border-radius:50%;background:#d3ddef}.howdi-onb-dot.active{background:#0d1a3a;width:22px;border-radius:5px}
          .howdi-onb-step{display:block;text-align:center;color:#8793ab;font-size:11px;font-weight:800;letter-spacing:.06em;margin-bottom:4px}
          .howdi-onb-root h2{margin:2px 0 6px;text-align:center;font-size:24px;line-height:30px;font-weight:800;color:#0d1a3a}
          .howdi-onb-root>div>p.howdi-onb-sub{margin:0 0 22px;text-align:center;color:#22304f;font-size:14px;line-height:1.5}
          .howdi-onb-chips{display:grid;grid-template-columns:1fr 1fr;gap:12px}
          .howdi-onb-chip{position:relative;text-align:left;padding:16px 14px;border-radius:16px;border:1.5px solid #d3ddef;background:#fff;cursor:pointer;display:grid;gap:8px;transition:border-color .15s ease,background .15s ease}
          .howdi-onb-chip.selected{border-color:#0d1a3a;background:#f3f6fc}
          .howdi-onb-chip-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;background:#f4f5f2;font-size:18px}
          .howdi-onb-chip b{font-size:14px;color:#0d1a3a;font-weight:800}
          .howdi-onb-chip span{font-size:11.5px;line-height:1.4;color:#5a6784}
          .howdi-onb-check{position:absolute;top:12px;right:12px;width:20px;height:20px;border-radius:50%;background:#1f5af6;color:#fff;display:grid;place-items:center;font-size:11px}
          .howdi-onb-continue{width:100%;min-height:52px;margin-top:20px;border:0;border-radius:14px;background:#0d1a3a;color:#fff;font-size:14px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px}
          .howdi-onb-tag{display:block;margin-top:14px;text-align:center;color:#22304f;font-size:12px;font-style:italic}
          @media(max-width:520px){.howdi-onb-chips{grid-template-columns:1fr}.howdi-onb-card{padding:24px 18px 20px}}
        `}</style>
        <div className="howdi-onb-root" role="dialog" aria-modal="true" aria-label="What brings you to HOWDI today">
          <div className="howdi-onb-card">
            <small className="howdi-onb-step">Step 1 of 3</small>
            <div className="howdi-onb-progress">
              <span className="howdi-onb-dot active" /><span className="howdi-onb-dot" /><span className="howdi-onb-dot" />
            </div>
            <h2>What brings you to HOWDI today?</h2>
            <p className="howdi-onb-sub">Choose what interests you most. You can always explore more later.</p>
            <div className="howdi-onb-chips">
              {ONBOARDING_CHOICES.map((choice) => (
                <button
                  key={choice.key}
                  type="button"
                  className={`howdi-onb-chip${onbSelected === choice.key ? " selected" : ""}`}
                  onClick={() => setOnbSelected(choice.key)}
                  aria-pressed={onbSelected === choice.key}
                >
                  {onbSelected === choice.key && <span className="howdi-onb-check" aria-hidden="true">✓</span>}
                  <span className="howdi-onb-chip-icon" aria-hidden="true">{choice.icon}</span>
                  <b>{choice.label}</b>
                  <span>{choice.desc}</span>
                </button>
              ))}
            </div>
            <button type="button" className="howdi-onb-continue" onClick={() => onCloseOnboarding && onCloseOnboarding(onbSelected)}>
              Continue <span aria-hidden="true">→</span>
            </button>
            <small className="howdi-onb-tag">Same people. A kinder tomorrow. 🌿</small>
          </div>
        </div>
      </>,
      document.body
    );
  }

  return createPortal(
    <HowdiAuthScreen
      apiBase={apiBase} authMode={authMode} setAuthMode={setAuthMode}
      loginName={loginName} setLoginName={setLoginName} loginPhone={loginPhone} setLoginPhone={setLoginPhone}
      loginPassword={loginPassword} setLoginPassword={setLoginPassword} loginLoading={loginLoading} loginMessage={loginMessage}
      onRegister={onRegister} onSession={onOtpSuccess} onClose={() => { if (!loginLoading) onClose?.(); }}
      onSearch={onSearch} onExplore={onExplore} onRequestLocation={onRequestLocation} onChooseLocation={onChooseLocation}
    />,
    document.body
  );
}
