// Learn Discovery & Catalog (Zen V2 L01 / L02 / L07)
import React, { useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import { Skel, safeImg } from "../connect/common";
import { inrFormat } from "./learnApi";

export function LearnDiscovery({ courses = [], categories = [], loading = false, error = "", query = "", onSearch, onSelectCourse, onNavigate, user }) {
  const [selectedCat, setSelectedCat] = useState("");
  const [pathModal, setPathModal] = useState(false);
  const [goal, setGoal] = useState("home");
  const [time, setTime] = useState("30");
  const [lang, setLang] = useState("en");

  const filtered = courses.filter((c) => {
    const matchCat = !selectedCat || c.category === selectedCat;
    const matchQ = !query || (c.title + " " + (c.tagline || "") + " " + c.category).toLowerCase().includes(query.toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <div className="v8l-discovery">
      {/* Zen V2 Hero Banner */}
      <header className="v8l-hero">
        <span className="v8l-kicker">LEARN & EARN</span>
        <h1>Learn a skill. Earn with it.</h1>
        <p>Short, practical lessons from verified HOWDI teachers. Finish a course to earn living proof on your Skill Passport.</p>
        
        <div className="v8l-hero-acts">
          <label className="v8c-field v8l-search">
            <span className="v8-sr">Search courses</span>
            <input
              value={query}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search crochet, tailoring, cooking, digital skills…"
              aria-label="Search courses"
            />
          </label>
          <button type="button" className="v8-btn v8-btn-outline v8l-path-btn" onClick={() => setPathModal(true)}>
            <V8Icon name="star" size={16} /> Find my learning path
          </button>
        </div>
      </header>

      {/* Categories Bar */}
      <div className="v8l-chips" role="tablist" aria-label="Course categories">
        {["", ...categories].map((c) => (
          <button
            key={c || "all"}
            type="button"
            role="tab"
            aria-selected={selectedCat === c}
            className={selectedCat === c ? "on" : ""}
            onClick={() => setSelectedCat(c)}
          >
            {c || "All Skills"}
          </button>
        ))}
      </div>

      {/* Economic Pathway Bridge (L07: Only if you want) */}
      <section className="v8l-bridge-card" aria-label="Earn with your skill">
        <div className="v8l-bridge-copy">
          <span className="v8l-bridge-sub">ECONOMIC PATHWAYS · ONLY IF YOU WANT</span>
          <h3>Turn your handmade or digital skills into income</h3>
          <p>Learn at your own pace. When you're ready, connect your proven skills directly to HOWDI Shop, Works, or Teaching.</p>
        </div>
        <div className="v8l-bridge-links">
          <button type="button" className="v8-link" onClick={() => onNavigate("courses")}>
            <V8Icon name="shop" size={14} /> Sell on Shop
          </button>
          <button type="button" className="v8-link" onClick={() => onNavigate("teach")}>
            <V8Icon name="star" size={14} /> Teach others
          </button>
          <button type="button" className="v8-link" onClick={() => onNavigate("mine")}>
            <V8Icon name="learn" size={14} /> Skill Passport
          </button>
        </div>
      </section>

      {/* Courses Grid */}
      <section className="v8l-catalog-section" aria-label="Course listings">
        <div className="v8l-section-head">
          <h2>{selectedCat ? `${selectedCat}` : "Featured Practical Courses"}</h2>
          <small className="v8c-muted">{filtered.length} course{filtered.length === 1 ? "" : "s"} available</small>
        </div>

        {loading ? (
          <div className="v8l-grid">
            <Skel h={220} r={16} />
            <Skel h={220} r={16} />
            <Skel h={220} r={16} />
          </div>
        ) : error ? (
          <p className="v8c-err" role="alert">{error}</p>
        ) : !filtered.length ? (
          <V8State
            icon="learn"
            title="No courses found"
            message={query || selectedCat ? "Try adjusting your search terms or selecting another category." : "Teachers are preparing courses right now. Check back soon."}
            actionLabel={query || selectedCat ? "View all courses" : undefined}
            onAction={query || selectedCat ? () => { setSelectedCat(""); onSearch(""); } : undefined}
          />
        ) : (
          <div className="v8l-grid">
            {filtered.map((c) => (
              <CourseCard key={c.public_key} course={c} onClick={() => onSelectCourse(c.public_key)} />
            ))}
          </div>
        )}
      </section>

      {/* Find My Learning Path Modal (L02) */}
      {pathModal && (
        <div className="v8l-modal-backdrop" onClick={() => setPathModal(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Find my learning path">
            <header className="v8l-modal-head">
              <h2>Find my learning path</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setPathModal(false)} aria-label="Close modal">×</button>
            </header>

            <div className="v8l-modal-body">
              <div className="v8l-modal-step">
                <b>1. What is your primary goal?</b>
                <div className="v8l-pill-group">
                  {[["home", "Earn from home"], ["hobby", "Learn a new hobby"], ["biz", "Start a small business"]].map(([k, label]) => (
                    <button key={k} type="button" className={`v8l-pill ${goal === k ? "selected" : ""}`} onClick={() => setGoal(k)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="v8l-modal-step">
                <b>2. How much time do you have daily?</b>
                <div className="v8l-pill-group">
                  {[["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour or more"]].map(([k, label]) => (
                    <button key={k} type="button" className={`v8l-pill ${time === k ? "selected" : ""}`} onClick={() => setTime(k)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="v8l-modal-step">
                <b>3. Preferred instruction language?</b>
                <div className="v8l-pill-group">
                  {[["en", "English"], ["te", "Telugu"], ["ta", "Tamil"], ["hi", "Hindi"]].map(([k, label]) => (
                    <button key={k} type="button" className={`v8l-pill ${lang === k ? "selected" : ""}`} onClick={() => setLang(k)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn" onClick={() => setPathModal(false)}>Cancel</button>
              <button
                type="button"
                className="v8-btn v8-btn-primary"
                onClick={() => {
                  setPathModal(false);
                  if (goal === "home") setSelectedCat("Crochet & Handmade");
                }}
              >
                Show recommended route
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

function CourseCard({ course, onClick }) {
  const c = course;
  return (
    <button type="button" className="v8-card v8l-card" onClick={onClick}>
      <span className="v8l-cover">
        {safeImg(c.image) ? <img src={c.image} alt="" /> : <V8Icon name="learn" size={32} />}
        <em>{c.free ? "Free" : inrFormat(c.price)}</em>
      </span>
      <b>{c.title}</b>
      {c.tagline ? <small className="v8l-card-tag">{c.tagline}</small> : null}
      <small className="v8l-card-meta">
        <span className="v8l-by">
          {c.by_howdi ? "HOWDI Learn" : c.teacher ? `@${c.teacher.public_username}` : "Teacher"}
          {c.teacher?.verified ? <V8Icon name="check" size={12} /> : null}
        </span>
        {" · "}{c.level}{" · "}{c.lessons} lessons{" · "}{c.minutes}m
      </small>
      {c.enrolled ? (
        <span className="v8l-prog">
          <span className="v8l-bar" role="progressbar" aria-valuenow={c.progress || 0} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${c.progress || 0}%` }} />
          </span>
          <small>{c.progress || 0}% complete</small>
        </span>
      ) : (
        <small className="v8c-muted">{c.learners || 0} learner{c.learners === 1 ? "" : "s"}</small>
      )}
    </button>
  );
}
