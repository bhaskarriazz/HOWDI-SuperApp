import { useEffect, useId, useRef, useState } from "react";
import "./founder-onboarding-home.css";
import "./founder-onboarding-steps.css";
import HowdiIcon from "../../components/HowdiIcon.jsx";
import HowdiRibbonMark from "../../components/HowdiRibbonMark.jsx";
import { HowdiAssistantCharacter } from "./HowdiOnboardingArt.jsx";

// Selectively extracted from CW2's FounderOnboardingHome at 7650db3 so the
// authenticated host can reuse its approved desktop header, backdrop and dock.
export const PILLARS = Object.freeze(["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
export const DESTINATIONS = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });
const UTILITIES = Object.freeze([["Search", "search", "search"], ["Notifications", "notifications", "bell"], ["HPay", "hpay", "wallet"], ["My HOWDI", "myhowdi", "user"]]);
export const ICON = Object.freeze({ Connect: "connect", Shop: "shop", Spark: "spark", Move: "move", Work: "works", Learn: "learn" });

export function HowdiMark({ size = 42 }) {
  return <HowdiRibbonMark size={size} label="" />;
}

function safeAvatarUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^(https?:\/\/|\/|data:image\/)/i.test(s)) return s;
  return "";
}

function HowdiCurvedRailBackdrop() {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const uid = rawId || "hdr";
  const curvePath = "M 184 0 C 214 0, 218 46, 210 100 C 198 184, 174 282, 174 395 C 174 508, 214 615, 212 748 C 210 832, 198 892, 168 900";
  const clipShape = `${curvePath} L 0 900 L 0 0 Z`;
  return (
    <>
      <svg className="fhv-wave-svg fhv-wave-light" viewBox="0 0 240 900" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`wl-fill-${uid}`} x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#DCEEFF" stopOpacity="0.96" />
            <stop offset="46%" stopColor="#F4F6FF" stopOpacity="0.98" />
            <stop offset="100%" stopColor="#E6DCFF" stopOpacity="0.96" />
          </linearGradient>
          <radialGradient id={`wl-orb1-${uid}`} cx="42%" cy="12%" r="54%">
            <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.46" />
            <stop offset="60%" stopColor="#A5B4FC" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`wl-orb2-${uid}`} cx="32%" cy="76%" r="58%">
            <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.44" />
            <stop offset="60%" stopColor="#93C5FD" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`wl-edge-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.5" />
            <stop offset="8%" stopColor="#38BDF8" stopOpacity="1" />
            <stop offset="36%" stopColor="#3B82F6" stopOpacity="1" />
            <stop offset="70%" stopColor="#7C3AED" stopOpacity="1" />
            <stop offset="93%" stopColor="#38BDF8" stopOpacity="1" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.45" />
          </linearGradient>
          <filter id={`wl-glow-${uid}`} x="-35%" y="-8%" width="175%" height="116%">
            <feGaussianBlur stdDeviation="6.5" />
          </filter>
          <clipPath id={`wl-clip-${uid}`}>
            <path d={clipShape} />
          </clipPath>
        </defs>
        <g clipPath={`url(#wl-clip-${uid})`}>
          <rect x="0" y="0" width="240" height="900" fill={`url(#wl-fill-${uid})`} />
          <rect x="0" y="0" width="240" height="900" fill={`url(#wl-orb1-${uid})`} />
          <rect x="0" y="0" width="240" height="900" fill={`url(#wl-orb2-${uid})`} />
        </g>
        <path d={curvePath} fill="none" stroke={`url(#wl-edge-${uid})`} strokeWidth="11" strokeLinecap="round" opacity="0.34" filter={`url(#wl-glow-${uid})`} />
        <path d={curvePath} fill="none" stroke={`url(#wl-edge-${uid})`} strokeWidth="2.2" strokeLinecap="round" opacity="0.88" />
      </svg>

      <svg className="fhv-wave-svg fhv-wave-dark" viewBox="0 0 240 900" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`wd-fill-${uid}`} x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#071029" />
            <stop offset="48%" stopColor="#101B46" />
            <stop offset="100%" stopColor="#19133F" />
          </linearGradient>
          <radialGradient id={`wd-orb1-${uid}`} cx="44%" cy="13%" r="55%">
            <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.46" />
            <stop offset="55%" stopColor="#2563EB" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0B1226" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`wd-orb2-${uid}`} cx="32%" cy="76%" r="58%">
            <stop offset="0%" stopColor="#7C3AED" stopOpacity="0.48" />
            <stop offset="55%" stopColor="#2563EB" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#0B1226" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`wd-edge-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.55" />
            <stop offset="8%" stopColor="#38BDF8" stopOpacity="1" />
            <stop offset="36%" stopColor="#3B82F6" stopOpacity="1" />
            <stop offset="70%" stopColor="#A855F7" stopOpacity="1" />
            <stop offset="93%" stopColor="#38BDF8" stopOpacity="1" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.5" />
          </linearGradient>
          <filter id={`wd-glow-${uid}`} x="-35%" y="-8%" width="175%" height="116%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
          <clipPath id={`wd-clip-${uid}`}>
            <path d={clipShape} />
          </clipPath>
        </defs>
        <g clipPath={`url(#wd-clip-${uid})`}>
          <rect x="0" y="0" width="240" height="900" fill={`url(#wd-fill-${uid})`} />
          <rect x="0" y="0" width="240" height="900" fill={`url(#wd-orb1-${uid})`} />
          <rect x="0" y="0" width="240" height="900" fill={`url(#wd-orb2-${uid})`} />
        </g>
        <path d={curvePath} fill="none" stroke={`url(#wd-edge-${uid})`} strokeWidth="13" strokeLinecap="round" opacity="0.56" filter={`url(#wd-glow-${uid})`} />
        <path d={curvePath} fill="none" stroke={`url(#wd-edge-${uid})`} strokeWidth="2.4" strokeLinecap="round" opacity="0.98" />
      </svg>
    </>
  );
}

