// Role Application View for Teacher, Institute, and Startup
import React, { useState } from "react";
import { V8Icon } from "../V8Shell";
import { Skel } from "../connect/common";
import { dayFormat } from "./learnApi";

const FORMS = {
  teacher: {
    title: "Teach on HOWDI",
    intro: "Share your practical skills with enthusiastic learners. HOWDI reviews each teacher application before courses can be published.",
    fields: [
      ["skill", "Primary skill / craft you teach", "e.g. Crochet & Amigurumi, Handloom Tailoring"],
      ["experience_years", "Years of hands-on experience", "", "num"],
      ["languages", "Languages you teach in", "e.g. Telugu, English, Hindi"],
      ["sample", "Teaching sample link or short description", "e.g. https://... or sample video link"],
      ["bio", "About you and your teaching style", "", "area"],
    ],
  },
  institute: {
    title: "Register your School or Institute",
    intro: "Verified educational institutions and colleges can offer structured batches, assign teachers, and manage attendance on HOWDI School OS.",
    fields: [
      ["org_name", "Organisation / School name", ""],
      ["org_type", "Organisation type", "", "org"],
      ["city", "City / Town", ""],
      ["pin_code", "Postal PIN code (6 digits)", "", "num"],
      ["registration_last4", "Registration number (last 4 characters only)", "e.g. 4821"],
      ["contact_role", "Your role at the organisation", "e.g. Principal, Head of Department"],
      ["seats", "Available student seats (optional)", "", "num"],
      ["about", "About your institution (optional)", "", "area"],
    ],
  },
  startup: {
    title: "Register your Startup",
    intro: "Verified startups can connect to skilled graduates, mentors, interns, and early customers.",
    fields: [
      ["startup_name", "Startup name", ""],
      ["stage", "Current stage", "", "stage"],
      ["sector", "Industry sector", "e.g. Handmade Craft, Sustainable Fashion"],
      ["city", "City", ""],
      ["website", "Website URL (https://…)", ""],
      ["looking_for", "What you're looking for", "e.g. Skilled makers, interns"],
      ["about", "About your startup (optional)", "", "area"],
    ],
  },
  pharmacy: {
    title: "Register your Pharmacy / Medical Establishment",
    intro: "Planned organisation onboarding for licensed retail pharmacies, clinics, and medical dispensaries.",
    isPlanned: true,
    fields: [
      ["org_name", "Pharmacy / Establishment name *", "e.g. HealthCare Chemist & Druggist"],
      ["license_no", "Drug License number (Form 20/21) *", "e.g. DL-20B-123456"],
      ["pharmacist_name", "Registered Pharmacist in Charge *", "Full legal name"],
      ["pharmacist_reg_no", "Pharmacy Council registration number *", "e.g. SPC-98765"],
      ["refrigeration_compliance", "Cold-chain storage (2°C – 8°C) verified?", "Yes / Inspected"],
      ["city", "City / District *", ""],
      ["pin_code", "Postal PIN code *", "6 digits"],
      ["about", "Brief description of establishment", "", "area"],
    ],
  },
};

const STATUS_MAP = {
  draft: ["muted", "Draft (Not submitted)"],
  submitted: ["warn", "With HOWDI for Review"],
  info_requested: ["bad", "Action Needed"],
  approved: ["ok", "Approved & Verified"],
  rejected: ["bad", "Not Approved"],
};

