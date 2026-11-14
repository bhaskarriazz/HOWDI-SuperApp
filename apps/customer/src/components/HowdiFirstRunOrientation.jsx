import React, { useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import {
  DEFAULT_DISMISSAL_STORAGE_KEY,
  isOrientationDismissed,
  dismissOrientation,
  resolveOrientationPillars,
} from "./howdiFirstRunOrientation.js";
import "./HowdiFirstRunOrientation.css";

export default function HowdiFirstRunOrientation({
  locality = "Khammam",
  userHandle = "",
  onNavigate,
  onDismiss,
  storageKey = DEFAULT_DISMISSAL_STORAGE_KEY,
  initialLang = "en",
  className = "",
}) {
  const [dismissed, setDismissed] = useState(() => isOrientationDismissed(storageKey));
  const [lang, setLang] = useState(initialLang);

  if (dismissed) return null;

  const isTelugu = lang === "te";
  const items = resolveOrientationPillars(locality, lang);

  const handleDismiss = () => {
    dismissOrientation(storageKey);
    setDismissed(true);
    if (onDismiss) onDismiss();
  };

  const toggleLang = () => {
    setLang((prev) => (prev === "en" ? "te" : "en"));
  };

  return (
    <section
      className={`howdi-fro-card ${className}`}
      aria-labelledby="howdi-fro-title"
      data-howdi-first-run-orientation
    >
      <header className="howdi-fro-header">
        <div className="howdi-fro-welcome-row">
          <span className="howdi-fro-spark-icon" aria-hidden="true">
            <HowdiIcon name="spark" size={20} />
          </span>
          <div className="howdi-fro-title-group">
            <h2 id="howdi-fro-title">
              {isTelugu
                ? `స్వాగతం${userHandle ? `, @${userHandle}` : ""}! 🙏`
                : `Welcome to HOWDI${userHandle ? `, @${userHandle}` : ""}! 🙏`}
            </h2>
            <p className="howdi-fro-subtitle">
              {isTelugu
                ? `${locality} స్థానిక సూపర్ యాప్ — మీ రోజువారీ అవసరాలకు ఒకే వేదిక.`
                : `${locality} Local Super-App — Everything you need in one connected place.`}
            </p>
          </div>
        </div>

        <div className="howdi-fro-controls">
          <button
            type="button"
            className="howdi-fro-lang-toggle"
            onClick={toggleLang}
            aria-label={isTelugu ? "Switch to English" : "తెలుగుకు మారండి"}
          >
            {isTelugu ? "Eng" : "తెలుగు"}
          </button>
          <button
            type="button"
            className="howdi-fro-dismiss-btn"
            onClick={handleDismiss}
            aria-label={isTelugu ? "సందేశాన్ని తీసివేయండి" : "Dismiss welcome orientation"}
          >
            <HowdiIcon name="x" size={16} />
            <span className="howdi-fro-dismiss-text">{isTelugu ? "తీసివేయి" : "Dismiss"}</span>
          </button>
        </div>
      </header>

      <div className="howdi-fro-grid" role="list">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className="howdi-fro-item-btn"
            role="listitem"
            onClick={() => onNavigate && onNavigate(item.pillar)}
            aria-label={`${item.title}: ${item.subtitle}`}
          >
            <div className="howdi-fro-item-head">
              <span className={`howdi-fro-icon howdi-fro-icon-${item.key}`} aria-hidden="true">
                <HowdiIcon name={item.icon} size={22} />
              </span>
              <span className="howdi-fro-chip">{item.chipLabel}</span>
            </div>
            <div className="howdi-fro-item-text">
              <h3 className="howdi-fro-item-title">{item.title}</h3>
              <p className="howdi-fro-item-sub">{item.subtitle}</p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
