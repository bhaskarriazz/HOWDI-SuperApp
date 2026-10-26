// Course Detail View (Zen V2 L04)
import React, { useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import { Skel, safeImg, Sheet } from "../connect/common";
import { PinStep } from "../connect/HPayUtilities";
import { inrFormat } from "./learnApi";

export function CourseDetail({ course, loading, error, user, onEnroll, onNavigate, onRequireLogin }) {
  const [payOpen, setPayOpen] = useState(false);
  const [idemKey] = useState(() => "idk_" + Math.random().toString(36).slice(2, 10));
  const [enrollErr, setEnrollErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading) return <Skel h={380} r={16} />;
  if (error || !course) {
    return (
      <V8State
        icon="learn"
        title="Course not found"
        message={error || "This course is not available or has been moved."}
        actionLabel="Back to Courses"
        onAction={() => onNavigate("courses")}
      />
    );
  }

  const c = course;
  const modules = Array.isArray(c.modules) ? c.modules : [];
  const outcomes = Array.isArray(c.outcomes) ? c.outcomes : [];
  const materials = Array.isArray(c.materials) ? c.materials : [];

  const handleJoinClick = () => {
    if (!user) {
      onRequireLogin?.();
      return;
    }
    if (c.free) {
      performEnroll();
    } else {
      setPayOpen(true);
    }
  };

  const performEnroll = async (pin = null) => {
    setBusy(true);
    setEnrollErr("");
    const res = await onEnroll({ pin, idemKey });
    setBusy(false);
    if (!res.ok) {
      const code = res.code || res.errorCode;
      const msg = res.message || res.error || "Enrollment failed. Please try again.";
      if (["PIN_WRONG", "PIN_LOCKED"].includes(code)) {
        return { code, message: msg };
      }
      setEnrollErr(msg);
      setPayOpen(false);
      return null;
    }
    setPayOpen(false);
    return null;
  };

  return (
    <div className="v8l-course-page">
      <button type="button" className="v8-link v8l-back" onClick={() => onNavigate("courses")}>
        ← All Courses
      </button>

      {/* Hero Overview */}
      <section className="v8-card v8l-course">
        <div className="v8l-cover big">
          {safeImg(c.image) ? <img src={c.image} alt="" /> : <V8Icon name="learn" size={48} />}
        </div>
        <div className="v8l-cinfo">
          <span className="v8l-cat">{c.category} · {c.level} · {c.language || "English"}</span>
          <h1>{c.title}</h1>
          {c.tagline ? <p className="v8l-tag">{c.tagline}</p> : null}

          <p className="v8l-author-row">
            Taught by{" "}
            <span className="v8l-by">
              {c.by_howdi ? "HOWDI Learn" : c.teacher ? `@${c.teacher.public_username}` : "Verified Teacher"}
              {c.teacher?.verified ? <V8Icon name="check" size={14} /> : null}
            </span>
            {" · "}{c.lessons} lessons · {c.minutes} min · {c.learners || 0} learners
          </p>

          {/* Action / State Section */}
          <div className="v8l-enroll-box">
            {c.certificate ? (
              <div className="v8l-certline">
                <V8Icon name="star" size={18} />
                <span>Completed! Certificate earned: <b>{c.certificate.code}</b></span>
                <button type="button" className="v8-btn v8-btn-outline" onClick={() => onNavigate(`certificates/${c.certificate.code}`)}>
                  View Certificate
                </button>
              </div>
            ) : c.enrolled ? (
              <div className="v8l-enrolled-actions">
                <div className="v8l-prog">
                  <span className="v8l-bar" role="progressbar" aria-valuenow={c.progress || 0} aria-valuemin={0} aria-valuemax={100}>
                    <i style={{ width: `${c.progress || 0}%` }} />
                  </span>
                  <small>{c.done_count || 0} of {c.lessons} lessons completed ({c.progress || 0}%)</small>
                </div>
                <button
                  type="button"
                  className="v8-btn v8-btn-primary"
                  onClick={() => onNavigate(c.next_lesson ? `lessons/${c.next_lesson}` : "courses")}
                >
                  {c.done_count ? "Continue learning" : "Start first lesson"}
                </button>
              </div>
            ) : c.is_mine ? (
              <div className="v8l-own-course">
                <p className="v8c-muted">This is your authored course.</p>
                <button type="button" className="v8-btn v8-btn-outline" onClick={() => onNavigate(`teach/${c.public_key}`)}>
                  Manage Course & Learners
                </button>
              </div>
            ) : (
              <div className="v8l-buy-row">
                <div className="v8s-price">
                  <b>{c.free ? "Free" : inrFormat(c.price)}</b>
                  {!c.free ? <small className="v8c-muted"> · HPay Test/Preview</small> : null}
                </div>
                <button type="button" className="v8-btn v8-btn-primary" disabled={busy} onClick={handleJoinClick}>
                  {busy ? "Joining…" : c.free ? "Join Course Free" : `Join for ${inrFormat(c.price)}`}
                </button>
              </div>
            )}

            {enrollErr ? <p className="v8c-err" role="alert">{enrollErr}</p> : null}
          </div>
        </div>
      </section>

      {/* Description & Outcomes */}
      {(c.description || outcomes.length > 0) && (
        <section className="v8-card v8w-block">
          {c.description ? <p className="v8l-desc">{c.description}</p> : null}
          {outcomes.length > 0 && (
            <div className="v8l-outcomes">
              <h3>What you'll learn</h3>
              <ul className="v8s-perks">
                {outcomes.map((o, i) => (
                  <li key={i}><V8Icon name="check" size={16} /><span>{o}</span></li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Course Materials Needed */}
      {materials.length > 0 && (
        <section className="v8-card v8w-block">
          <h3>Materials required</h3>
          <ul className="v8l-mat-list">
            {materials.map((m, i) => (
              <li key={i}><span className="v8l-bullet">•</span>{m}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Curriculum Modules & Lessons */}
      <section className="v8-card v8w-block" aria-label="Curriculum">
        <h3>Curriculum ({c.lessons} lessons)</h3>
        {modules.map((m, mi) => (
          <div key={m.title || mi} className="v8l-module-group">
            <h4 className="v8l-module-title">{m.title || `Module ${mi + 1}`}</h4>
            <ol className="v8l-lessons">
              {(m.lessons || []).map((l, li) => (
                <li key={l.public_key || li}>
                  <button
                    type="button"
                    disabled={l.locked}
                    onClick={() => onNavigate(`lessons/${l.public_key}`)}
                    aria-label={`${l.title}, ${l.minutes} minutes`}
                  >
                    <i className={l.done ? "done" : ""}>
                      {l.done ? <V8Icon name="check" size={14} /> : li + 1}
                    </i>
                    <span>
                      <b>{l.title}</b>
                      <small>{l.minutes} min{l.preview && !c.enrolled ? " · Free preview" : ""}</small>
                    </span>
                    {l.locked ? <V8Icon name="lock" size={16} /> : <V8Icon name="play" size={16} />}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      {/* Paid Course HPay PIN Sheet */}
      {payOpen && (
        <Sheet open title={`Join “${c.title}”`} onClose={() => setPayOpen(false)}>
          <PinStep
            amount={c.price}
            to={c.teacher ? `@${c.teacher.public_username}` : "HOWDI Learn"}
            onPay={(pin) => performEnroll(pin)}
            onCancel={() => setPayOpen(false)}
            label="Pay & Join"
          />
        </Sheet>
      )}
    </div>
  );
}
