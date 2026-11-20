// HOWDI Connect — Zen V2 Profile Editor (founder-approved Zen V2 visual language, C19 Connect Profile parity).
// Modernizes the legacy hc110 inline editor into a responsive, accessible, dark-mode ready Zen V2 modal sheet.
// Preserves all backend contracts for PUT /api/connect/profile/me and all existing identity state fields.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "../../components/useModalFocus.js";
import { Ico } from "./ProfileV2.jsx";
import "./profile-editor-v2.css";

const CATEGORIES = [
  "GENERAL", "EDUCATION", "STUDENT", "INSTITUTE", "SERVICE_JOB",
  "BUSINESS", "CREATOR", "TECHNOLOGY", "AI", "QUANTUM_COMPUTING",
  "PUBLIC_AFFAIRS", "POLITICS", "HEALTH", "ARTS", "MUSIC",
  "COMEDY", "TRAVEL", "SPORTS", "SCIENCE", "FINANCE", "SOCIAL_IMPACT"
];

const PROFILE_TYPES = [
  { value: "PERSONAL", label: "Personal" },
  { value: "PROFESSIONAL", label: "Professional" },
  { value: "CREATOR", label: "Content Creator" },
  { value: "INSTITUTION", label: "Institution" },
  { value: "STUDENT", label: "Student" },
  { value: "ORGANIZATION", label: "Organization" }
];

const AVAILABILITY_OPTIONS = [
  { value: "AVAILABLE", label: "Available" },
  { value: "BUSY", label: "Busy" },
  { value: "DO_NOT_DISTURB", label: "Do not disturb" },
  { value: "AWAY", label: "Away" },
  { value: "OPEN_TO_WORK", label: "Open to work" },
  { value: "HIRING", label: "Hiring" },
  { value: "OPEN_TO_COLLAB", label: "Open to collaborate" }
];

const VISIBILITY_OPTIONS = [
  { value: "EVERYONE", label: "Everyone" },
  { value: "FOLLOWERS", label: "Followers only" },
  { value: "NO_ONE", label: "Do not record / No one" }
];

const FOLLOWER_LIST_OPTIONS = [
  { value: "EVERYONE", label: "Everyone" },
  { value: "FOLLOWERS", label: "Followers only" },
  { value: "ONLY_ME", label: "Only me" }
];

const CONTACT_PERMISSIONS = [
  { value: "EVERYONE", label: "Everyone" },
  { value: "FOLLOWERS", label: "Followers" },
  { value: "FOLLOWING", label: "People I follow" },
  { value: "NO_ONE", label: "No one" }
];

const SOCIAL_KEYS = [
  ["website", "Website"],
  ["linkedin", "LinkedIn"],
  ["youtube", "YouTube"],
  ["instagram", "Instagram"],
  ["x", "X / Twitter"]
];

const CameraIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
    <circle cx="12" cy="13" r="4"/>
  </svg>
);

