import React from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import { resolveWorkspaceItems } from "./howdiWorkspaceLauncher.js";
import "./HowdiWorkspaceLauncher.css";

export default function HowdiWorkspaceLauncher({
  roles = [],
  onOpenWorkspace,
  onOpenRoles,
  lang = "en",
  className = "",
}) {
  const workspaces = resolveWorkspaceItems(roles, lang);
  const isTelugu = lang === "te";

  if (!workspaces.length) {
    return (
      <section
        className={`howdi-ws-card howdi-ws-empty-card ${className}`}
        aria-labelledby="howdi-ws-explore-title"
        data-howdi-workspace-launcher
      >
        <div className="howdi-ws-empty-content">
          <span className="howdi-ws-empty-icon" aria-hidden="true">
            <HowdiIcon name="spark" size={24} />
          </span>
          <div className="howdi-ws-empty-text">
            <h3 id="howdi-ws-explore-title">
              {isTelugu
                ? "మీ వ్యాపారాన్ని లేదా సర్వీసులను ప్రారంభించండి"
                : "Start your business or offer services"}
            </h3>
            <p>
              {isTelugu
                ? "HOWDI లో ధృవీకరించబడిన ప్రొవైడర్‌గా మారి కస్టమర్లను పొందండి."
                : "Become a verified seller, worker, teacher or creator on HOWDI."}
            </p>
          </div>
        </div>
        {onOpenRoles && (
          <button
            type="button"
            className="howdi-ws-btn howdi-ws-btn-soft"
            onClick={onOpenRoles}
          >
            {isTelugu ? "రోల్స్ చూడండి · Explore Roles" : "Explore Roles"}
          </button>
        )}
      </section>
    );
  }

  return (
    <section
      className={`howdi-ws-card ${className}`}
      aria-labelledby="howdi-ws-title"
      data-howdi-workspace-launcher
    >
      <header className="howdi-ws-header">
        <div className="howdi-ws-title-wrap">
          <span className="howdi-ws-header-icon" aria-hidden="true">
            <HowdiIcon name="grid" size={20} />
          </span>
          <h2 id="howdi-ws-title">
            {isTelugu ? "నా వర్క్‌స్పేస్‌లు & నిర్వహణ" : "My Workspaces & Management"}
          </h2>
        </div>
        {onOpenRoles && (
          <button
            type="button"
            className="howdi-ws-manage-link"
            onClick={onOpenRoles}
            aria-label={isTelugu ? "అన్ని రోల్స్ నిర్వహించండి" : "Manage all roles"}
          >
            {isTelugu ? "రోల్స్ నిర్వహణ" : "Manage roles"}
          </button>
        )}
      </header>

      <div className="howdi-ws-grid" role="list">
        {workspaces.map((item) => (
          <div key={item.key} className="howdi-ws-item" role="listitem">
            <div className="howdi-ws-item-header">
              <span
                className={`howdi-ws-icon howdi-ws-icon-${item.role.toLowerCase()}`}
                aria-hidden="true"
              >
                <HowdiIcon name={item.icon} size={22} />
              </span>
              <span className="howdi-ws-badge">{item.badgeLabel}</span>
            </div>
            <div className="howdi-ws-item-body">
              <h3 className="howdi-ws-item-title">{item.title}</h3>
              <p className="howdi-ws-item-sub">{item.subtitle}</p>
            </div>
            <button
              type="button"
              className="howdi-ws-btn howdi-ws-btn-primary"
              onClick={() => onOpenWorkspace && onOpenWorkspace(item)}
              aria-label={`${item.action}: ${item.title}`}
            >
              <span>{item.action}</span>
              <HowdiIcon name="chev" size={16} className="howdi-ws-chev" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
