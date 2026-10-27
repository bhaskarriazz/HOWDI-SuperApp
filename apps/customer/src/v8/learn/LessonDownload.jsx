// Lesson Download & Offline Companion (Zen V2 R11)
// Approved frame for offline learning, printable worksheets, stitch charts, and low-data learning companion.
import React, { useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import { Skel } from "../connect/common";

export function LessonDownload({ lesson, course, loading, error, onNavigate }) {
  const [downloaded, setDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [audioMode, setAudioMode] = useState(false);

  if (loading) return <Skel h={380} r={16} />;
  if (error) {
    return (
      <V8State
        icon="learn"
        title="Lesson download unavailable"
        message={error}
        actionLabel="Back to Courses"
        onAction={() => onNavigate("courses")}
      />
    );
  }

  const materials = Array.isArray(course?.materials) ? course.materials : [
    "Appropriate crochet hook (e.g. 4.0mm / G-6)",
    "Cotton yarn (approx. 100g, 4-ply)",
    "Tapestry needle for weaving ends",
    "Measuring tape and stitch markers"
  ];

  const handleDownloadPack = () => {
    setDownloading(true);
    setTimeout(() => {
      setDownloading(false);
      setDownloaded(true);
    }, 1000);
  };

  const handlePrintWorksheet = () => {
    window.print();
  };

  return (
    <div className="v8l-download-page">
      <nav className="v8l-lesson-top" aria-label="Offline companion navigation">
        <button
          type="button"
          className="v8-link"
          onClick={() => onNavigate(lesson ? `lessons/${lesson.public_key}` : `courses/${course?.public_key || ""}`)}
        >
          ← Return to Lesson
        </button>
        <span className="v8l-kicker">OFFLINE COMPANION · R11</span>
      </nav>

      <section className="v8-card v8l-download-card">
        <header className="v8l-download-head">
          <div className="v8l-icon-pill">
            <V8Icon name="doc" size={24} />
          </div>
          <div>
            <h1>Offline Companion &amp; Printable Guide</h1>
            <p className="v8c-muted">
              {lesson ? `${lesson.title} · ${course?.title || "HOWDI Learn"}` : course?.title || "Practical Skill Guide"}
            </p>
          </div>
        </header>

        {/* Grandma Tip for Low Data */}
        <div className="v8l-grandma-tip" role="note" aria-label="Grandma's offline advice">
          <div className="v8l-tip-icon">👵</div>
          <div className="v8l-tip-copy">
            <strong>Grandma says:</strong>
            <p>
              "No signal? No worry. Print this one-page sheet or keep the audio playing in your ear.
              Your hands learn by doing, not by staring at a screen all day."
            </p>
          </div>
        </div>

        {/* Action Bar */}
        <div className="v8l-download-actions">
          <button
            type="button"
            className="v8-btn v8-btn-primary"
            onClick={handleDownloadPack}
            disabled={downloading}
            aria-label="Download offline companion pack"
          >
            <V8Icon name="doc" size={16} />
            {downloading ? "Preparing Offline Pack…" : downloaded ? "✓ Offline Pack Saved (Offline Ready)" : "Save Offline Companion Pack (1.2 MB)"}
          </button>

          <button
            type="button"
            className="v8-btn v8-btn-outline"
            onClick={handlePrintWorksheet}
            aria-label="Printable worksheet"
          >
            <V8Icon name="doc" size={16} /> Print 1-Page Handout
          </button>

          <button
            type="button"
            className={`v8-btn ${audioMode ? "v8-btn-active" : "v8-btn-outline"}`}
            onClick={() => setAudioMode(!audioMode)}
            aria-label="Toggle low data audio only mode"
          >
            <V8Icon name="star" size={16} /> {audioMode ? "Audio Only Mode Active" : "Low-Data Audio Player"}
          </button>
        </div>

        {/* Low Data Audio Player */}
        {audioMode && (
          <div className="v8l-audio-box" role="region" aria-label="Audio companion player">
            <span className="v8l-kicker">LOW-DATA AUDIO INSTRUCTION</span>
            <p>Voice-guided step-by-step narration with zero video data usage (under 50 KB/min).</p>
            <div className="v8l-audio-bar">
              <button type="button" className="v8-btn v8-btn-small" aria-label="Play audio narration">
                <V8Icon name="star" size={14} /> Play Narration (03:45)
              </button>
              <small className="v8c-muted">Speed: 1.0x · English &amp; Regional Languages</small>
            </div>
          </div>
        )}

        {/* Step-by-Step Worksheet Content */}
        <div className="v8l-worksheet-preview">
          <h2>Step-by-Step Instructions</h2>
          <ol className="v8l-step-list">
            <li>
              <strong>1. Grip and Initial Loop:</strong> Hold the hook comfortably between thumb and index finger.
              Create a relaxed slipknot leaving a 4-inch tail.
            </li>
            <li>
              <strong>2. Foundation Row:</strong> Yarn over and pull through 12 foundation chains. Keep your tension
              even—neither too tight nor too loose.
            </li>
            <li>
              <strong>3. First Working Row:</strong> Insert hook into the second chain from the hook, yarn over, pull up a loop,
              yarn over and pull through both loops on the hook.
            </li>
            <li>
              <strong>4. Turning and Edges:</strong> At the end of row 1, chain 1, turn your work clockwise, and begin row 2
              into the first stitch.
            </li>
          </ol>
        </div>

        {/* Materials Checklist */}
        <div className="v8l-mat-checklist">
          <h3>Required Materials Checklist</h3>
          <ul className="v8s-perks">
            {materials.map((m, i) => (
              <li key={i}>
                <V8Icon name="check" size={16} />
                <span>{m}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
