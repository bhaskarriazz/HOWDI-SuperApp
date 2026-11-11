import React from "react";
import { createPortal } from "react-dom";
import HowdiAuthV2 from "./HowdiAuthV2.jsx";
import { useLifecycle } from "../v8/lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../v8/lifecycle/LifecycleStatus.jsx";
import { jsonWrite, lifecycleView } from "./onboardingWrite.js";
import { HandleStep, RoleSelectStep, AreaRoleStep, KisanLanguageStep, isKisanRoleSelected, isOrganisationRoleSelected, savedOnboardingStep, saveOnboardingStep, onboardingWho } from "./HowdiOnboardingV2.jsx";
import HowdiRibbonMark from "./HowdiRibbonMark.jsx";
import { INTERESTS, toggleInterest } from "../howdiInterests.js";

// Sign-in / create-account (Zen V2, founder board 23 Oct; the 7 Oct HowdiAuthScreen.jsx layout is superseded) rendered via a portal
// between the locked global header and the floating dock, plus the one-time "One identity. Many opportunities." onboarding step
// shown right after a fresh signup (founder-approved 2026-10-15; replaces the earlier role/neighbourhood-first picker).
// Interests are OPTIONAL: Continue with none, or Skip, both land on Home. Session handling stays in the App.
const ICONS = {
  connect: <path d="M16 11a3 3 0 10-6 0M4 20c0-3.500 3-5.500 7-5.500M13 20c0-3 2.500-5 6-5M9 9.500a3 3 0 106 0" />,
  discover: <><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" /></>,
  earn: <><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M9 8V5h6v3" /></>,
  grow: <path d="M2 9l10-5 10 5-10 5zM6 11.500V16c0 1.500 3 3 6 3s6-1.500 6-3v-4.500" />,
  move: <path d="M5 16l1.500-5h11L19 16M4 16h16v3H4zM7 19v1.500M17 19v1.500" />,
  all: <path d="M12 3l2.200 5.800L20 11l-5.800 2.200L12 19l-2.200-5.800L4 11l5.800-2.200z" />,
};