export default function ProfileEditorV2({
  open,
  onClose,
  onSave,
  saving = false,
  error = "",
  values = {},
  setters = {},
  readImageFile,
  categoryLabel = (v) => String(v || "").replace(/_/g, " ")
}) {
  const modalRef = useModalFocus();
  const avatarInputRef = useRef(null);
  const coverInputRef = useRef(null);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !saving) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (file && typeof readImageFile === "function") {
      readImageFile(file, setters.setAvatarData, 3);
    }
  };

  const handleCoverChange = (e) => {
    const file = e.target.files?.[0];
    if (file && typeof readImageFile === "function") {
      readImageFile(file, setters.setCoverData, 6);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!saving && typeof onSave === "function") {
      onSave();
    }
  };

  return createPortal(
    <div
      className="pve-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose?.();
        }
      }}
    >
      <div
        className="pve-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pve-dialog-title"
        ref={modalRef}
      >
        <header className="pve-header">
          <div className="pve-header-text">
            <span className="pve-eyebrow">HOWDI IDENTITY</span>
            <h2 id="pve-dialog-title" className="pve-title">Edit Connect profile</h2>
          </div>
          <div className="pve-header-actions">
            <button
              type="submit"
              form="pve-profile-form"
              className="pve-btn pve-btn-primary pve-btn-sm"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              className="pve-close-btn"
              onClick={onClose}
              aria-label="Close profile editor"
              disabled={saving}
            >
              {Ico.close}
            </button>
          </div>
        </header>

        {error && <div className="pve-alert-err" role="alert">{error}</div>}

        <form id="pve-profile-form" onSubmit={handleSubmit} className="pve-form-wrapper">
          <div className="pve-body">
            {/* Visual Media Section: Cover & Avatar */}
            <section className="pve-card pve-media-card">
              <div className="pve-cover-preview">
                {values.coverData ? (
                  <img src={values.coverData} alt="Cover preview" className="pve-cover-img" />
                ) : (
                  <div className="pve-cover-placeholder">
                    <span>Add a cover banner to personalise your profile</span>
                  </div>
                )}
                <div className="pve-cover-actions">
                  <button
                    type="button"
                    className="pve-pill-btn"
                    onClick={() => coverInputRef.current?.click()}
                  >
                    <CameraIcon />
                    <span>{values.coverData ? "Change cover" : "Add cover"}</span>
                  </button>
                  {values.coverData && (
                    <button
                      type="button"
                      className="pve-pill-btn pve-pill-danger"
                      onClick={() => setters.setCoverData?.("")}
                    >
                      Remove
                    </button>
                  )}
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={handleCoverChange}
                  />
                </div>
              </div>

              <div className="pve-avatar-row">
                <div className="pve-avatar-preview-wrap">
                  <div className="pve-avatar-preview">
                    {values.avatarData ? (
                      <img src={values.avatarData} alt="Avatar preview" />
                    ) : (
                      <span className="pve-avatar-initial">
                        {String(values.headline || "H").charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="pve-avatar-badge-btn"
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Change profile photo"
                    title="Change profile photo"
                  >
                    <CameraIcon />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={handleAvatarChange}
                  />
                </div>
                <div className="pve-avatar-meta">
                  <b>Profile photo</b>
                  <p>Recommended 1:1 ratio, under 3 MB</p>
                  {values.avatarData && (
                    <button
                      type="button"
                      className="pve-text-btn pve-text-danger"
                      onClick={() => setters.setAvatarData?.("")}
                    >
                      Remove photo
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Public Username / Handle Card */}
            <section className="pve-card">
              <h3 className="pve-card-title">Public identity</h3>
              <label className="pve-field">
                <span className="pve-label">Public username (@handle)</span>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <span style={{ position: "absolute", left: 14, fontWeight: 700, color: "var(--pve-muted, #94a3b8)", fontSize: 16, pointerEvents: "none" }}>@</span>
                  <input
                    type="text"
                    className="pve-input"
                    style={{ paddingLeft: 34, fontWeight: 600 }}
                    value={values.publicUsername ?? ""}
                    onChange={(e) => setters.setPublicUsername?.(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, "").slice(0, 30))}
                    placeholder="username"
                    maxLength={30}
                    autoCapitalize="none"
                    autoComplete="username"
                    spellCheck="false"
                  />
                </div>
                <small className="pve-field-hint">Your unique @username (3–30 characters: letters, numbers, dot or underscore). This is how others discover and tag you.</small>
              </label>
            </section>

            {/* Profile Identity Card — Conditional based on Profile Type */}
            <section className="pve-card">
              <h3 className="pve-card-title">Profile identity</h3>
              <div className="pve-grid-2">
                <label className="pve-field">
                  <span className="pve-label">Profile type</span>
                  <select
                    className="pve-select"
                    value={values.profileType}
                    onChange={(e) => {
                      const newType = e.target.value;
                      setters.setProfileType?.(newType);
                      // Auto-tune category if not set
                      if (newType === "STUDENT" && !values.professionalCategory) {
                        setters.setProfessionalCategory?.("EDUCATION");
                      }
                    }}
                  >
                    {PROFILE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>

                {values.profileType !== "PERSONAL" && (
                  <label className="pve-field">
                    <span className="pve-label">Category</span>
                    <select
                      className="pve-select"
                      value={values.professionalCategory}
                      onChange={(e) => setters.setProfessionalCategory?.(e.target.value)}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {categoryLabel(c)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Conditional Continuation Fields Based on Role / Profile Type */}
              {values.profileType === "STUDENT" && (
                <div className="pve-grid-2">
                  <label className="pve-field">
                    <span className="pve-label">School / College / Institute</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.organizationName}
                      onChange={(e) => setters.setOrganizationName?.(e.target.value)}
                      placeholder="e.g. Hyderabad Public School, IIT Delhi…"
                    />
                  </label>
                  <label className="pve-field">
                    <span className="pve-label">Grade / Class / Degree</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.professionTitle}
                      onChange={(e) => setters.setProfessionTitle?.(e.target.value)}
                      placeholder="e.g. 10th Standard, B.Tech CS Year 2…"
                    />
                  </label>
                </div>
              )}

              {(values.profileType === "PROFESSIONAL" || values.profileType === "CREATOR") && (
                <div className="pve-grid-2">
                  <label className="pve-field">
                    <span className="pve-label">{values.profileType === "CREATOR" ? "Creator title / specialty" : "Profession / Role"}</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.professionTitle}
                      onChange={(e) => setters.setProfessionTitle?.(e.target.value)}
                      placeholder={values.profileType === "CREATOR" ? "e.g. Tech Reviewer, Digital Artist…" : "e.g. Software Engineer, Doctor, Teacher…"}
                    />
                  </label>
                  <label className="pve-field">
                    <span className="pve-label">{values.profileType === "CREATOR" ? "Studio / Channel / Brand" : "Organization / Company"}</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.organizationName}
                      onChange={(e) => setters.setOrganizationName?.(e.target.value)}
                      placeholder={values.profileType === "CREATOR" ? "Channel or brand name (optional)" : "Company, hospital, school…"}
                    />
                  </label>
                </div>
              )}

              {(values.profileType === "INSTITUTION" || values.profileType === "ORGANIZATION") && (
                <div className="pve-grid-2">
                  <label className="pve-field">
                    <span className="pve-label">Organization / Institution Name</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.organizationName}
                      onChange={(e) => setters.setOrganizationName?.(e.target.value)}
                      placeholder="e.g. St. Jude High School, Green Valley Trust…"
                    />
                  </label>
                  <label className="pve-field">
                    <span className="pve-label">Your Representative Title</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.professionTitle}
                      onChange={(e) => setters.setProfessionTitle?.(e.target.value)}
                      placeholder="e.g. Principal, Director, Administrator…"
                    />
                  </label>
                </div>
              )}

              <label className="pve-field">
                <span className="pve-label">Headline</span>
                <input
                  type="text"
                  className="pve-input"
                  value={values.headline}
                  onChange={(e) => setters.setHeadline?.(e.target.value)}
                  placeholder="One line about you"
                />
              </label>

              <label className="pve-field">
                <span className="pve-label">About</span>
                <textarea
                  className="pve-textarea"
                  rows="3"
                  value={values.about}
                  onChange={(e) => setters.setAbout?.(e.target.value)}
                  placeholder="Tell HOWDI about your work, learning, ideas or community."
                />
              </label>
            </section>

            {/* Role-specific details Card */}
            {(values.profileType === "STUDENT" || values.profileType === "INSTITUTION" || values.profileType === "PROFESSIONAL" || values.profileType === "CREATOR" || values.profileType === "ORGANIZATION") && (
              <section className="pve-card">
                <h3 className="pve-card-title">
                  {values.profileType === "STUDENT"
                    ? "Student details"
                    : values.profileType === "INSTITUTION"
                    ? "Institution details"
                    : values.profileType === "CREATOR"
                    ? "Creator & service details"
                    : "Professional & service details"}
                </h3>
                {values.profileType === "STUDENT" && (
                  <div className="pve-grid-2">
                    <label className="pve-field">
                      <span className="pve-label">Student level</span>
                      <input
                        type="text"
                        className="pve-input"
                        value={values.studentLevel ?? ""}
                        onChange={(e) => setters.setStudentLevel?.(e.target.value)}
                        placeholder="Class 10, Undergraduate, Research scholar…"
                      />
                    </label>

                    <label className="pve-field">
                      <span className="pve-label">Institution type</span>
                      <input
                        type="text"
                        className="pve-input"
                        value={values.institutionType ?? ""}
                        onChange={(e) => setters.setInstitutionType?.(e.target.value)}
                        placeholder="School, College, Coaching, University…"
                      />
                    </label>
                  </div>
                )}

                {values.profileType === "INSTITUTION" && (
                  <label className="pve-field">
                    <span className="pve-label">Institution type</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.institutionType ?? ""}
                      onChange={(e) => setters.setInstitutionType?.(e.target.value)}
                      placeholder="School, College, Coaching, University…"
                    />
                  </label>
                )}

                {(values.profileType === "PROFESSIONAL" || values.profileType === "CREATOR" || values.profileType === "ORGANIZATION") && (
                  <div className="pve-grid-2">
                    <label className="pve-field">
                      <span className="pve-label">Service area</span>
                      <input
                        type="text"
                        className="pve-input"
                        value={values.serviceArea ?? ""}
                        onChange={(e) => setters.setServiceArea?.(e.target.value)}
                        placeholder="Bengaluru · Remote · Nationwide"
                      />
                    </label>

                    <label className="pve-field">
                      <span className="pve-label">Service / rate note</span>
                      <input
                        type="text"
                        className="pve-input"
                        value={values.serviceRateText ?? ""}
                        onChange={(e) => setters.setServiceRateText?.(e.target.value)}
                        placeholder="Available weekends · ₹500/hour…"
                      />
                    </label>
                  </div>
                )}
              </section>
            )}

            {/* Knowledge & interests Card */}
            <section className="pve-card">
              <h3 className="pve-card-title">Knowledge & interests</h3>
              <label className="pve-field">
                <span className="pve-label">Education focus</span>
                <input
                  type="text"
                  className="pve-input"
                  value={values.educationFocus}
                  onChange={(e) => setters.setEducationFocus?.(e.target.value)}
                  placeholder="NEET, coding, AI research, quantum computing…"
                />
              </label>

              <label className="pve-field">
                <span className="pve-label">Expertise</span>
                <textarea
                  className="pve-textarea"
                  rows="2"
                  value={values.expertise}
                  onChange={(e) => setters.setExpertise?.(e.target.value)}
                  placeholder="Skills, services, subjects, professional knowledge…"
                />
              </label>

              <label className="pve-field">
                <span className="pve-label">Interests</span>
                <textarea
                  className="pve-textarea"
                  rows="2"
                  value={values.interests}
                  onChange={(e) => setters.setInterests?.(e.target.value)}
                  placeholder="Education, AI, travel, politics, music, jobs…"
                />
              </label>
            </section>

            {/* Profile safety & visibility Card */}
            <section className="pve-card">
              <h3 className="pve-card-title">Profile safety & visibility</h3>
              <div className="pve-grid-2">
                <label className="pve-field">
                  <span className="pve-label">Profile visitors</span>
                  <select
                    className="pve-select"
                    value={values.visitorVisibility}
                    onChange={(e) => setters.setVisitorVisibility?.(e.target.value)}
                  >
                    {VISIBILITY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pve-field">
                  <span className="pve-label">Follower list</span>
                  <select
                    className="pve-select"
                    value={values.followerListVisibility}
                    onChange={(e) => setters.setFollowerListVisibility?.(e.target.value)}
                  >
                    {FOLLOWER_LIST_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="pve-grid-2">
                <label className="pve-field">
                  <span className="pve-label">Mentions</span>
                  <select
                    className="pve-select"
                    value={values.mentionPermission}
                    onChange={(e) => setters.setMentionPermission?.(e.target.value)}
                  >
                    <option value="EVERYONE">Everyone</option>
                    <option value="FOLLOWERS">Followers</option>
                    <option value="NO_ONE">No one</option>
                  </select>
                </label>

                <label className="pve-field">
                  <span className="pve-label">Profile tags</span>
                  <select
                    className="pve-select"
                    value={values.tagPermission}
                    onChange={(e) => setters.setTagPermission?.(e.target.value)}
                  >
                    <option value="EVERYONE">Everyone</option>
                    <option value="FOLLOWERS">Followers</option>
                    <option value="NO_ONE">No one</option>
                  </select>
                </label>
              </div>
            </section>

            {/* Status & visibility Card */}
            <section className="pve-card">
              <h3 className="pve-card-title">Status & availability</h3>
              <label className="pve-field">
                <span className="pve-label">Status message</span>
                <input
                  type="text"
                  className="pve-input"
                  value={values.statusMessage}
                  onChange={(e) => setters.setStatusMessage?.(e.target.value)}
                  placeholder="Working on something new…"
                />
              </label>

              <div className="pve-grid-2">
                <label className="pve-field">
                  <span className="pve-label">Availability</span>
                  <select
                    className="pve-select"
                    value={values.availability}
                    onChange={(e) => setters.setAvailability?.(e.target.value)}
                  >
                    {AVAILABILITY_OPTIONS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pve-field">
                  <span className="pve-label">Who can message</span>
                  <select
                    className="pve-select"
                    value={values.contactPermission}
                    onChange={(e) => setters.setContactPermission?.(e.target.value)}
                  >
                    {CONTACT_PERMISSIONS.map((cp) => (
                      <option key={cp.value} value={cp.value}>
                        {cp.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Toggles */}
              <div className="pve-toggles-grid">
                <label className={`pve-toggle-card ${!values.privateProfile ? "is-active" : ""}`}>
                  <input
                    type="checkbox"
                    className="pve-checkbox"
                    checked={!values.privateProfile}
                    onChange={(e) => setters.setPrivateProfile?.(!e.target.checked)}
                  />
                  <div className="pve-toggle-info">
                    <b>Public profile</b>
                    <small>Turn off for private profile.</small>
                  </div>
                </label>

                <label className={`pve-toggle-card ${values.discoverable ? "is-active" : ""}`}>
                  <input
                    type="checkbox"
                    className="pve-checkbox"
                    checked={values.discoverable}
                    onChange={(e) => setters.setDiscoverable?.(e.target.checked)}
                  />
                  <div className="pve-toggle-info">
                    <b>Discoverable</b>
                    <small>Appear in Connect search and recommendations.</small>
                  </div>
                </label>

                <label className={`pve-toggle-card ${values.activityVisible ? "is-active" : ""}`}>
                  <input
                    type="checkbox"
                    className="pve-checkbox"
                    checked={values.activityVisible}
                    onChange={(e) => setters.setActivityVisible?.(e.target.checked)}
                  />
                  <div className="pve-toggle-info">
                    <b>Activity / last seen</b>
                    <small>Show active now and last seen.</small>
                  </div>
                </label>

                <label className={`pve-toggle-card ${values.creatorMode ? "is-active" : ""}`}>
                  <input
                    type="checkbox"
                    className="pve-checkbox"
                    checked={values.creatorMode}
                    onChange={(e) => setters.setCreatorMode?.(e.target.checked)}
                  />
                  <div className="pve-toggle-info">
                    <b>Creator mode</b>
                    <small>Show creator identity and tools.</small>
                  </div>
                </label>

                <label className={`pve-toggle-card ${values.professionalMode ? "is-active" : ""}`}>
                  <input
                    type="checkbox"
                    className="pve-checkbox"
                    checked={values.professionalMode}
                    onChange={(e) => setters.setProfessionalMode?.(e.target.checked)}
                  />
                  <div className="pve-toggle-info">
                    <b>Professional mode</b>
                    <small>Highlight role, institute and expertise.</small>
                  </div>
                </label>
              </div>
            </section>

            {/* Links & Social Card */}
            <section className="pve-card">
              <h3 className="pve-card-title">Links & Portfolio</h3>
              <label className="pve-field">
                <span className="pve-label">Portfolio URL</span>
                <input
                  type="url"
                  className="pve-input"
                  value={values.portfolioUrl}
                  onChange={(e) => setters.setPortfolioUrl?.(e.target.value)}
                  placeholder="https://…"
                />
              </label>

              <div className="pve-grid-2">
                {SOCIAL_KEYS.map(([key, label]) => (
                  <label key={key} className="pve-field">
                    <span className="pve-label">{label}</span>
                    <input
                      type="text"
                      className="pve-input"
                      value={values.socialLinks?.[key] || ""}
                      onChange={(e) =>
                        setters.setSocialLinks?.((prev) => ({
                          ...prev,
                          [key]: e.target.value
                        }))
                      }
                      placeholder={key === "website" ? "https://mywebsite.com" : `@username or URL`}
                    />
                  </label>
                ))}
              </div>
            </section>
          </div>

          <footer className="pve-footer">
            <button
              type="button"
              className="pve-btn pve-btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="pve-btn pve-btn-primary"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save profile"}
            </button>
          </footer>
        </form>
      </div>
    </div>,
    document.body
  );
}
