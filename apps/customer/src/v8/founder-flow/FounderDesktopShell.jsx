import "./founder-onboarding-home.css";
import "./founder-onboarding-steps.css";
import HowdiIcon from "../../components/HowdiIcon.jsx";
import HowdiRibbonMark from "../../components/HowdiRibbonMark.jsx";
import { HowdiAssistantCharacter } from "./HowdiOnboardingArt.jsx";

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
  return <HowdiAssistantCharacter styleKey={aura} size={small ? "small" : "lg"} state={state} className={className} onClick={onClick} />;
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