function InterestPicker({ onDone }) {
  const [sel, setSel] = React.useState([]);
  React.useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onDone(null); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onDone]);
  return createPortal(
    <>
      <style>{`
        .howdi-onb-root{--ob-ink:#0d1a3a;--ob-mut:#55638a;--ob-cob:#1f5af6;--ob-card:#fff;--ob-line:#dbe6ff;--ob-soft:#e8efff;--ob-tile:#dbe6ff;--ob-glow:rgba(31,90,246,.38);--ob-ring:rgba(31,90,246,.12);--ob-skip:#1f5af6;position:fixed;inset:0;z-index:2147483600;overflow-y:auto;display:flex;justify-content:center;background:radial-gradient(ellipse 80% 40% at 50% 0%,#e6efff 0%,#fff 70%);color:var(--ob-ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
        .howdi-onb-root *{box-sizing:border-box}
        .howdi-onb-wrap{width:min(100%,440px);min-height:100%;padding:clamp(28px,7vh,64px) 22px 18px;display:flex;flex-direction:column;align-items:center}
        .howdi-onb-head{display:flex;flex-direction:column;align-items:center;text-align:center}
        .howdi-onb-mark{display:flex;justify-content:center;filter:drop-shadow(0 10px 22px rgba(31,90,246,.4))}
        .howdi-onb-root h2{margin:24px 0 0;font-size:clamp(28px,7.6vw,32px);line-height:1.12;font-weight:800;letter-spacing:-.02em;color:var(--ob-ink)}
        .howdi-onb-body{width:100%;margin-top:clamp(22px,4vh,34px);display:flex;flex-direction:column;flex:1}
        .howdi-onb-chips{display:grid;grid-template-columns:1fr 1fr;gap:14px;grid-auto-rows:minmax(112px,auto)}
        .howdi-onb-chip{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px;border-radius:20px;border:1.5px solid var(--ob-line);background:var(--ob-card);color:var(--ob-ink);cursor:pointer;font-family:inherit;font-size:16px;font-weight:800;transition:border-color .2s ease,background .2s ease,box-shadow .2s ease}
        .howdi-onb-ic{flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:13px;background:var(--ob-tile);color:var(--ob-cob);transition:background .2s,color .2s}
        .howdi-onb-chip.selected{border-color:var(--ob-cob);background:var(--ob-soft);box-shadow:0 0 0 4px var(--ob-ring),0 8px 26px var(--ob-glow)}
        .howdi-onb-chip.selected .howdi-onb-ic{background:var(--ob-cob);color:#fff}
        .howdi-onb-chip.all{border-color:transparent;background:linear-gradient(135deg,#1f5af6,#2aa8ff);color:#fff}
        .howdi-onb-chip.all .howdi-onb-ic{background:rgba(255,255,255,.22);color:#fff}
        .howdi-onb-chip.all.selected{box-shadow:0 0 0 3px #fff,0 0 0 5px var(--ob-cob),0 10px 34px rgba(42,168,255,.55)}
        @media(hover:hover){.howdi-onb-chip:not(.selected):hover{border-color:#9db8ff;box-shadow:0 0 0 3px rgba(31,90,246,.08),0 6px 20px rgba(31,90,246,.18)}.howdi-onb-chip.all:not(.selected):hover{border-color:transparent;box-shadow:0 8px 26px rgba(42,168,255,.45)}}
        .howdi-onb-chip:focus-visible,.howdi-onb-continue:focus-visible,.howdi-onb-skip:focus-visible{outline:3px solid var(--ob-cob);outline-offset:3px}
        .howdi-onb-check{position:absolute;top:10px;right:10px;width:20px;height:20px;border-radius:50%;background:var(--ob-cob);color:#fff;display:grid;place-items:center}
        .howdi-onb-chip.all .howdi-onb-check{background:#fff}.howdi-onb-chip.all .howdi-onb-check svg{stroke:var(--ob-cob)}
        .howdi-onb-actions{margin-top:auto;padding-top:22px;width:100%}
        .howdi-onb-continue{width:100%;min-height:54px;border:0;border-radius:999px;background:var(--ob-cob);color:#fff;font-family:inherit;font-size:16px;font-weight:700;cursor:pointer;box-shadow:0 8px 22px rgba(31,90,246,.38)}
        .howdi-onb-skip{display:block;margin:4px auto 0;min-height:48px;padding:0 20px;border:0;background:transparent;color:var(--ob-skip);font-family:inherit;font-size:15px;font-weight:700;cursor:pointer}
        .howdi-onb-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
        @media(min-width:700px){.howdi-onb-wrap{width:min(100%,640px);padding-top:clamp(48px,10vh,110px)}.howdi-onb-mark svg{width:84px;height:84px}.howdi-onb-root h2{font-size:46px;margin-top:30px}.howdi-onb-chips{grid-template-columns:repeat(3,1fr);gap:18px;grid-auto-rows:150px}.howdi-onb-chip{font-size:18px}.howdi-onb-ic{width:54px;height:54px;border-radius:16px}.howdi-onb-actions{max-width:420px;margin:auto auto 0;padding-top:30px}}
        @media(min-width:1100px) and (min-height:620px){.howdi-onb-wrap{width:min(100%,1180px);flex-direction:row;align-items:center;justify-content:center;gap:64px;padding:48px 64px;min-height:100%}.howdi-onb-head{flex:0 0 440px}.howdi-onb-root h2{font-size:42px;white-space:nowrap}.howdi-onb-body{flex:1;margin-top:0;max-width:660px}.howdi-onb-actions{margin:36px 0 0;padding-top:0;max-width:none;display:flex;align-items:center;gap:20px}.howdi-onb-continue{width:260px}.howdi-onb-skip{margin:0}}
        @media(max-height:700px) and (max-width:699px){.howdi-onb-wrap{padding-top:22px}.howdi-onb-root h2{margin-top:14px;font-size:26px}.howdi-onb-chips{grid-auto-rows:minmax(92px,auto);gap:10px}.howdi-onb-body{margin-top:16px}}
        @media(prefers-reduced-motion:reduce){.howdi-onb-chip,.howdi-onb-ic{transition:none}}
        @media(prefers-color-scheme:dark){html:not([data-theme="light"]) .howdi-onb-root{--ob-ink:#eaf0ff;--ob-mut:#9fb0d6;--ob-card:rgba(18,29,61,.75);--ob-line:#2a3d6e;--ob-soft:rgba(31,90,246,.22);--ob-tile:#1c2b52;--ob-glow:rgba(60,130,255,.65);--ob-ring:rgba(77,139,255,.18);--ob-skip:#8db4ff;background:radial-gradient(ellipse 90% 55% at 50% 12%,#123a73 0%,#0b1d42 45%,#050f24 100%)}html:not([data-theme="light"]) .howdi-onb-ic{color:#8db4ff}html:not([data-theme="light"]) .howdi-onb-chip.selected{border-color:#4d8bff}html:not([data-theme="light"]) .howdi-onb-chip.selected .howdi-onb-ic{color:#fff}html:not([data-theme="light"]) .howdi-onb-chip.all .howdi-onb-ic{color:#fff}html:not([data-theme="light"]) .howdi-onb-mark{filter:drop-shadow(0 0 22px rgba(41,170,255,.65))}html:not([data-theme="light"]) .howdi-onb-continue{box-shadow:0 0 26px rgba(60,130,255,.6)}html:not([data-theme="light"]) .howdi-onb-chip.all.selected{box-shadow:0 0 0 3px #0b1d42,0 0 0 5px #6aa8ff,0 0 40px rgba(60,170,255,.8)}}
        html[data-theme="dark"] .howdi-onb-root{--ob-ink:#eaf0ff;--ob-mut:#9fb0d6;--ob-card:rgba(18,29,61,.75);--ob-line:#2a3d6e;--ob-soft:rgba(31,90,246,.22);--ob-tile:#1c2b52;--ob-glow:rgba(60,130,255,.65);--ob-ring:rgba(77,139,255,.18);--ob-skip:#8db4ff;background:radial-gradient(ellipse 90% 55% at 50% 12%,#123a73 0%,#0b1d42 45%,#050f24 100%)}html[data-theme="dark"] .howdi-onb-ic{color:#8db4ff}html[data-theme="dark"] .howdi-onb-chip.selected{border-color:#4d8bff}html[data-theme="dark"] .howdi-onb-chip.selected .howdi-onb-ic{color:#fff}html[data-theme="dark"] .howdi-onb-chip.all .howdi-onb-ic{color:#fff}html[data-theme="dark"] .howdi-onb-mark{filter:drop-shadow(0 0 22px rgba(41,170,255,.65))}html[data-theme="dark"] .howdi-onb-continue{box-shadow:0 0 26px rgba(60,130,255,.6)}html[data-theme="dark"] .howdi-onb-chip.all.selected{box-shadow:0 0 0 3px #0b1d42,0 0 0 5px #6aa8ff,0 0 40px rgba(60,170,255,.8)}
      `}</style>
      <div className="howdi-onb-root" role="dialog" aria-modal="true" aria-labelledby="howdi-onb-h">
        <div className="howdi-onb-wrap">
          <div className="howdi-onb-head">
            <div className="howdi-onb-mark"><HowdiRibbonMark size={64} /></div>
            <h2 id="howdi-onb-h">One identity.<br />Many opportunities.</h2>
          </div>
          <div className="howdi-onb-body">
            <div className="howdi-onb-chips" role="group" aria-label="What would you like to explore first? Pick any, or none.">
              {INTERESTS.map((c) => {
                const on = sel.includes(c.key);
                return (
                  <button key={c.key} type="button" className={`howdi-onb-chip${c.key === "all" ? " all" : ""}${on ? " selected" : ""}`} aria-pressed={on} onClick={() => setSel((x) => toggleInterest(x, c.key))}>
                    <span className="howdi-onb-ic" aria-hidden="true">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[c.key]}</svg>
                    </span>
                    <span>{c.label}</span>
                    <span className="howdi-onb-vh">{c.desc}</span>
                    {on && <span className="howdi-onb-check" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7" /></svg></span>}
                  </button>
                );
              })}
            </div>
            <div className="howdi-onb-actions">
              <button type="button" className="howdi-onb-continue" onClick={() => onDone(sel)}>Continue</button>
              <button type="button" className="howdi-onb-skip" onClick={() => onDone(null)}>Skip</button>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}

