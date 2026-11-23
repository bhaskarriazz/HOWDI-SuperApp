import { useState } from "react";
import "./founder-onboarding-home.css";

const PILLARS = Object.freeze(["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
const DESTINATIONS = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });
const UTILITIES = Object.freeze([["Search", "search", "⌕"], ["Ask HOWDI", "spark", "✦"], ["Location", "location", "⌖"], ["Notifications", "notifications", "♧"], ["Cart", "cart", "▣"], ["HPay", "hpay", "₹"], ["Profile", "profile", "●"]]);
const DESCRIPTIONS = Object.freeze({
  Connect: ["Friends, conversations and communities", "Posts, Stories, Vibe and trusted local circles"],
  Shop: ["Handmade goods and local merchants", "Pharmacy listings remain prohibited"],
  Spark: ["Ask HOWDI", "Voice assistance, search and useful discoveries"],
  Move: ["Rides and safer travel", "Women Special stays unavailable unless an eligible driver can be verified; no fallback is offered"],
  Work: ["Find work and services", "Local skilled workers and opportunities"],
  Learn: ["Courses and learning", "Learning paths and course discovery"],
});
const ICON = { Connect: "♧", Shop: "▣", Spark: "✦", Move: "⌖", Work: "▤", Learn: "⌂" };

function HowdiMark({ size = 42 }) {
  return <span className="fhv-mark" style={{ width: size, height: size }} aria-hidden="true"><svg viewBox="0 0 48 48"><defs><linearGradient id="fhv-mark-blue" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#33b5f5"/><stop offset="1" stopColor="#0565b7"/></linearGradient></defs><rect width="48" height="48" rx="14" fill="url(#fhv-mark-blue)"/><path d="M14 10h7v12c5-3 9-7 12-12l5 3c-4 7-8 13-9 22h-7V25c-4 3-8 7-11 12l-5-3c4-7 7-15 8-24Z" fill="white"/></svg></span>;
}

function Companion({ small = false, aura = "blue" }) {
  return <div className={`fhv-companion ${small ? "small" : ""} aura-${aura}`} role="img" aria-label="HOWDI companion"><i/><i/><b/></div>;
}

function FlowBackdrop() { return <div className="fhv-landscape" aria-hidden="true"><i className="fhv-cloud cloud-one"/><i className="fhv-cloud cloud-two"/><i className="fhv-sun"/><i className="fhv-hill hill-back"/><i className="fhv-hill hill-front"/><i className="fhv-ground"/></div>; }

function FounderDesktopHeader({ onOpenNative, user, theme, onThemeChange }) {
  return <header className="fhv-header" aria-label="HOWDI global utilities">
    <button className="fhv-brand" type="button" aria-label="HOWDI Home" onClick={() => onOpenNative?.("home")}><HowdiMark size={34}/><b>howdi</b></button>
    <nav className="fhv-utilities" aria-label="Global utilities">
      {UTILITIES.map(([label, area, icon]) => area === "hpay"
        ? <span key={area} className="fhv-utility disabled" aria-disabled="true" title="HPay transactions are disabled"><i>{icon}</i><span>{label}</span></span>
        : <button key={area} className="fhv-utility" type="button" onClick={() => onOpenNative?.(area)} aria-label={label}><i aria-hidden="true">{icon}</i><span>{label}</span>{label === "Location" && <small>Khammam · pilot</small>}{label === "Profile" && user?.public_username && <em>@{user.public_username}</em>}</button>)}
      <button type="button" className="fhv-theme" onClick={() => onThemeChange?.(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? "☾" : "☼"}</button>
    </nav>
  </header>;
}

function FounderPillarDock({ active = "Connect", onOpenNative }) {
  return <nav className="fhv-dock" aria-label="HOWDI pillars">
    {PILLARS.map((label, index) => <button key={label} type="button" className={`${active === label ? "active" : ""} ${index === 2 ? "spark" : ""}`} onClick={() => onOpenNative?.(DESTINATIONS[label])} aria-current={active === label ? "page" : undefined}>
      <i aria-hidden="true">{["♧", "▣", "✦", "⌖", "▤", "⌂"][index]}</i><span>{label}</span>
    </button>)}
  </nav>;
}

export default function FounderDesktopHome({ user, theme = "light", selected = [], aura = "blue", nickname = "Ask HOWDI", onThemeChange, onOpenNative, onEditPreferences, onSignOut, notice = "", onDismissNotice }) {
  const [active, setActive] = useState("Connect");
  const open = (area) => {
    const pillar = PILLARS.find((item) => DESTINATIONS[item] === area);
    if (pillar) setActive(pillar);
    onOpenNative?.(area);
  };
  return <div className={`fhv-root ${theme === "dark" ? "dark" : ""}`} data-howdi-home-source="cw2-desktop-v3">
    <FlowBackdrop/>
    <FounderDesktopHeader user={user} theme={theme} onThemeChange={onThemeChange} onOpenNative={open}/>
    <main className="fhv-content screen-home">
      <div className="fhv-home">
        <section className="fhv-home-welcome"><div><span className="fhv-eyebrow">YOUR HOWDI</span><h1>Welcome, {String(user?.name || "HOWDI member").trim().split(/\s+/)[0]}</h1><p>Your existing HOWDI areas are ready where their account and service contracts are available.</p></div><Companion small aura={aura}/></section>
        <div className="fhv-home-body">
          <section className="fhv-home-pillars"><header><div><span className="fhv-eyebrow">ALL SIX PILLARS</span><h2>Open a HOWDI area</h2></div><button type="button" className="fhv-link" onClick={() => open("profile")}>My Profile</button></header>
            <div className="fhv-home-grid">{PILLARS.map((label) => <article key={label}><div className={`fhv-pillar-icon icon-${label.toLowerCase()}`}>{ICON[label]}</div><h3>{label}</h3><p>{DESCRIPTIONS[label][0]}. {DESCRIPTIONS[label][1]}</p><button type="button" onClick={() => open(DESTINATIONS[label])}>Open {label} <span aria-hidden="true">→</span></button></article>)}</div>
          </section>
          <aside className="fhv-home-side"><span className="fhv-eyebrow">MY HOWDI</span><h2>Account</h2><p>{user?.public_username ? `@${user.public_username}` : "Public username not set"}</p><p>Companion: {nickname || "Ask HOWDI"}</p><p>Prioritized: {selected.length ? selected.join(", ") : "Explore all six pillars"}</p><button type="button" onClick={onEditPreferences}>Edit setup preferences</button><button type="button" className="fhv-logout" onClick={onSignOut}>Sign out</button></aside>
        </div>
      </div>
    </main>
    <FounderPillarDock active={active} onOpenNative={open}/>
    {notice && <div className="fhv-notice" role="alert"><span>{notice}</span><button type="button" aria-label="Dismiss message" onClick={onDismissNotice}>×</button></div>}
  </div>;
}
