// Teacher Workspace: Courses, Builder, Learner Work, Classes & Doubts (Zen V2 TCH004/005/007/012/TCHWK1)
import React, { useState, useRef, useId, useEffect } from "react";
import { ZSheet } from "../zen/ZenKit.jsx";
import { V8Icon, V8State } from "../V8Shell";
import { Skel, Sheet } from "../connect/common";
import { dayFormat, inrFormat } from "./learnApi";

const blankLesson = () => ({ title: "", body: "", minutes: 10, tip: "", practice: "" });

export function TeacherWorkspace({
  data,
  loading,
  error,
  user,
  onNavigate,
  initialTab = "courses",
  onCreateCourse,
  onPublishToggle,
  onReviewWork,
  onReplyDoubt,
  inbox, inboxLoading = false, inboxError = "", onReloadInbox,
}) {
  const safeTab = ["courses", "work", "doubts", "schedule"].includes(initialTab) ? initialTab : "courses";
  const [activeTab, setActiveTab] = useState(safeTab);
  useEffect(() => { setActiveTab(safeTab); }, [safeTab]);
  const tabsRef = useRef(null); const tabsId = useId();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "Crochet & Handmade",
    level: "beginner",
    price: 0,
    tagline: "",
    outcomes: "",
    lessons: [blankLesson()],
  });
  const [formErr, setFormErr] = useState("");
  const [formBusy, setFormBusy] = useState(false);

  const doubts = inbox?.doubts || [];
  const workItems = inbox?.work || [];
  const batches = inbox?.batches || [];
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const [selectedDoubt, setSelectedDoubt] = useState(null);
  const [replyText, setReplyText] = useState("");

  const [workFeedback, setWorkFeedback] = useState({});
  const [workScore, setWorkScore] = useState({});

  if (loading) return <Skel h={340} r={16} />;

  // Role Gate: if user is not teacher
  if (error && (error.includes("Apply as a Teacher") || error.includes("TEACHER_ROLE_REQUIRED") || error.includes("teacher") || error.includes("Teacher"))) {
    return (
      <V8State
        icon="star"
        title="Teacher role required"
        message="To author courses and teach on HOWDI, apply for the verified Teacher role. Your submitted application status is shown in the Teacher application journey."
        actionLabel="Apply as Teacher"
        onAction={() => onNavigate("apply/teacher")}
      />
    );
  }

  if (error) return <V8State icon="learn" title="Unable to load teaching records" message={error} actionLabel="Try again" onAction={onReloadInbox} />;

  const courses = data?.items || [];
  const categories = data?.categories || ["Crochet & Handmade", "Tailoring & Textiles", "Cooking", "Digital skills"];
  const levels = data?.levels || ["beginner", "intermediate", "advanced"];

  const handleAddLesson = () => {
    setForm((f) => ({ ...f, lessons: [...f.lessons, blankLesson()] }));
  };

  const handleLessonChange = (index, field, value) => {
    setForm((f) => {
      const next = [...f.lessons];
      next[index] = { ...next[index], [field]: value };
      return { ...f, lessons: next };
    });
  };

  const handleRemoveLesson = (index) => {
    if (form.lessons.length <= 1) return;
    setForm((f) => ({ ...f, lessons: f.lessons.filter((_, i) => i !== index) }));
  };

  const handleSubmitCourse = async (publish = false) => {
    if (formBusy) return;
    setFormBusy(true);
    try {
    setFormErr("");
    const outcomesArr = form.outcomes.split("\n").map((s) => s.trim()).filter(Boolean);
    const res = await onCreateCourse({
      title: form.title.trim(),
      category: form.category,
      level: form.level,
      price: Number(form.price) || 0,
      tagline: form.tagline.trim(),
      outcomes: outcomesArr,
      lessons: form.lessons.map((l) => ({
        title: l.title.trim(),
        body: l.body.trim(),
        minutes: Number(l.minutes) || 5,
        tip: l.tip.trim() || null,
        practice: l.practice.trim() || null,
      })),
      publish,
    });
    setFormBusy(false);
    if (!res.ok) {
      setFormErr(res.message || res.error || "Failed to create course.");
      return;
    }
    setCreateOpen(false);
    setForm({ title: "", category: categories[0], level: "beginner", price: 0, tagline: "", outcomes: "", lessons: [blankLesson()] });
    } catch (e) { setFormErr(e?.message || "Unable to confirm the course. Check your course list before retrying."); } finally { setFormBusy(false); }
  };

  const act = async (key, run) => {
    if (actionBusy) return;
    setActionBusy(key); setActionError("");
    try {
      if (typeof run !== "function") throw new Error("This action is unavailable. Nothing was sent.");
      const result = await run();
      if (result?.ok === false) throw new Error(result.message || result.error || "Unable to confirm this change.");
      await onReloadInbox?.();
      return true;
    } catch (e) { setActionError(e?.message || "Unable to confirm this change. Try again."); return false; }
    finally { setActionBusy(""); }
  };
  const handleWorkDecision = (ref, decision) => act(ref, onReviewWork && (() => onReviewWork({
    ref, decision, feedback: workFeedback[ref] || "",
    score: workScore[ref] === "" || workScore[ref] == null ? null : Number(workScore[ref]),
  })));
  const handleReplyDoubt = async (dKey) => {
    if (!replyText.trim()) return;
    if (await act(dKey, onReplyDoubt && (() => onReplyDoubt(dKey, replyText.trim())))) setReplyText("");
  };

  return (
    <div className="v8l-teacher-dash">
      <header className="v8l-teachhead">
        <div>
          <h1>Teacher Workspace</h1>
          <p className="v8c-muted">Author practical courses, mentor learners, evaluate submitted work, and manage live batches.</p>
        </div>
        <button type="button" className="v8-btn v8-btn-primary" onClick={() => setCreateOpen(true)}>
          <V8Icon name="plus" size={16} /> Create Course
        </button>
      </header>

      {/* Workspace Tabs */}
      <div ref={tabsRef} className="v8l-chips" role="tablist" aria-label="Teacher workspace tabs" onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault(); const tabs = [...tabsRef.current.querySelectorAll('[role="tab"]')]; const i = tabs.indexOf(e.target);
        const n = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        tabs[n]?.focus(); tabs[n]?.click();
      }}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "courses"}
          id={`${tabsId}-courses`} aria-controls={`${tabsId}-courses-panel`} tabIndex={activeTab === "courses" ? 0 : -1}
          className={activeTab === "courses" ? "on" : ""}
          onClick={() => setActiveTab("courses")}
        >
          My Courses ({courses.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "work"}
          id={`${tabsId}-work`} aria-controls={`${tabsId}-work-panel`} tabIndex={activeTab === "work" ? 0 : -1}
          className={activeTab === "work" ? "on" : ""}
          onClick={() => setActiveTab("work")}
        >
          Learner Practice Review (TCHWK1)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "doubts"}
          id={`${tabsId}-doubts`} aria-controls={`${tabsId}-doubts-panel`} tabIndex={activeTab === "doubts" ? 0 : -1}
          className={activeTab === "doubts" ? "on" : ""}
          onClick={() => setActiveTab("doubts")}
        >
          Doubts Inbox (TCH012)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "schedule"}
          id={`${tabsId}-schedule`} aria-controls={`${tabsId}-schedule-panel`} tabIndex={activeTab === "schedule" ? 0 : -1}
          className={activeTab === "schedule" ? "on" : ""}
          onClick={() => setActiveTab("schedule")}
        >
          Live Classes (TCH007)
        </button>
      </div>

      {/* Tab 1: My Courses */}
      {activeTab === "courses" && (
        <section role="tabpanel" id={`${tabsId}-courses-panel`} aria-labelledby={`${tabsId}-courses`} className="v8l-tab-panel">
          {!courses.length ? (
            <V8State
              icon="learn"
              title="No courses created yet"
              message="Create your first practical course to start teaching and earning."
              actionLabel="Create a Course"
              onAction={() => setCreateOpen(true)}
            />
          ) : (
            <div className="v8l-grid">
              {courses.map((c) => (
                <div key={c.public_key} className="v8-card v8l-teach-course-card">
                  <div className="v8l-tcard-top">
                    <span className={`v8m-state ${c.status === "published" ? "ok" : "muted"}`}>
                      <i />{c.status === "published" ? "Published" : "Draft"}
                    </span>
                    <b>{c.free ? "Free" : inrFormat(c.price)}</b>
                  </div>
                  <h3>{c.title}</h3>
                  <p className="v8c-muted">{c.category} · {c.level} · {c.lessons} lessons</p>
                  
                  <div className="v8l-tcard-stats">
                    <div><b>{c.learners || 0}</b><small>Learners</small></div>
                    <div><b>{c.completed || 0}</b><small>Completed</small></div>
                    <div><b>{inrFormat(c.earned || 0)}</b><small>Recorded HPay</small></div>
                  </div>

                  <div className="v8l-tcard-acts">
                    <button
                      type="button"
                      className="v8-btn v8-btn-outline"
                      onClick={() => onNavigate(`teach/${c.public_key}`)}
                    >
                      View Learners Roster
                    </button>
                    <button
                      type="button"
                      className="v8-btn"
                      onClick={() => onPublishToggle(c.public_key, c.status !== "published")}
                    >
                      {c.status === "published" ? "Unpublish" : "Publish"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {actionError && <p role="alert">{actionError}</p>}
      {inboxError && <div role="alert">{inboxError}{onReloadInbox && <button type="button" onClick={onReloadInbox}>Try again</button>}</div>}
      {inboxLoading && <p role="status">Loading teaching records…</p>}
      {/* Tab 2: Learner Practice Review (TCHWK1 / Batch 21) */}
      {activeTab === "work" && (
        <section role="tabpanel" id={`${tabsId}-work-panel`} aria-labelledby={`${tabsId}-work`} className="v8l-tab-panel">
          <div className="v8-card v8l-sub-banner">
            <h3>Learner Work &amp; Evidence Review</h3>
            <p className="v8c-muted">
              Review learner homework and practice photos. Only <b>Approved</b> work writes verified skill proof to the learner's Skill Passport.
            </p>
          </div>

          <div className="v8l-work-review-list">
            {!inboxLoading && !inboxError && !workItems.length && <p>{inbox ? "No learner work to review." : "Teaching records are unavailable in this view. Open the Teacher workspace in Learn."}</p>}
            {workItems.map((w) => (
              <div key={w.ref} className="v8-card v8l-work-item">
                <div className="v8l-work-head">
                  <div>
                    <b>{w.lesson.title}</b>
                    <small className="v8c-muted">Submitted by @{w.learner.public_username}</small>
                  </div>
                  <span className={`v8m-state ${w.status === "APPROVED" ? "ok" : w.status === "CHANGES_REQUIRED" ? "warn" : "muted"}`}>
                    <i />{w.status}
                  </span>
                </div>

                {w.note && <p className="v8l-work-note">“{w.note}”</p>}

                {w.has_file && (
                  <div className="v8l-file-attachment">
                    <V8Icon name="doc" size={18} />
                    <span>{w.file_name}</span>
                    <span className="v8c-muted">Attachment recorded; file viewing is unavailable here.</span>
                  </div>
                )}

                <div className="v8l-review-form">
                  <label className="v8c-field">
                    <span>Teacher feedback to learner</span>
                    <textarea
                      rows={2}
                      disabled={Boolean(actionBusy)}
                      maxLength={800}
                      value={workFeedback[w.ref] ?? w.feedback ?? ""}
                      onChange={(e) => setWorkFeedback((prev) => ({ ...prev, [w.ref]: e.target.value }))}
                      placeholder="e.g. Excellent tension consistency. Ready for advanced stitch."
                    />
                  </label>

                  <label className="v8c-field v8l-score-field">
                    <span>Score (0–100, optional)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={Boolean(actionBusy)}
                      value={workScore[w.ref] ?? (w.score ?? "")}
                      onChange={(e) => setWorkScore((prev) => ({ ...prev, [w.ref]: e.target.value }))}
                      placeholder="95"
                    />
                  </label>

                  <div className="v8w-row v8l-review-actions">
                    <button
                      type="button"
                      className="v8-btn v8-btn-primary"
                      disabled={Boolean(actionBusy) || !onReviewWork}
                      onClick={() => handleWorkDecision(w.ref, "APPROVED")}
                    >
                      ✓ Approve (Write to Skill Passport)
                    </button>
                    <button
                      type="button"
                      className="v8-btn v8-btn-outline"
                      disabled={Boolean(actionBusy) || !onReviewWork}
                      onClick={() => handleWorkDecision(w.ref, "CHANGES_REQUIRED")}
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      className="v8-btn v8-btn-outline"
                      disabled={Boolean(actionBusy) || !onReviewWork}
                      onClick={() => handleWorkDecision(w.ref, "REJECTED")}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 3: Doubts Inbox (TCH012) */}
      {activeTab === "doubts" && (
        <section role="tabpanel" id={`${tabsId}-doubts-panel`} aria-labelledby={`${tabsId}-doubts`} className="v8l-tab-panel">
          <div className="v8-card v8l-sub-banner">
            <h3>Student Doubts &amp; Mentorship</h3>
            <p className="v8c-muted">Answer learner questions regarding your courses and lessons.</p>
          </div>

          <div className="v8l-doubts-list">
            {!inboxLoading && !inboxError && !doubts.length && <p>{inbox ? "No learner questions yet." : "Teaching records are unavailable in this view. Open the Teacher workspace in Learn."}</p>}
            {doubts.map((d) => (
              <div key={d.public_key} className="v8-card v8l-doubt-card">
                <div className="v8l-doubt-head">
                  <span className="v8l-by">@{d.learner.public_username}</span>
                  <small className="v8c-muted">{d.course.title}</small>
                </div>
                <h4>{d.question}</h4>

                <div className="v8l-doubt-thread">
                  {(d.thread || []).map((msg, i) => (
                    <div key={i} className={`v8l-msg-bubble ${msg.from === "teacher" ? "teacher-msg" : "learner-msg"}`}>
                      <b>{msg.from === "teacher" ? "You" : `@${d.learner.public_username}`}:</b> {msg.body}
                    </div>
                  ))}
                </div>

                <div className="v8l-reply-box">
                  <input
                    aria-label={`Reply to ${d.learner.public_username || "learner"}`}
                    maxLength={1200}
                    disabled={Boolean(actionBusy)}
                    value={selectedDoubt === d.public_key ? replyText : ""}
                    onFocus={() => setSelectedDoubt(d.public_key)}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type reply to learner…"
                  />
                  <button
                    type="button"
                    className="v8-btn v8-btn-primary"
                    disabled={Boolean(actionBusy) || !onReplyDoubt || !replyText.trim() || selectedDoubt !== d.public_key}
                    onClick={() => handleReplyDoubt(d.public_key)}
                  >
                    Reply
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 4: Live Classes & Schedule (TCH007) */}
      {activeTab === "schedule" && (
        <section role="tabpanel" id={`${tabsId}-schedule-panel`} aria-labelledby={`${tabsId}-schedule`} className="v8l-tab-panel">
          <div className="v8-card v8l-sub-banner">
            <h3>Live Batches &amp; Timetable</h3>
            <p className="v8c-muted">Group classes and 1:1 demonstration sessions with students.</p>
          </div>

          <div className="v8l-grid">
            {!inboxLoading && !inboxError && !batches.length && <p>{inbox ? "No scheduled batches." : "Teaching records are unavailable in this view. Open the Teacher workspace in Learn."}</p>}
            {batches.map((b) => <div key={b.public_key} className="v8-card v8l-batch-card">
              <span className="v8l-batch-badge">{b.status}</span><h3>{b.title}</h3>
              <p className="v8c-muted">{b.start_date} · {b.start_time} · {b.minutes} minutes</p>
              <p>{b.enrolled ?? 0} enrolled · {b.capacity} seats</p>
              <p className="v8c-muted">Video calling is unavailable. This is your saved class schedule.</p>
            </div>)}
          </div>
        </section>
      )}

      {/* Create Course Modal */}
      {createOpen && (
        <ZSheet title="Create a course" onClose={() => !formBusy && setCreateOpen(false)}>
          <div className="v8l-modal-body">

              <label className="v8c-field">
                <span>Course Title *</span>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Master Modern Crochet: Handbags &amp; Wearables"
                  maxLength={120}
                />
              </label>

              <div className="v8w-row">
                <label className="v8c-field">
                  <span>Category *</span>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>

                <label className="v8c-field">
                  <span>Level *</span>
                  <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                    {levels.map((l) => <option key={l} value={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>)}
                  </select>
                </label>

                <label className="v8c-field">
                  <span>Course Price (₹0 = Free)</span>
                  <input
                    type="number"
                    min={0}
                    max={20000}
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                  />
                </label>
              </div>

              <label className="v8c-field">
                <span>Tagline (Short Summary)</span>
                <input
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  placeholder="e.g. Complete practical guide for beginners with step-by-step hand demonstrations"
                  maxLength={200}
                />
              </label>

              <label className="v8c-field">
                <span>Learning Outcomes (one per line)</span>
                <textarea
                  rows={3}
                  value={form.outcomes}
                  onChange={(e) => setForm({ ...form, outcomes: e.target.value })}
                  placeholder="Understand basic yarn weights and hook sizing&#10;Work foundational slip knots and chain stitches&#10;Complete a full crochet granny square"
                />
              </label>

              <div className="v8l-lessons-builder">
                <div className="v8l-builder-header">
                  <h4>Curriculum Lessons ({form.lessons.length})</h4>
                  <button type="button" className="v8-btn v8-btn-outline" onClick={handleAddLesson}>
                    + Add Lesson
                  </button>
                </div>

                {form.lessons.map((lsn, idx) => (
                  <fieldset key={idx} className="v8l-lessonf">
                    <legend>Lesson {idx + 1}</legend>
                    <div className="v8w-row">
                      <input
                        value={lsn.title}
                        onChange={(e) => handleLessonChange(idx, "title", e.target.value)}
                        placeholder="Lesson Title (e.g. Holding the Yarn &amp; Slip Knot)"
                      />
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={lsn.minutes}
                        onChange={(e) => handleLessonChange(idx, "minutes", e.target.value)}
                        placeholder="Min (e.g. 10)"
                        style={{ width: "100px" }}
                      />
                      {form.lessons.length > 1 && (
                        <button type="button" className="v8-btn v8-btn-icon" onClick={() => handleRemoveLesson(idx)}>
                          ✕
                        </button>
                      )}
                    </div>

                    <textarea
                      rows={3}
                      value={lsn.body}
                      onChange={(e) => handleLessonChange(idx, "body", e.target.value)}
                      placeholder="Detailed lesson instructions, steps, and techniques…"
                    />

                    <div className="v8w-row">
                      <input
                        value={lsn.tip}
                        onChange={(e) => handleLessonChange(idx, "tip", e.target.value)}
                        placeholder="Grandma Tip (e.g. Keep your wrists relaxed and don't pull too tight)"
                      />
                      <input
                        value={lsn.practice}
                        onChange={(e) => handleLessonChange(idx, "practice", e.target.value)}
                        placeholder="Practice Task (e.g. Chain 20 stitches and take a photo)"
                      />
                    </div>
                  </fieldset>
                ))}
              </div>

              {formErr && <p className="v8c-err">{formErr}</p>}
            </div>

            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn" disabled={formBusy} onClick={() => setCreateOpen(false)}>Cancel</button>
              <button type="button" className="v8-btn" disabled={formBusy} onClick={() => handleSubmitCourse(false)}>
                Save as Draft
              </button>
              <button type="button" className="v8-btn v8-btn-primary" disabled={formBusy} onClick={() => handleSubmitCourse(true)}>
                {formBusy ? "Creating…" : "Publish Course"}
              </button>
            </footer>
        </ZSheet>
      )}
    </div>
  );
}

// Teacher Course Detail View: Learners list and publish switch
export function TeacherCourseDetail({ data, loading, error, onNavigate, onPublishToggle }) {
  if (loading) return <Skel h={300} r={16} />;
  if (error || !data?.course) {
    return (
      <V8State
        icon="learn"
        title="Course not found"
        message={error || "Could not retrieve course details."}
        actionLabel="Back to Workspace"
        onAction={() => onNavigate("teach")}
      />
    );
  }

  const { course, learners = [] } = data;
  const isPublished = course.status === "published";

  return (
    <div className="v8l-teach-detail-page">
      <button type="button" className="v8-link v8l-back" onClick={() => onNavigate("teach")}>
        ← Teacher Workspace
      </button>

      <section className="v8-card v8w-block">
        <header className="v8l-teachhead">
          <div>
            <h1>{course.title}</h1>
            <p className="v8c-muted">
              {course.category} · {course.level} · {course.lessons} lessons · {learners.length} enrolled learners
            </p>
          </div>
          <button
            type="button"
            className={`v8-btn ${isPublished ? "v8-btn-outline" : "v8-btn-primary"}`}
            onClick={() => onPublishToggle(course.public_key, !isPublished)}
          >
            {isPublished ? "Unpublish Course" : "Publish Course"}
          </button>
        </header>
      </section>

      <section className="v8-card v8w-block" aria-label="Learners roster">
        <h3>Enrolled Learners ({learners.length})</h3>
        {!learners.length ? (
          <p className="v8c-muted">No learners have enrolled in this course yet.</p>
        ) : (
          <ul className="v8l-learners">
            {learners.map((x, i) => (
              <li key={i}>
                <div>
                  <b>@{x.learner?.public_username || "learner"}</b>
                  <small className="v8c-muted">Joined {dayFormat(x.joined_at)}</small>
                </div>
                <div className="v8l-learner-progress-col">
                  <span className="v8l-prog">
                    <span className="v8l-bar" role="progressbar" aria-valuenow={x.progress || 0} aria-valuemin={0} aria-valuemax={100}>
                      <i style={{ width: `${x.progress || 0}%` }} />
                    </span>
                    <small>{x.progress || 0}%</small>
                  </span>
                  {x.completed ? <span className="v8m-state ok"><i />Certificate issued</span> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
