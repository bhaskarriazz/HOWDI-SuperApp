// Lesson Player (Zen V2 L03 / L05)
import React, { useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import { Skel } from "../connect/common";

export function LessonPlayer({ lesson, loading, error, onComplete, onSubmitWork, onNavigate, onRequireLogin }) {
  const [doneResult, setDoneResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [stepsChecked, setStepsChecked] = useState({});
  const [workModal, setWorkModal] = useState(false);
  const [workFile, setWorkFile] = useState(null);
  const [workNote, setWorkNote] = useState("");
  const [workBusy, setWorkBusy] = useState(false);
  const [workStatus, setWorkStatus] = useState(null);
  const [workErr, setWorkErr] = useState("");

  if (loading) return <Skel h={420} r={16} />;
  if (error || !lesson) {
    return (
      <V8State
        icon="lock"
        title="Lesson unavailable"
        message={error || "This lesson cannot be opened. Sign in or enroll to continue."}
        actionLabel={error?.includes("Sign in") ? "Sign in" : "Back to Course"}
        onAction={error?.includes("Sign in") ? onRequireLogin : () => onNavigate("courses")}
      />
    );
  }

  const l = lesson;
  const course = l.course || {};

  // Auto split body into manageable steps if text contains list/steps
  const bodyParas = String(l.body || "").split(/\n+/).filter(Boolean);
  const steps = bodyParas.filter((p) => /^\d+\.|\bStep\b/i.test(p));

  const handleComplete = async () => {
    setBusy(true);
    const res = await onComplete();
    setBusy(false);
    if (res.ok) {
      setDoneResult(res.data);
    }
  };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) {
      setWorkErr("File size must be under 3 MB.");
      return;
    }
    setWorkErr("");
    setWorkFile(f);
  };

  const handleSendWork = async () => {
    setWorkBusy(true);
    setWorkErr("");
    try {
      const res = await onSubmitWork({
        lessonCode: l.public_key,
        note: workNote.trim(),
        fileName: workFile?.name,
      });
      setWorkBusy(false);
      if (res.ok) {
        setWorkStatus({ status: "SUBMITTED", message: "Sent to teacher. They will review it for your Skill Passport." });
        setWorkModal(false);
        setWorkNote("");
        setWorkFile(null);
      } else {
        setWorkErr(res.message || res.error || "Failed to submit work.");
      }
    } catch (e) {
      setWorkBusy(false);
      setWorkErr(e.message || "Failed to submit work.");
    }
  };

  return (
    <div className="v8l-lesson-page">
      {/* Top Breadcrumb */}
      <nav className="v8l-lesson-top" aria-label="Lesson navigation">
        <button type="button" className="v8-link" onClick={() => onNavigate(`courses/${course.public_key}`)}>
          ← {course.title || "Course"}
        </button>
        <span className="v8l-lesson-counter">Lesson {l.number} of {l.of}</span>
      </nav>

      <section className="v8-card v8l-lesson">
        <header className="v8l-lesson-header">
          <h1>{l.title}</h1>
          <small className="v8c-muted">{l.minutes} min · {l.type?.toUpperCase()}</small>
        </header>

        {/* Video / Media Embed */}
        {l.media ? (
          <div className="v8l-media-container">
            {/youtube\.com|youtu\.be/.test(l.media) ? (
              <a href={l.media} target="_blank" rel="noreferrer noopener" className="v8-btn v8-btn-outline">
                <V8Icon name="play" size={16} /> Open demonstration video
              </a>
            ) : (
              <video src={l.media} controls playsInline className="v8l-video" />
            )}
          </div>
        ) : null}

        {/* Lesson Body Content */}
        <div className="v8l-body">
          {bodyParas.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>

        {/* Interactive Steps Checklist */}
        {steps.length > 0 && (
          <div className="v8l-steps-checklist" aria-label="Step checklist">
            <h4>Checklist: Follow along with your hands</h4>
            {steps.map((st, i) => (
              <label key={i} className="v8l-step-row">
                <input
                  type="checkbox"
                  checked={!!stepsChecked[i] || l.done}
                  onChange={(e) => setStepsChecked((prev) => ({ ...prev, [i]: e.target.checked }))}
                />
                <span className={stepsChecked[i] || l.done ? "done-text" : ""}>{st}</span>
              </label>
            ))}
          </div>
        )}

        {/* Grandma Tip Alert */}
        {l.tip ? (
          <div className="v8l-tip" role="note">
            <V8Icon name="bulb" size={20} />
            <div>
              <b>Grandma Tip:</b>
              <p>{l.tip}</p>
            </div>
          </div>
        ) : null}

        {/* Practice Task Box & Show Your Work */}
        {l.practice ? (
          <div className="v8l-practice" role="region" aria-label="Practice Task">
            <div className="v8l-practice-head">
              <V8Icon name="check" size={20} />
              <div>
                <b>Practice Task:</b>
                <p>{l.practice}</p>
              </div>
            </div>
            
            {workStatus ? (
              <div className="v8l-work-status">
                <V8Icon name="check" size={14} />
                <span>{workStatus.message}</span>
              </div>
            ) : (
              <button type="button" className="v8-btn v8-btn-outline v8l-work-btn" onClick={() => setWorkModal(true)}>
                <V8Icon name="photo" size={16} /> Show your work to teacher
              </button>
            )}
          </div>
        ) : null}

        {/* Course Progress */}
        {l.can_complete ? (
          <div className="v8l-prog">
            <span className="v8l-bar" role="progressbar" aria-valuenow={l.progress || 0} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${l.progress || 0}%` }} />
            </span>
            <small>Course progress: {l.progress || 0}%</small>
          </div>
        ) : (
          <p className="v8c-muted">Preview lesson. Enroll in the course to record completion and earn your certificate.</p>
        )}
      </section>

      {/* Course Completion Banner */}
      {doneResult?.completed && (
        <section className="v8-card v8w-block v8l-done" role="status">
          <V8Icon name="star" size={32} />
          <div>
            <b>Course completed! 🎓</b>
            <p>You have finished every lesson in this course.</p>
            {doneResult.certificate ? (
              <p>Certificate <b>{doneResult.certificate.code}</b> has been issued to your Skill Passport.</p>
            ) : null}
          </div>
          {doneResult.certificate ? (
            <button
              type="button"
              className="v8-btn v8-btn-primary"
              onClick={() => onNavigate(`certificates/${doneResult.certificate.code}`)}
            >
              View Certificate
            </button>
          ) : null}
        </section>
      )}

      {/* Navigation Controls */}
      <div className="v8w-row v8l-nav">
        <button
          type="button"
          className="v8-btn"
          disabled={!l.prev}
          onClick={() => onNavigate(`lessons/${l.prev}`)}
        >
          ← Previous
        </button>

        {l.can_complete && !l.done ? (
          <button type="button" className="v8-btn v8-btn-primary" disabled={busy} onClick={handleComplete}>
            {busy ? "Saving…" : "Mark lesson complete"}
          </button>
        ) : l.done ? (
          <span className="v8m-state ok"><i />Completed</span>
        ) : null}

        <button
          type="button"
          className="v8-btn"
          disabled={!l.next}
          onClick={() => onNavigate(`lessons/${l.next}`)}
        >
          Next lesson →
        </button>
      </div>

      {/* Practice Work Submission Modal (L05) */}
      {workModal && (
        <div className="v8l-modal-backdrop" onClick={() => setWorkModal(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Show your work">
            <header className="v8l-modal-head">
              <h2>Show your work</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setWorkModal(false)}>×</button>
            </header>
            <div className="v8l-modal-body">
              <p className="v8c-muted">Share a photo or PDF of your practice piece. Your teacher reviews it and approves it for your Skill Passport.</p>
              
              <label className="v8l-file-drop">
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={handleFileChange} />
                <V8Icon name="photo" size={24} />
                <span>{workFile ? workFile.name : "Choose a photo or PDF (up to 3 MB)"}</span>
              </label>

              <label className="v8c-field">
                <span>Note to teacher (how did it go?)</span>
                <textarea
                  rows={3}
                  value={workNote}
                  onChange={(e) => setWorkNote(e.target.value)}
                  placeholder="e.g. Practised the single crochet stitch with acrylic yarn. The tension felt comfortable."
                />
              </label>

              {workErr ? <p className="v8c-err">{workErr}</p> : null}
            </div>
            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn" onClick={() => setWorkModal(false)}>Cancel</button>
              <button
                type="button"
                className="v8-btn v8-btn-primary"
                disabled={workBusy || (!workFile && !workNote.trim())}
                onClick={handleSendWork}
              >
                {workBusy ? "Sending…" : "Send to teacher"}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