export function Companion({ small = false, aura = "blue", className = "fhv-companion", state = "idle", onClick }) {
  return <HowdiAssistantCharacter styleKey={aura} size={small ? "small" : "lg"} state={state} className={className} onClick={onClick} />;
}

export function FlowBackdrop() { return <div className="fhv-landscape" aria-hidden="true"><i className="fhv-cloud cloud-one"/><i className="fhv-cloud cloud-two"/><i className="fhv-sun"/><i className="fhv-hill hill-back"/><i className="fhv-hill hill-front"/><i className="fhv-ground"/></div>; }

export function FounderDesktopHeader({ onOpenNative = () => {}, user = null, theme = "light", onThemeChange }) {
  const [searchQ, setSearchQ] = useState("");
  const searchInputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        const tag = String(event.target?.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || event.target?.isContentEditable) return;
        if (searchInputRef.current) {
          event.preventDefault();
          searchInputRef.current.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const avatarImg = safeAvatarUrl(user?.profile_image || user?.avatar_url);
  const rawHandle = user?.public_username && user.public_username !== "undefined" && user.public_username !== "null"
    ? String(user.public_username).replace(/^@/, "")
    : "";
  const rawName = user?.name && user.name !== "undefined" && user.name !== "null" ? String(user.name).trim() : "";
  const initialChar = (rawName || rawHandle || "H").slice(0, 1).toUpperCase();

  return <header className="fhv-header" aria-label="HOWDI global utilities">
    <a className="fhv-brand" href="/" onClick={event => { event.preventDefault(); onOpenNative("home"); }} aria-label="HOWDI Home"><HowdiMark size={34}/><b>HOWDI</b></a>
    <nav className="fhv-utilities" aria-label="Global utilities">
      {UTILITIES.map(([label, area, icon]) => area === "hpay"
        ? <span key={area} className="fhv-utility disabled fhv-hpay" aria-disabled="true" title="HPay transactions are disabled in beta"><HowdiIcon name={icon}/><span>{label}</span></span>
        : area === "search"
        ? <form key={area} className="fhv-search" role="search" onSubmit={(e) => { e.preventDefault(); onOpenNative(area, searchQ.trim()); }}>
            <button type="submit" className="fhv-search-btn" aria-label={label} title={label}><HowdiIcon name={icon}/></button>
            <input ref={searchInputRef} name="q" type="search" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search people, products, services…" aria-label="Search HOWDI" autoComplete="off" />
            <kbd className="fhv-kbd" aria-hidden="true">⌘ K</kbd>
          </form>
        : (area === "myhowdi" || area === "profile" || area === "account")
        ? <button key={area} className="fhv-utility fhv-account howdi-global-account" type="button" onClick={() => onOpenNative("myhowdi")} aria-label={rawHandle ? `My HOWDI (@${rawHandle})` : "My HOWDI"} title={rawHandle ? `My HOWDI (@${rawHandle})` : "My HOWDI"}>
            <span className="fhv-avatar" aria-hidden="true">{avatarImg ? <img src={avatarImg} alt="" /> : initialChar}</span>
            <span className="fhv-account-copy"><b>My HOWDI</b>{rawHandle && <em>@{rawHandle}</em>}</span>
            <svg className="fhv-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        : <button key={area} className="fhv-utility fhv-bell" type="button" onClick={() => onOpenNative(area)} aria-label={label} title={label}><HowdiIcon name={icon}/><span>{label}</span></button>)}
      <button type="button" className="fhv-theme" onClick={() => onThemeChange?.(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`} title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? "☾" : "☼"}</button>
    </nav>
  </header>;
}

export function FounderPillarDock({ active = "Connect", onOpenNative = () => {} }) {
  return <nav className="fhv-dock howdi-dock-v2" aria-label="HOWDI pillars">
    <HowdiCurvedRailBackdrop />
    {PILLARS.map((label, index) => <button key={label} type="button" className={`${active === label ? "active is-active" : ""} ${index === 2 ? "spark" : ""}`} onClick={() => onOpenNative(DESTINATIONS[label])} aria-current={active === label ? "page" : undefined} data-destination={DESTINATIONS[label]}>
      <i className="fhv-pill-ic" aria-hidden="true"><HowdiIcon name={ICON[label]} size={20}/></i><span>{label}</span>
    </button>)}
  </nav>;
}