// Founder board 23 Oct 2026: 05–08 are HowdiAuthV2 (Zen V2); after a new account, 09 handle → 10 area & role → 11 interests
// (InterestPicker above) → 12 Home. The step is saved per account so an interrupted onboarding resumes where it stopped.
function kisanAuthHeaders() { try { const t = localStorage.getItem("howdiSessionToken") || ""; return t ? { Authorization: `Bearer ${t}` } : {}; } catch { return {}; } }

function OnboardingFlow({ apiBase, user, onRequestLocation, onDone, onUpdateUser }) {
  const who = onboardingWho(user);
  const [step, setStep] = React.useState(() => savedOnboardingStep(who) || "handle");
  React.useEffect(() => { saveOnboardingStep(who, step); }, [who, step]);
  // opts.kisan: onboarding ended on the Kisan path, so the app opens Kisan Home instead of the interest step.
  const finish = (list, opts) => { saveOnboardingStep(who, null); onDone && onDone(list, opts); };
  // Kisan location save uses the SHARED lifecycle (one write; never replayed automatically).
  const kisanLife = useLifecycle({ kind: "write", method: "PUT" });
  const kisanView = lifecycleView(kisanLife);
  const kisanStatus = kisanView.state ? <LifecycleStatus state={kisanView.state} text={kisanView.text} method="PUT" variant="inline" onRetry={() => kisanLife.retry()} /> : null;
  // Kisan path: language, then the existing location step. Location is saved as manual text only (no coordinates).
  const finishKisan = async (area) => {
    const res = await kisanLife.run((signal) => jsonWrite(`${apiBase}/api/kisan/profile`, { method: "PUT", headers: kisanAuthHeaders(), body: { location_text: area || null } }, signal));
    if (res.ok) finish(null, { kisan: true });
  };
  const onHandleDone = (res) => {
    if (res?.handle) {
      const updated = { ...(user || {}), public_username: res.handle };
      try { localStorage.setItem("howdiUser", JSON.stringify(updated)); } catch {}
      onUpdateUser && onUpdateUser(updated);
    }
    setStep("role");
  };
  if (step === "handle") return createPortal(<HandleStep apiBase={apiBase} user={user} onNext={onHandleDone} />, document.body);
  // Organisation: the persona is saved by the role step; onboarding ends on organisation registration (opts.organisation).
  if (step === "role") return createPortal(<RoleSelectStep apiBase={apiBase} onBack={() => setStep("handle")} onNext={() => (isOrganisationRoleSelected() ? finish(null, { organisation: true }) : setStep(isKisanRoleSelected() ? "kisan-language" : "area"))} />, document.body);
  if (step === "kisan-language") return createPortal(<KisanLanguageStep apiBase={apiBase} onBack={() => setStep("role")} onNext={() => setStep("area")} />, document.body);
  if (step === "area") return createPortal(<AreaRoleStep onRequestLocation={onRequestLocation} status={kisanStatus} busy={kisanLife.phase === "loading"}
    onBack={() => setStep(isKisanRoleSelected() ? "kisan-language" : "role")}
    onNext={(v) => (isKisanRoleSelected() ? finishKisan(v?.area) : setStep("interests"))} />, document.body);
  return <InterestPicker onDone={(list) => finish(list)} />;
}

