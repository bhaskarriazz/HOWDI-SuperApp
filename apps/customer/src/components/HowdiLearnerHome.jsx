// Learn & Earn learner workspace (Step 5 · tracker V8-LEARN-20260926, gallery slide 9 = handoff V8__26).
// Presentational only. Every value comes from the existing GET /api/learning/me/home payload (learnerHome) that the
// App already loads; actions reuse the App's existing Learn views. Cards the API has no data for (HPay entitlement,
// missed-class replay, assignment feedback, certificate requirements) are not drawn — nothing is invented.
import HowdiIcon from "./HowdiIcon.jsx";
import "./HowdiLearnerHome.css";

const pct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

export default function HowdiLearnerHome({ learnerHome, busy, notice, firstName, classDate, onNextStep, onOpenView, onRefresh }) {
  const courses = Array.isArray(learnerHome?.courses) ? learnerHome.courses : [];
  const active = courses.find((c) => pct(c.progress) > 0 && pct(c.progress) < 100) || courses[0] || null;
  const nextClass = learnerHome?.next_direct_class || learnerHome?.next_group_class || null;
  const classTitle = nextClass ? (nextClass.course_title || nextClass.batch_title || "Live class") : "";
  const summary = learnerHome?.summary || {};
  const next = learnerHome?.next_step || null;
  const progress = active ? pct(active.progress) : 0;
  const nextLabel = next?.action === "LIVE" ? "Join class" : next?.action === "MY_LEARNING" ? "Continue learning" : next?.action === "JOURNEY" ? "Open skill journey" : "Discover a skill";

  return (
    <div className="howdi-lh" data-howdi-learner-home>
      <header className="howdi-lh-head">
        <div className="howdi-lh-avatar" aria-hidden="true">{String(firstName || "H").slice(0, 1).toUpperCase()}</div>
        <div className="howdi-lh-hello">
          <h1>{firstName ? `${firstName} — My learning` : "My learning"}</h1>
          <p>Learner · Building skills, one step at a time</p>
        </div>
        <div className="howdi-lh-head-actions">
          <button type="button" className="howdi-lh-btn" onClick={onRefresh} disabled={busy}>{busy ? "Refreshing…" : "Refresh"}</button>
          <button type="button" className="howdi-lh-btn primary" onClick={() => onOpenView("discover")}>Browse more courses</button>
        </div>
      </header>
      {notice ? <div className="howdi-lh-notice" role="status">{notice}</div> : null}

      <div className="howdi-lh-kpis">
        <button type="button" className="howdi-lh-kpi" onClick={() => onOpenView("my-learning")}>
          <span className="howdi-lh-ki"><HowdiIcon name="learn" size={22} /></span>
          <span><small>Active course</small><b>{active ? active.title : "No active course"}</b><em>{active?.teacher_name || `${summary.enrolled_courses || 0} enrolled`}</em></span>
        </button>
        <button type="button" className="howdi-lh-kpi" onClick={() => onOpenView("live")}>
          <span className="howdi-lh-ki warm"><HowdiIcon name="clock" size={22} /></span>
          <span><small>Next live class</small><b>{nextClass ? classDate(nextClass.scheduled_start) : "None scheduled"}</b><em>{nextClass ? classTitle : "Book a slot or join a batch"}</em></span>
        </button>
        <button type="button" className="howdi-lh-kpi" onClick={() => onOpenView("my-learning")}>
          <span className="howdi-lh-ring" style={{ "--p": progress }} aria-hidden="true"><i>{progress}%</i></span>
          <span><small>Course progress</small><b>{progress}% complete</b><span className="howdi-lh-bar"><i style={{ width: `${progress}%` }} /></span></span>
        </button>
        <button type="button" className="howdi-lh-kpi" onClick={() => onOpenView("passport")}>
          <span className="howdi-lh-ki"><HowdiIcon name="star" size={22} /></span>
          <span><small>Completed</small><b>{summary.completed_courses || 0} {Number(summary.completed_courses) === 1 ? "course" : "courses"}</b><em>Skill passport</em></span>
        </button>
      </div>

      <div className="howdi-lh-grid">
        <section className="howdi-lh-card howdi-lh-journey" aria-label="My learning journey">
          <header><h2>My learning journey</h2><small>Live classes, practice and progress</small>
            <button type="button" className="howdi-lh-btn" onClick={() => onOpenView("my-learning")}>View course details</button></header>
          {active ? (
            <div className="howdi-lh-course">
              <div className="howdi-lh-cover" aria-hidden="true"><HowdiIcon name="learn" size={44} /></div>
              <div className="howdi-lh-course-body">
                {nextClass ? <span className="howdi-lh-tag">Live class course</span> : null}
                <h3>{active.title}</h3>
                <dl className="howdi-lh-facts">
                  {active.teacher_name ? <div><dt>Teacher</dt><dd>{active.teacher_name}</dd></div> : null}
                  <div><dt>Lessons</dt><dd>{active.lesson_count || 0}</dd></div>
                  {nextClass ? <div><dt>Next class</dt><dd>{classDate(nextClass.scheduled_start)}</dd></div> : null}
                  <div><dt>Progress</dt><dd>{progress}%</dd></div>
                </dl>
              </div>
              <div className="howdi-lh-course-actions">
                {nextClass ? <button type="button" className="howdi-lh-btn primary big" onClick={() => onOpenView("live")}><HowdiIcon name="play" size={18} /> Join class</button> : null}
                <button type="button" className={`howdi-lh-btn big ${nextClass ? "" : "primary"}`} onClick={() => onOpenView("my-learning")}>Continue learning</button>
              </div>
            </div>
          ) : (
            <div className="howdi-lh-empty">
              <b>{next?.title || "Your learning space is ready"}</b>
              <p>{next?.description || "Pick one useful skill and begin."}</p>
              <button type="button" className="howdi-lh-btn primary" onClick={onNextStep}>{nextLabel}</button>
            </div>
          )}
        </section>

        <aside className="howdi-lh-side">
          <section className="howdi-lh-card" aria-label="Classes ahead">
            <header><h2>Classes ahead</h2><button type="button" className="howdi-lh-link" onClick={() => onOpenView("live")}>View all</button></header>
            {[learnerHome?.next_direct_class, learnerHome?.next_group_class].filter(Boolean).map((c, i) => (
              <div key={i} className="howdi-lh-row">
                <span className="howdi-lh-ri"><HowdiIcon name={i ? "users" : "user"} size={20} /></span>
                <span><b>{c.course_title || c.batch_title || "Live class"}</b><small>{[c.teacher_name, classDate(c.scheduled_start)].filter(Boolean).join(" · ")}</small></span>
              </div>
            ))}
            {!nextClass ? <p className="howdi-lh-muted">No upcoming class yet.</p> : null}
          </section>
          <section className="howdi-lh-card" aria-label="Continue where you stopped">
            <header><h2>My courses</h2><button type="button" className="howdi-lh-link" onClick={() => onOpenView("my-learning")}>View all</button></header>
            {courses.slice(0, 3).map((c, i) => (
              <div key={c.course_id ?? i} className="howdi-lh-row">
                <span className="howdi-lh-ri"><HowdiIcon name="article" size={20} /></span>
                <span><b>{c.title}</b><span className="howdi-lh-bar"><i style={{ width: `${pct(c.progress)}%` }} /></span></span>
                <strong>{pct(c.progress)}%</strong>
              </div>
            ))}
            {!courses.length ? <p className="howdi-lh-muted">No courses yet.</p> : null}
          </section>
          <section className="howdi-lh-card howdi-lh-support" aria-label="Learner support">
            <span className="howdi-lh-ri"><HowdiIcon name="comment" size={20} /></span>
            <span><b>Learner support</b><small>Need help or a batch change?</small></span>
            <button type="button" className="howdi-lh-btn" onClick={() => onOpenView("support")}>Request support</button>
          </section>
        </aside>
      </div>
    </div>
  );
}
