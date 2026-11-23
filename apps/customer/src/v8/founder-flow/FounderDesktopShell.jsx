import "./founder-onboarding-home.css";

// Selectively extracted from CW2's FounderOnboardingHome at 7650db3 so the
// authenticated host can reuse its approved desktop header, backdrop and dock.
export const PILLARS = Object.freeze(["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
export const DESTINATIONS = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });
const UTILITIES = Object.freeze([["Search", "search", "⌕"], ["Ask HOWDI", "spark", "✦"], ["Location", "location", "⌖"], ["Notifications", "notifications", "♧"], ["Cart", "cart", "▣"], ["HPay", "hpay", "₹"], ["Profile", "profile", "●"]]);
export const ICON = Object.freeze({ Connect: "♧", Shop: "▣", Spark: "✦", Move: "⌖", Work: "▤", Learn: "⌂" });

export function HowdiMark({ size = 42 }) {
  return <span className="fhv-mark" style={{ width: size, height: size }} aria-hidden="true"><svg viewBox="0 0 48 48"><defs><linearGradient id="fhv-mark-blue" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#33b5f5"/><stop offset="1" stopColor="#0565b7"/></linearGradient></defs><rect width="48" height="48" rx="14" fill="url(#fhv-mark-blue)"/><path d="M14 10h7v12c5-3 9-7 12-12l5 3c-4 7-8 13-9 22h-7V25c-4 3-8 7-11 12l-5-3c4-7 7-15 8-24Z" fill="white"/></svg></span>;
}

export function Companion({ small = false, aura = "blue" }) {
  return <div className={`fhv-companion ${small ? "small" : ""} aura-${aura}`} role="img" aria-label="HOWDI companion"><i/><i/><b/></div>;
}

export function FlowBackdrop() { return <div className="fhv-landscape" aria-hidden="true"><i className="fhv-cloud cloud-one"/><i className="fhv-cloud cloud-two"/><i className="fhv-sun"/><i className="fhv-hill hill-back"/><i className="fhv-hill hill-front"/><i className="fhv-ground"/></div>; }

export function FounderDesktopHeader({ onOpenNative = () => {}, user = null, theme = "light", onThemeChange }) {
  return <header className="fhv-header" aria-label="HOWDI global utilities">
    <a className="fhv-brand" href="/" onClick={event => { event.preventDefault(); onOpenNative("home"); }} aria-label="HOWDI Home"><HowdiMark size={34}/><b>howdi</b></a>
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
    {PILLARS.map((label, index) => <button key={label} type="button" className={`${active === label ? "active" : ""} ${index === 2 ? "spark" : ""}`} onClick={() => onOpenNative(DESTINATIONS[label])} aria-current={active === label ? "page" : undefined}>
      <i aria-hidden="true">{["♧", "▣", "✦", "⌖", "▤", "⌂"][index]}</i><span>{label}</span>
    </button>)}
  </nav>;
}
