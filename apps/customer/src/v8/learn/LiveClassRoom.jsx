// Live Class & Practice Session Room (Zen V2 L09)
// Approved frame or proposal, preview-labelled.
// Includes pre-class readiness check (mic/camera/materials) and interactive live class session state.
import React, { useState } from "react";
import { V8Icon } from "../V8Shell";

export function LiveClassRoom({ batch, onNavigate }) {
  const [readinessDone, setReadinessDone] = useState(false);
  const [hasMaterials, setHasMaterials] = useState(true);
  const [micChecked, setMicChecked] = useState(true);
  const [videoChecked, setVideoChecked] = useState(true);
  const [handRaised, setHandRaised] = useState(false);
  const [doubtText, setDoubtText] = useState("");
  const [chatMessages, setChatMessages] = useState([
    { sender: "@ananya_crochet", time: "10:02 AM", text: "Welcome everyone! Please have your 4mm hooks ready." },
    { sender: "@priya_k", time: "10:03 AM", text: "Ready with yellow cotton yarn!" },
  ]);

  const b = batch || {
    title: "Crochet Masterclass: Live Weekend Hands-On",
    teacher: { public_username: "ananya_crochet", display_name: "Ananya Sharma" },
    time: "10:00 AM – 11:00 AM IST",
    participants: 12,
    max_capacity: 15,
  };

  const handleSendDoubt = (e) => {
    e.preventDefault();
    if (!doubtText.trim()) return;
    setChatMessages((prev) => [
      ...prev,
      { sender: "You", time: "Just now", text: doubtText.trim() },
    ]);
    setDoubtText("");
  };

  return (
    <div className="v8l-live-page">
      <nav className="v8l-lesson-top" aria-label="Live session navigation">
        <button type="button" className="v8-link" onClick={() => onNavigate("courses")}>
          ← Back to Courses
        </button>
        <span className="v8l-kicker">LIVE INTERACTIVE CLASS · L09</span>
      </nav>

      {/* Customer-friendly preview disclaimer */}
      <div className="v8l-school-integration-notice" role="note" aria-label="Live session status">
        <strong>Live Interactive Room — Preview Session</strong>
        <span>
          Live interactive classrooms are operating in scheduled preview mode.
          Real-time video/audio channels will connect during your teacher's scheduled time.
        </span>
      </div>

      {!readinessDone ? (
        /* Pre-Class Readiness Check (Vision Section 8) */
        <section className="v8-card v8l-readiness-card" aria-label="Pre-class readiness check">
          <header className="v8l-readiness-head">
            <span className="v8l-kicker">STEP 1 OF 2 · CLASS READINESS CHECK</span>
            <h1>Check Your Tools Before Entering</h1>
            <p className="v8c-muted">Ensure your hands and device are ready so you can learn without interruption.</p>
          </header>

          <div className="v8l-readiness-list">
            <label className="v8l-check-row">
              <input
                type="checkbox"
                checked={hasMaterials}
                onChange={(e) => setHasMaterials(e.target.checked)}
              />
              <span>
                <strong>Materials Ready:</strong> I have my crochet hook, practice yarn, and scissors with me.
              </span>
            </label>

            <label className="v8l-check-row">
              <input
                type="checkbox"
                checked={micChecked}
                onChange={(e) => setMicChecked(e.target.checked)}
              />
              <span>
                <strong>Microphone &amp; Audio:</strong> I can hear teacher audio clearly and speak when asked.
              </span>
            </label>

            <label className="v8l-check-row">
              <input
                type="checkbox"
                checked={videoChecked}
                onChange={(e) => setVideoChecked(e.target.checked)}
              />
              <span>
                <strong>Camera Angle:</strong> Positioned so the teacher can see my hands working if I need help.
              </span>
            </label>
          </div>

          <div className="v8l-grandma-tip" role="note" aria-label="Grandma's readiness tip">
            <div className="v8l-tip-icon">👵</div>
            <div className="v8l-tip-copy">
              <strong>Grandma says:</strong>
              <p>
                "Sit near natural light if possible. Clear your table so your yarn doesn't tangle.
                Don't be shy about asking questions—mistakes are where the magic starts!"
              </p>
            </div>
          </div>

          <div className="v8l-readiness-actions">
            <button
              type="button"
              className="v8-btn v8-btn-primary"
              disabled={!hasMaterials || !micChecked || !videoChecked}
              onClick={() => setReadinessDone(true)}
              aria-label="Enter live classroom"
            >
              Enter Live Classroom →
            </button>
            <button
              type="button"
              className="v8-btn v8-btn-outline"
              onClick={() => onNavigate("courses")}
            >
              I Need Materials / Reschedule
            </button>
          </div>
        </section>
      ) : (
        /* Live Classroom Active Stage */
        <section className="v8-card v8l-live-stage" aria-label="Live classroom">
          <header className="v8l-stage-header">
            <div>
              <span className="v8l-tag-live">● LIVE NOW</span>
              <h2>{b.title}</h2>
              <p className="v8c-muted">
                Conducted by @{b.teacher?.public_username} · {b.time} · {b.participants} learners present
              </p>
            </div>
            <div className="v8l-stage-badges">
              <button
                type="button"
                className={`v8-btn ${handRaised ? "v8-btn-active" : "v8-btn-outline"}`}
                onClick={() => setHandRaised(!handRaised)}
                aria-label="Raise hand to ask doubt"
              >
                ✋ {handRaised ? "Hand Raised (Teacher Notified)" : "Raise Hand"}
              </button>
            </div>
          </header>

          <div className="v8l-stage-grid">
            {/* Live Video / Demonstration Viewport */}
            <div className="v8l-stage-video" role="region" aria-label="Teacher video stream">
              <div className="v8l-video-placeholder">
                <V8Icon name="play" size={48} />
                <p>Teacher Hands Demonstration Camera</p>
                <small className="v8c-muted">HD Live Stream · Low-latency enabled</small>
              </div>

              {/* In-stream Grandma Prompt */}
              <div className="v8l-stream-prompt" role="note">
                👵 <strong>Watch Grandma's Hands:</strong> Pay attention to the index finger guiding the yarn tension.
              </div>
            </div>

            {/* Live Q&A / Doubts Sidebar */}
            <div className="v8l-stage-sidebar" role="region" aria-label="Class Q&A and doubts">
              <div className="v8l-chat-head">
                <h3>Live Doubts &amp; Chat</h3>
                <small className="v8c-muted">{chatMessages.length} messages</small>
              </div>

              <div className="v8l-chat-stream">
                {chatMessages.map((msg, i) => (
                  <div key={i} className="v8l-chat-msg">
                    <div className="v8l-chat-meta">
                      <b>{msg.sender}</b>
                      <small>{msg.time}</small>
                    </div>
                    <p>{msg.text}</p>
                  </div>
                ))}
              </div>

              <form className="v8l-chat-input-bar" onSubmit={handleSendDoubt}>
                <input
                  type="text"
                  value={doubtText}
                  onChange={(e) => setDoubtText(e.target.value)}
                  placeholder="Ask the teacher a question…"
                  aria-label="Ask the teacher a question"
                />
                <button type="submit" className="v8-btn v8-btn-primary" aria-label="Send question">
                  Send
                </button>
              </form>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