export function RoleApply({ role, application, formMeta, loading, error, onSave, onSubmit, onNavigate }) {
  const F = FORMS[role] || FORMS.teacher;
  const [fields, setFields] = useState(() => application?.fields || {});
  const [declaration, setDeclaration] = useState(() => Boolean(application?.declaration));
  const [saveErr, setSaveErr] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading) return <Skel h={360} r={16} />;

  const isEditable = !application || ["draft", "info_requested", "rejected"].includes(application.status);
  const statusInfo = application ? STATUS_MAP[application.status] || ["muted", application.status] : null;

  const handleFieldChange = (key, val) => {
    setFields((prev) => ({ ...prev, [key]: val }));
  };

  const handleSaveDraft = async () => {
    setBusy(true);
    setSaveErr("");
    setSaveSuccess("");
    const res = await onSave(fields, declaration);
    setBusy(false);
    if (!res.ok) {
      setSaveErr(res.message || res.error || "Failed to save application.");
    } else {
      setSaveSuccess("Application draft saved successfully.");
      setTimeout(() => setSaveSuccess(""), 2500);
    }
  };

  const handleSubmit = async () => {
    setBusy(true);
    setSaveErr("");
    setSaveSuccess("");
    // Ensure draft is saved first
    const saveRes = await onSave(fields, declaration);
    if (!saveRes.ok) {
      setBusy(false);
      setSaveErr(saveRes.message || saveRes.error || "Please fill in all required fields.");
      return;
    }
    const res = await onSubmit();
    setBusy(false);
    if (!res.ok) {
      setSaveErr(res.message || res.error || "Submission failed. Please check required fields.");
    } else {
      setSaveSuccess("Application submitted for HOWDI review!");
    }
  };

  return (
    <div className="v8l-role-apply-page">
      <button type="button" className="v8-link v8l-back" onClick={() => onNavigate("/me/roles")}>
        ← My Roles
      </button>

      <section className="v8-card v8w-block v8l-apply-card">
        <header className="v8l-teachhead">
          <div>
            <h1>{F.title}</h1>
            <p className="v8c-muted">{F.intro}</p>
          </div>
          {statusInfo && (
            <span className={`v8m-state ${statusInfo[0]}`}>
              <i />{statusInfo[1]}
            </span>
          )}
        </header>

        {F.isPlanned && (
          <div className="v8l-school-integration-notice" role="note" aria-label="Planned organisation notice">
            <strong>Medical / Pharmacy Onboarding — Planned Specification</strong>
            <span>
              Pharmacy organisation onboarding is currently in technical specification. The backend schema contract,
              Form 20/21 drug license verification, and pharmacist registration workflows are documented in the
              Claude Main handoff. Form submissions operate in specification preview mode.
            </span>
          </div>
        )}

        {application?.note && (
          <div className="v8l-notice-banner warning">
            <V8Icon name="alert" size={16} />
            <div>
              <b>Reviewer Note:</b> {application.note}
            </div>
          </div>
        )}

        {application?.status === "approved" && (
          <div className="v8l-done">
            <V8Icon name="check" size={24} />
            <div>
              <b>You are approved as {role.charAt(0).toUpperCase() + role.slice(1)}!</b>
              <p>This role is active on your HOWDI account. You can now use all dedicated portal tools.</p>
            </div>
            {role === "teacher" && (
              <button type="button" className="v8-btn v8-btn-primary" onClick={() => onNavigate("teach")}>
                Open Teacher Workspace
              </button>
            )}
            {role === "institute" && (
              <button type="button" className="v8-btn v8-btn-primary" onClick={() => onNavigate("courses")}>
                Open School Console
              </button>
            )}
          </div>
        )}

        {application?.status === "submitted" && (
          <div className="v8l-notice-banner info">
            <V8Icon name="timer" size={16} />
            <span>Application submitted on {dayFormat(application.submitted_at)}. We usually complete verification within 2 working days.</span>
          </div>
        )}

        <form className="v8l-form" onSubmit={(e) => e.preventDefault()}>
          {F.fields.map(([k, label, ph, kind]) => (
            <label key={k} className="v8c-field">
              <span>{label}</span>
              {kind === "area" ? (
                <textarea
                  rows={3}
                  value={fields[k] || ""}
                  disabled={!isEditable}
                  onChange={(e) => handleFieldChange(k, e.target.value)}
                  placeholder={ph}
                />
              ) : kind === "org" ? (
                <select
                  value={fields[k] || ""}
                  disabled={!isEditable}
                  onChange={(e) => handleFieldChange(k, e.target.value)}
                >
                  <option value="">Select organisation type…</option>
                  {(formMeta?.org_types || ["college", "school", "training_centre", "ngo"]).map((o) => (
                    <option key={o} value={o}>{o.replace(/_/g, " ").toUpperCase()}</option>
                  ))}
                </select>
              ) : kind === "stage" ? (
                <select
                  value={fields[k] || ""}
                  disabled={!isEditable}
                  onChange={(e) => handleFieldChange(k, e.target.value)}
                >
                  <option value="">Select startup stage…</option>
                  {(formMeta?.stages || ["idea", "early", "growth"]).map((s) => (
                    <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={kind === "num" ? "number" : "text"}
                  value={fields[k] || ""}
                  disabled={!isEditable}
                  onChange={(e) => handleFieldChange(k, e.target.value)}
                  placeholder={ph}
                />
              )}
            </label>
          ))}

          <label className="v8s-addr">
            <input
              type="checkbox"
              checked={declaration}
              disabled={!isEditable}
              onChange={(e) => setDeclaration(e.target.checked)}
            />
            <span>I confirm these details are accurate and I agree to provide supporting verification if requested.</span>
          </label>

          {saveErr && <p className="v8c-err" role="alert">{saveErr}</p>}
          {saveSuccess && <p className="v8c-ok" role="status">{saveSuccess}</p>}

          {isEditable && (
            <div className="v8w-row v8l-apply-actions">
              <button type="button" className="v8-btn" disabled={busy} onClick={handleSaveDraft}>
                Save Draft
              </button>
              <button
                type="button"
                className="v8-btn v8-btn-primary"
                disabled={busy || !declaration}
                onClick={handleSubmit}
              >
                {application?.status === "info_requested" ? "Resubmit Application" : "Submit for Verification"}
              </button>
            </div>
          )}
        </form>

        {application?.history?.length > 0 && (
          <details className="v8w-timeline">
            <summary>Review History &amp; Audit Log</summary>
            <ol>
              {application.history.map((h, i) => (
                <li key={i}>
                  <b>{h.action.replace(/_/g, " ").toUpperCase()}</b>
                  <small>{h.actor} · {dayFormat(h.at)}</small>
                  {h.reason ? <p>{h.reason}</p> : null}
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>
    </div>
  );
}
