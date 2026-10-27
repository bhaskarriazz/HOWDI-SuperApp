// Course Complete Celebration & Next Opportunity (Zen V2 R12)
// Approved celebration state when course lessons are 100% completed.
// Unlocks living certificate proof, "I Can Do This" milestones, and economic opportunity bridge.
import React from "react";
import { V8Icon, V8State } from "../V8Shell";
import { Skel } from "../connect/common";

export function CourseComplete({ course, certificate, loading, error, onNavigate }) {
  if (loading) return <Skel h={380} r={16} />;
  if (error) {
    return (
      <V8State
        icon="learn"
        title="Course complete details unavailable"
        message={error}
        actionLabel="Back to My Learning"
        onAction={() => onNavigate("mine")}
      />
    );
  }

  const c = course || {};
  const certCode = certificate?.code || c.certificate?.code || "HOWDI-CR-VERIFIED";

  return (
    <div className="v8l-complete-page">
      <nav className="v8l-lesson-top" aria-label="Course complete navigation">
        <button type="button" className="v8-link" onClick={() => onNavigate("mine")}>
          ← Back to My Learning
        </button>
        <span className="v8l-kicker">COURSE COMPLETE · R12</span>
      </nav>

      <section className="v8-card v8l-complete-hero" aria-label="Congratulations">
        <div className="v8l-confetti-badge">🎓</div>
        <h1>Congratulations! You've Completed the Course</h1>
        <p className="v8l-complete-sub">
          You finished every lesson and demonstrated real practical skill in <strong>{c.title || "your course"}</strong>.
        </p>

        {/* Certificate Card */}
        <div className="v8l-cert-unlocked-card">
          <div className="v8l-cert-badge-row">
            <span className="v8l-tag-verified">
              <V8Icon name="check" size={14} /> Living Proof Verified
            </span>
            <span className="v8l-cert-code">ID: {certCode}</span>
          </div>
          <h3>Living Skill Certificate Issued</h3>
          <p className="v8c-muted">
            Issued to your HOWDI identity and permanently recorded on your Living Skill Passport.
          </p>

          <div className="v8l-cert-actions">
            <button
              type="button"
              className="v8-btn v8-btn-primary"
              onClick={() => onNavigate(`certificates/${certCode}`)}
              aria-label="View verified certificate"
            >
              <V8Icon name="award" size={16} /> View &amp; Print Certificate
            </button>
            <button
              type="button"
              className="v8-btn v8-btn-outline"
              onClick={() => onNavigate("passport")}
              aria-label="View Living Skill Passport"
            >
              <V8Icon name="learn" size={16} /> View Living Skill Passport
            </button>
          </div>
        </div>

        {/* Grandma Says Emotional Milestone */}
        <div className="v8l-grandma-tip" role="note" aria-label="Grandma's congratulation">
          <div className="v8l-tip-icon">👵</div>
          <div className="v8l-tip-copy">
            <strong>Grandma says:</strong>
            <p>
              "You started with a single piece of yarn and a hook. Now you can make a real, finished piece
              with your own two hands. Nobody can take this skill away from you. Be proud of your work!"
            </p>
          </div>
        </div>

        {/* I Can Do This Milestones */}
        <div className="v8l-milestones-box">
          <h3>Your Practical Milestones ("I Can Do This")</h3>
          <ul className="v8s-perks">
            <li>
              <V8Icon name="check" size={16} />
              <span>Grip, tension control, and consistent foundation rows</span>
            </li>
            <li>
              <V8Icon name="check" size={16} />
              <span>Turning edges without dropping or gaining stitches</span>
            </li>
            <li>
              <V8Icon name="check" size={16} />
              <span>Finishing and weaving ends cleanly for durable everyday use</span>
            </li>
          </ul>
        </div>

        {/* Opportunity Bridge: What's Next? */}
        <div className="v8l-bridge-card">
          <div className="v8l-bridge-copy">
            <span className="v8l-bridge-sub">ECONOMIC OPPORTUNITY BRIDGES · CHOOSE YOUR PATH</span>
            <h2>What would you like to do with this skill?</h2>
            <p>HOWDI connects your proven skill directly to income, commerce, and community opportunities.</p>
          </div>

          <div className="v8l-opportunity-grid">
            {/* Pathway 1: Sell on Shop */}
            <div className="v8-card v8l-path-card">
              <div className="v8l-path-icon">
                <V8Icon name="shop" size={24} />
              </div>
              <h4>Make &amp; Sell on Shop</h4>
              <p>Turn your handmade pieces into products. Open a seller store on HOWDI Shop with zero listing fee.</p>
              <button
                type="button"
                className="v8-btn v8-btn-outline v8-btn-small"
                onClick={() => onNavigate("courses")}
              >
                Sell on Shop →
              </button>
            </div>

            {/* Pathway 2: Custom Orders on Works */}
            <div className="v8-card v8l-path-card">
              <div className="v8l-path-icon">
                <V8Icon name="work" size={24} />
              </div>
              <h4>Take Orders on Works</h4>
              <p>Accept custom alteration, crafting, or tailoring requests from nearby customers on HOWDI Works.</p>
              <button
                type="button"
                className="v8-btn v8-btn-outline v8-btn-small"
                onClick={() => onNavigate("courses")}
              >
                Custom Orders on Works →
              </button>
            </div>

            {/* Pathway 3: Teach Others */}
            <div className="v8-card v8l-path-card">
              <div className="v8l-path-icon">
                <V8Icon name="star" size={24} />
              </div>
              <h4>Teach Others on Learn</h4>
              <p>Share what you've mastered. Apply for the verified Teacher role and host live micro-batches.</p>
              <button
                type="button"
                className="v8-btn v8-btn-outline v8-btn-small"
                onClick={() => onNavigate("apply/teacher")}
              >
                Apply as Teacher →
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
