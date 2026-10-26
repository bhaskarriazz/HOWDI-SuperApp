// Student Learning Dashboard, Skill Passport & Certificate (Zen V2 L01 / L06 / L08)
import React, { useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import { Skel, safeImg } from "../connect/common";
import { dayFormat, inrFormat } from "./learnApi";

export function StudentDashboard({ data, loading, error, onNavigate, onCopyLink }) {
  const [activeTab, setActiveTab] = useState("active");
  const [copied, setCopied] = useState(false);

  if (loading) return <Skel h={320} r={16} />;
  if (error) return <p className="v8c-err" role="alert">{error}</p>;

  const activeCourses = data?.active || [];
  const completedCourses = data?.completed || [];
  const currentActive = activeCourses[0];

  const handleShareCert = (code) => {
    const url = `${window.location.origin}/learn/certificates/${code}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  return (
    <div className="v8l-student-dash">
      <header className="v8l-dash-header">
        <div>
          <h1>My Learning & Skill Passport</h1>
          <p className="v8c-muted">Track your courses, verified achievements, and proof of practical skill.</p>
        </div>
      </header>

      {/* Continuation Hero: Today's Next Step */}
      {currentActive && (
        <section className="v8-card v8l-continue-hero" aria-label="Continue learning">
          <div className="v8l-continue-content">
            <span className="v8l-kicker">TODAY'S NEXT STEP</span>
            <h2>{currentActive.title}</h2>
            <div className="v8l-prog">
              <span className="v8l-bar" role="progressbar" aria-valuenow={currentActive.progress || 0} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: `${currentActive.progress || 0}%` }} />
              </span>
              <small>{currentActive.progress || 0}% finished</small>
            </div>
            <p className="v8c-muted">Taught by {currentActive.teacher ? `@${currentActive.teacher.public_username}` : "HOWDI Learn"}</p>
          </div>
          <button
            type="button"
            className="v8-btn v8-btn-primary v8l-continue-cta"
            onClick={() => onNavigate(`courses/${currentActive.public_key}`)}
          >
            Continue Lesson →
          </button>
        </section>
      )}

      {/* Tabs */}
      <div className="v8l-chips" role="tablist" aria-label="Learning views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "active"}
          className={activeTab === "active" ? "on" : ""}
          onClick={() => setActiveTab("active")}
        >
          In Progress ({activeCourses.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "completed"}
          className={activeTab === "completed" ? "on" : ""}
          onClick={() => setActiveTab("completed")}
        >
          Completed & Certificates ({completedCourses.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "passport"}
          className={activeTab === "passport" ? "on" : ""}
          onClick={() => setActiveTab("passport")}
        >
          Skill Passport Proof
        </button>
      </div>

      {/* Tab: In Progress */}
      {activeTab === "active" && (
        <section className="v8l-tab-panel" aria-label="In Progress courses">
          {!activeCourses.length ? (
            <V8State
              icon="learn"
              title="No courses in progress"
              message="Choose a practical course from the catalog to build useful skills."
              actionLabel="Explore Courses"
              onAction={() => onNavigate("courses")}
            />
          ) : (
            <div className="v8l-grid">
              {activeCourses.map((c) => (
                <div key={c.public_key} className="v8l-mine-card">
                  <div className="v8-card v8l-card" onClick={() => onNavigate(`courses/${c.public_key}`)}>
                    <span className="v8l-cover">
                      {safeImg(c.image) ? <img src={c.image} alt="" /> : <V8Icon name="learn" size={28} />}
                      <em>{c.free ? "Free" : inrFormat(c.price)}</em>
                    </span>
                    <b>{c.title}</b>
                    <span className="v8l-prog">
                      <span className="v8l-bar" role="progressbar" aria-valuenow={c.progress || 0} aria-valuemin={0} aria-valuemax={100}>
                        <i style={{ width: `${c.progress || 0}%` }} />
                      </span>
                      <small>{c.progress || 0}%</small>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="v8-btn v8-btn-outline"
                    onClick={() => onNavigate(`courses/${c.public_key}`)}
                  >
                    Continue learning
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab: Completed Courses */}
      {activeTab === "completed" && (
        <section className="v8l-tab-panel" aria-label="Completed courses">
          {!completedCourses.length ? (
            <V8State
              icon="star"
              title="No certificates earned yet"
              message="Finish every lesson in an enrolled course to earn your verified certificate."
              actionLabel="Browse Courses"
              onAction={() => onNavigate("courses")}
            />
          ) : (
            <div className="v8l-grid">
              {completedCourses.map((c) => (
                <div key={c.public_key} className="v8-card v8l-completed-card">
                  <span className="v8l-cert-badge"><V8Icon name="star" size={20} /></span>
                  <b>{c.title}</b>
                  <p className="v8c-muted">{c.lessons} lessons completed</p>
                  {c.certificate ? (
                    <div className="v8l-cert-actions">
                      <small>No. <b>{c.certificate.code}</b></small>
                      <button
                        type="button"
                        className="v8-btn v8-btn-primary"
                        onClick={() => onNavigate(`certificates/${c.certificate.code}`)}
                      >
                        View & Download Certificate
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab: Skill Passport (L06) */}
      {activeTab === "passport" && (
        <section className="v8l-tab-panel" aria-label="Skill Passport">
          <div className="v8-card v8l-passport-overview">
            <div className="v8l-passport-title">
              <V8Icon name="award" size={28} />
              <div>
                <h3>Living Skill Passport</h3>
                <p className="v8c-muted">Verified proof of hand skills, course completions, and reviewed practical work.</p>
              </div>
            </div>

            <div className="v8l-passport-stats">
              <div className="v8l-stat-item">
                <b>{completedCourses.length}</b>
                <small>Verified Skills</small>
              </div>
              <div className="v8l-stat-item">
                <b>{completedCourses.filter((x) => x.certificate).length}</b>
                <small>Certificates</small>
              </div>
              <div className="v8l-stat-item">
                <b>{activeCourses.length}</b>
                <small>Active Paths</small>
              </div>
            </div>
          </div>

          <div className="v8l-skills-section">
            <h4>Verified Competencies</h4>
            <div className="v8l-skills-grid">
              {completedCourses.length > 0 ? (
                completedCourses.map((c) => (
                  <div key={c.public_key} className="v8-card v8l-skill-badge">
                    <span className="v8l-skill-check"><V8Icon name="check" size={14} /></span>
                    <b>{c.title}</b>
                    <small className="v8c-muted">{c.category} · Verified by HOWDI</small>
                  </div>
                ))
              ) : (
                <div className="v8-card v8l-skill-badge empty-badge">
                  <V8Icon name="bulb" size={20} />
                  <b>Complete courses to add skills here</b>
                  <small className="v8c-muted">Each course finished adds a verified skill item to your passport.</small>
                </div>
              )}
            </div>
          </div>

          <div className="v8-card v8l-passport-privacy-note">
            <V8Icon name="lock" size={16} />
            <span>Public Skill Passport references your <b>@public_username</b> only. Internal IDs, phone numbers, and database keys are never exposed.</span>
          </div>
        </section>
      )}
    </div>
  );
}

// Certificate Verification & Download View (Zen V2 L08)
export function CertificateView({ certificate, loading, error, onNavigate }) {
  const [copied, setCopied] = useState(false);

  if (loading) return <Skel h={360} r={16} />;
  if (error || !certificate) {
    return (
      <V8State
        icon="alert"
        title="Certificate not found"
        message={error || "This certificate code could not be verified."}
        actionLabel="Back to Courses"
        onAction={() => onNavigate("courses")}
      />
    );
  }

  const c = certificate;
  const learnerName = c.learner?.display_name || (c.learner ? `@${c.learner.public_username}` : "a HOWDI learner");
  const isValid = c.status === "valid";

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!isValid) return;
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>HOWDI Certificate - ${c.number}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Georgia, serif; background: #fff; color: #1e293b; padding: 40px; }
    .cert-frame { max-width: 780px; margin: 0 auto; border: 8px double #4338ca; border-radius: 16px; padding: 48px; text-align: center; }
    .kicker { font-size: 13px; font-weight: 800; letter-spacing: 0.15em; color: #4338ca; }
    h1 { font-size: 32px; margin: 20px 0 10px; color: #0f172a; }
    p.awarded { font-size: 18px; margin: 24px 0; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; border-top: 1px solid #e2e8f0; margin-top: 32px; padding-top: 24px; font-size: 14px; text-align: left; }
    .stamp { display: inline-block; padding: 6px 14px; border-radius: 999px; background: #ecfdf5; color: #065f46; font-weight: 700; font-size: 13px; }
  </style>
</head>
<body>
  <div class="cert-frame">
    <div class="kicker">HOWDI LEARN &amp; EARN · CERTIFICATE OF COMPLETION</div>
    <h1>${c.course}</h1>
    <p class="awarded">Awarded to <b>${learnerName}</b></p>
    <p>For successfully completing all practical lessons and learning outcomes verified by HOWDI.</p>
    <div class="stamp">✓ VERIFIED AUTHENTIC</div>
    <div class="meta">
      <div>
        <small>Certificate No.</small><br><b>${c.number}</b>
      </div>
      <div>
        <small>Issued Date</small><br><b>${dayFormat(c.issued_at)}</b>
      </div>
    </div>
  </div>
</body>
</html>`;
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `howdi-certificate-${c.number}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="v8l-cert-page">
      <button type="button" className="v8-link v8l-back" onClick={() => onNavigate("mine")}>
        ← My Learning
      </button>

      <section className="v8-card v8l-cert" aria-label="Certificate details">
        <small className="v8l-cert-kicker">HOWDI LEARN & EARN · CERTIFICATE OF COMPLETION</small>
        <h1>{c.course}</h1>
        <p className="v8l-cert-awarded">
          Awarded to <b>{learnerName}</b>
        </p>
        <p className="v8c-muted">Issued on {dayFormat(c.issued_at)} · Certificate No. <b>{c.number}</b></p>

        <span className={`v8m-state ${isValid ? "ok" : "bad"}`}>
          <i />{isValid ? "Valid · Verified by HOWDI" : "Revoked"}
        </span>

        <div className="v8l-cert-actions-row">
          <button type="button" className="v8-btn" onClick={handleCopy}>
            <V8Icon name="copy" size={16} /> {copied ? "Copied verify link!" : "Copy verify link"}
          </button>
          <button type="button" className="v8-btn v8-btn-primary" disabled={!isValid} onClick={handleDownload}>
            <V8Icon name="download" size={16} /> Download printable certificate
          </button>
        </div>
      </section>
    </div>
  );
}
