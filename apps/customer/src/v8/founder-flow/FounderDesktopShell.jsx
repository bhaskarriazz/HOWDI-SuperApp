import "./founder-onboarding-home.css";
import { useId } from "react";
import HowdiIcon from "../../components/HowdiIcon.jsx";
import HowdiRibbonMark from "../../components/HowdiRibbonMark.jsx";

// Selectively extracted from CW2's FounderOnboardingHome at 7650db3 so the
// authenticated host can reuse its approved desktop header, backdrop and dock.
export const PILLARS = Object.freeze(["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
export const DESTINATIONS = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });
const UTILITIES = Object.freeze([["Search", "search", "search"], ["Ask HOWDI", "spark", "spark"], ["Location", "location", "pin"], ["Notifications", "notifications", "bell"], ["Cart", "cart", "cart"], ["HPay", "hpay", "wallet"], ["Profile", "profile", "user"]]);
export const ICON = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });

export function HowdiMark({ size = 42 }) {
  return <HowdiRibbonMark size={size} label="" />;
}

export function Companion({ small = false, aura = "blue", className = "fhv-companion", state = "idle", onClick }) {
  const id = useId().replace(/:/g, "");
  const stateLabel = ({ idle: "resting", greeting: "greeting you", focus: "looking toward the form", typing: "listening", privacy: "giving you privacy", send: "acknowledging your message", thinking: "considering your request", success: "happy to help", error: "ready to help you recover" })[state] || (state.startsWith("pillar-") ? `reacting to ${state.slice(7)}` : "ready to help");
  return <div className={`${className} ${small ? "small" : ""} aura-${aura}`} data-state={state} role="img" aria-label={`HOWDI companion, ${stateLabel}`} onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
    <svg viewBox="0 0 200 230" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-body`} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#8b5cf6"/><stop offset="50%" stopColor="#7c3aed"/><stop offset="100%" stopColor="#4c1d95"/></linearGradient>
        <linearGradient id={`${id}-belly`} x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stopColor="#38bdf8"/><stop offset="100%" stopColor="#0284c7"/></linearGradient>
        <linearGradient id={`${id}-frill`} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#2dd4bf"/><stop offset="100%" stopColor="#0d9488"/></linearGradient>
        <linearGradient id={`${id}-scarf`} x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stopColor="#fda4af"/><stop offset="100%" stopColor="#f43f5e"/></linearGradient>
      </defs>
      <g className="howdi-mascot-frills">
        <circle cx="45" cy="55" r="14" fill={`url(#${id}-frill)`}/><circle cx="35" cy="75" r="16" fill={`url(#${id}-frill)`}/><circle cx="32" cy="100" r="15" fill={`url(#${id}-frill)`}/>
        <circle cx="155" cy="55" r="14" fill={`url(#${id}-frill)`}/><circle cx="165" cy="75" r="16" fill={`url(#${id}-frill)`}/><circle cx="168" cy="100" r="15" fill={`url(#${id}-frill)`}/>
      </g>
      <rect x="70" y="195" width="26" height="18" rx="9" fill="#f43f5e"/><rect x="104" y="195" width="26" height="18" rx="9" fill="#f43f5e"/>
      <rect x="70" y="208" width="26" height="6" rx="3" fill="#fff"/><rect x="104" y="208" width="26" height="6" rx="3" fill="#fff"/>
      <g className="howdi-mascot-body">
        <path d="M55 90C55 50 80 40 100 40s45 10 45 50c0 55-5 100-45 100S55 145 55 90Z" fill={`url(#${id}-body)`}/>
        <path d="M70 120c0-15 15-20 30-20s30 5 30 20c0 40-10 60-30 60s-30-20-30-60Z" fill={`url(#${id}-belly)`}/>
        <path d="M60 95q40 15 80 0 5 10 0 17-40 16-80 0-5-7 0-17Z" fill={`url(#${id}-scarf)`}/>
        <ellipse cx="73" cy="85" rx="8" ry="5" fill="#fb7185" opacity=".8"/><ellipse cx="127" cy="85" rx="8" ry="5" fill="#fb7185" opacity=".8"/>
        <g className="howdi-mascot-eyes"><circle cx="82" cy="74" r="8" fill="#0f172a"/><circle cx="84" cy="72" r="3" fill="#fff"/><circle cx="118" cy="74" r="8" fill="#0f172a"/><circle cx="120" cy="72" r="3" fill="#fff"/></g>
        <path d="M94 84q6 6 12 0" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round"/>
        <g className="howdi-mascot-cover" aria-hidden="true"><path d="M65 70q13-19 30-4l-4 18q-14-2-21 9-8-9-5-23Z" fill={`url(#${id}-body)`}/><path d="M135 70q-13-19-30-4l4 18q14-2 21 9 8-9 5-23Z" fill={`url(#${id}-body)`}/><circle cx="75" cy="76" r="5" fill="#a78bfa"/><circle cx="125" cy="76" r="5" fill="#a78bfa"/></g>
        <g className="howdi-mascot-hand howdi-mascot-hand-left"><path d="M56 115c-16 3-26 20-18 35 6 2 16-8 20-20Z" fill={`url(#${id}-body)`}/></g>
        <g className="howdi-mascot-hand howdi-mascot-hand-right"><path d="M144 115c16 3 26 20 18 35-6 2-16-8-20-20Z" fill={`url(#${id}-body)`}/></g>
      </g>
    </svg>
  </div>;
}

export function FlowBackdrop() { return <div className="fhv-landscape" aria-hidden="true"><i className="fhv-cloud cloud-one"/><i className="fhv-cloud cloud-two"/><i className="fhv-sun"/><i className="fhv-hill hill-back"/><i className="fhv-hill hill-front"/><i className="fhv-ground"/></div>; }

export function FounderDesktopHeader({ onOpenNative = () => {}, user = null, theme = "light", onThemeChange }) {
  return <header className="fhv-header" aria-label="HOWDI global utilities">
    <a className="fhv-brand" href="/" onClick={event => { event.preventDefault(); onOpenNative("home"); }} aria-label="HOWDI Home"><HowdiMark size={34}/><b>howdi</b></a>
    <nav className="fhv-utilities" aria-label="Global utilities">
      {UTILITIES.map(([label, area, icon]) => area === "hpay"
        ? <span key={area} className="fhv-utility disabled" aria-disabled="true" title="HPay transactions are disabled"><HowdiIcon name={icon}/><span>{label}</span></span>
        : <button key={area} className="fhv-utility" type="button" onClick={() => onOpenNative(area)} aria-label={label === "Location" ? "Location unavailable" : label} title={label === "Location" ? "Location unavailable" : label}><HowdiIcon name={icon}/><span>{label}</span>{label === "Location" && <small>Not set</small>}{label === "Profile" && user?.public_username && user.public_username !== "undefined" && user.public_username !== "null" && <em>@{String(user.public_username).replace(/^@/, '')}</em>}</button>)}
      <button type="button" className="fhv-theme" onClick={() => onThemeChange?.(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? "☾" : "☼"}</button>
    </nav>
  </header>;
}

export function FounderPillarDock({ active = "Connect", onOpenNative = () => {} }) {
  return <nav className="fhv-dock" aria-label="HOWDI pillars">
    {PILLARS.map((label, index) => <button key={label} type="button" className={`${active === label ? "active" : ""} ${index === 2 ? "spark" : ""}`} onClick={() => onOpenNative(DESTINATIONS[label])} aria-current={active === label ? "page" : undefined}>
      <HowdiIcon name={ICON[label]} size={22}/><span>{label}</span>
    </button>)}
  </nav>;
}