export default function HowdiAuthPortal({
  open, onClose, authMode, setAuthMode,
  loginName, setLoginName,
  loginPhone, setLoginPhone,
  loginPassword, setLoginPassword,
  loginLoading, loginMessage, onRegister,
  onOtpSuccess, onSignupComplete,
  onboardingPending, onCloseOnboarding, onUpdateUser, user,
  apiBase, onRequestLocation,
}) {
  if (!open) return null;
  if (onboardingPending) return <OnboardingFlow apiBase={apiBase} user={user} onRequestLocation={onRequestLocation} onDone={(list, opts) => onCloseOnboarding && onCloseOnboarding(list, opts)} onUpdateUser={onUpdateUser} />;

  return createPortal(
    <HowdiAuthV2
      apiBase={apiBase} authMode={authMode} setAuthMode={setAuthMode}
      loginName={loginName} setLoginName={setLoginName} loginPhone={loginPhone} setLoginPhone={setLoginPhone}
      loginPassword={loginPassword} setLoginPassword={setLoginPassword} loginLoading={loginLoading} loginMessage={loginMessage}
      onRegister={onRegister} onSession={onOtpSuccess} onSignupComplete={onSignupComplete} onClose={() => { if (!loginLoading) onClose?.(); }}
    />,
    document.body
  );
}
