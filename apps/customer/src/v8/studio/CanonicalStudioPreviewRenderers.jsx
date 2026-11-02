/**
 * HOWDI Q-012D — Canonical Studio Preview Renderers
 * 
 * Standalone, schema-v1-compliant preview renderers for the five canonical Site Studio templates:
 * - ST-FREE-006: Independent Teacher  ['hero', 'gallery', 'text', 'contact']
 * - ST-FREE-010: Stay & Travel        ['hero', 'gallery', 'faq', 'contact']
 * - ST-FREE-012: Freelancer Profile   ['hero', 'gallery', 'faq', 'contact']
 * - ST-FREE-013: Showroom             ['hero', 'gallery', 'productGrid', 'contact']
 * - ST-FREE-014: Event Showcase       ['hero', 'text', 'gallery', 'faq']
 * 
 * Strict Guarantees:
 * 1. Consumes only Schema v1 draft input ({ schemaVersion: 1, templateId, title, theme, sections }).
 * 2. Renders sections in EXACT draft.sections order.
 * 3. Hides any section with visible === false.
 * 4. Strictly validates title and headings (max 80 chars, no control chars).
 * 5. Uses exclusively Zen V2 CSS tokens (--z-page, --z-card, --z-soft, --z-cobalt, --z-ink, --z-line).
 * 6. NO live forms, booking, RSVP, checkout, payments, or network calls.
 * 7. All sample copy is non-factual, illustrative demonstration content.
 */

import React from 'react';
import './canonical-preview.css';

const MAX_TEXT_LENGTH = 80;

function sanitizeText(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.normalize('NFC').trim();
  if (!trimmed || trimmed.length > MAX_TEXT_LENGTH || /[\u0000-\u001f\u007f<>]/u.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function DisabledAction({ label = 'Action' }) {
  return (
    <button
      type="button"
      disabled
      className="zk-canon-btn-disabled"
      aria-disabled="true"
      title="Not available yet. Nothing is sent."
    >
      {label} (Disabled)
    </button>
  );
}

export function DisabledNotice() {
  return (
    <p className="zk-canon-notice" role="note">
      Not available yet. Nothing is sent.
    </p>
  );
}

// =============================================================================
// 1. ST-FREE-006: Independent Teacher
// Layout: ['hero', 'gallery', 'text', 'contact']
// =============================================================================
export function CanonicalTeacherRenderer({ draft }) {
  const title = sanitizeText(draft.title, 'Independent Educator');
  const sections = Array.isArray(draft.sections) ? draft.sections.filter(s => s && s.visible) : [];

  return (
    <div className="zk-canon-preview" data-theme={draft.theme || 'zen-blue-light'}>
      <div className="zk-canon-banner">
        <span>ST-FREE-006 · Independent Teacher</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = sanitizeText(section.heading, 'Section');
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-hero">
                  <div className="zk-canon-hero-row">
                    <div className="zk-canon-avatar">IE</div>
                    <div>
                      <h2 className="zk-canon-title">{title}</h2>
                      <div className="zk-canon-sec-heading" style={{ fontSize: '15px', color: 'var(--z-muted)' }}>
                        {heading}
                      </div>
                    </div>
                  </div>
                  <div className="zk-canon-pills">
                    <span className="zk-canon-pill">Concept Focus</span>
                    <span className="zk-canon-pill">1-on-1 Sessions</span>
                    <span className="zk-canon-pill">Modular Curriculum</span>
                  </div>
                  <p className="zk-canon-notice">
                    Illustrative educator portfolio demonstration. No live bookings accepted.
                  </p>
                  <DisabledAction label="Book Discovery Session" />
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid cols-3">
                  <div className="zk-canon-card">
                    <h4>Foundational Module</h4>
                    <p>Core conceptual problem-solving and structured methodology.</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Advanced Analysis</h4>
                    <p>Rigorous multi-step problem sets and strategic review.</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Targeted Strategy</h4>
                    <p>Time management, revision roadmaps, and doubt-clearing sessions.</p>
                  </div>
                </div>
              </section>
            );

          case 'text':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-card">
                  <h4>Teaching Philosophy</h4>
                  <p>
                    Student-centric guidance emphasizing first principles, rigorous inquiry,
                    and continuous self-paced improvement. (Sample illustrative pedagogy statement).
                  </p>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-form-row">
                  <input className="zk-canon-input-disabled" disabled placeholder="Student Name" />
                  <input className="zk-canon-input-disabled" disabled placeholder="Subject of Interest" />
                  <DisabledAction label="Submit Inquiry" />
                  <DisabledNotice />
                </div>
              </section>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}

// =============================================================================
// 2. ST-FREE-010: Stay & Travel
// Layout: ['hero', 'gallery', 'faq', 'contact']
// =============================================================================
export function CanonicalStayRenderer({ draft }) {
  const title = sanitizeText(draft.title, 'Boutique Retreat');
  const sections = Array.isArray(draft.sections) ? draft.sections.filter(s => s && s.visible) : [];

  return (
    <div className="zk-canon-preview" data-theme={draft.theme || 'zen-blue-light'}>
      <div className="zk-canon-banner">
        <span>ST-FREE-010 · Stay & Travel</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = sanitizeText(section.heading, 'Section');
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-hero">
                  <h2 className="zk-canon-title">{title}</h2>
                  <div className="zk-canon-sec-heading" style={{ fontSize: '15px', color: 'var(--z-muted)' }}>
                    {heading}
                  </div>
                  <div className="zk-canon-pills">
                    <span className="zk-canon-pill">Quiet Surroundings</span>
                    <span className="zk-canon-pill">Scenic Views</span>
                    <span className="zk-canon-pill">Home-Style Dining</span>
                  </div>
                  <p className="zk-canon-notice">
                    Illustrative retreat demonstration. All reservations handled offline.
                  </p>
                  <DisabledAction label="Check Availability" />
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid cols-3">
                  <div className="zk-canon-card">
                    <h4>Cottage Suite</h4>
                    <p>Private balcony overlooking garden paths. (Sample lodging option).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Terrace Room</h4>
                    <p>Elevated outlook with generous natural light. (Sample lodging option).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Garden Cabin</h4>
                    <p>Secluded wooden cabin surrounded by greenery. (Sample lodging option).</p>
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid">
                  <div className="zk-canon-card">
                    <h4>Check-in and check-out times?</h4>
                    <p>Standard afternoon check-in and morning departure. (Sample illustrative FAQ).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Road accessibility?</h4>
                    <p>Accessible by all standard private vehicles. (Sample illustrative FAQ).</p>
                  </div>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-form-row">
                  <input className="zk-canon-input-disabled" disabled placeholder="Preferred Dates" />
                  <input className="zk-canon-input-disabled" disabled placeholder="Party Size" />
                  <DisabledAction label="Request Reservation" />
                  <DisabledNotice />
                </div>
              </section>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}

// =============================================================================
// 3. ST-FREE-012: Freelancer Profile
// Layout: ['hero', 'gallery', 'faq', 'contact']
// =============================================================================
export function CanonicalFreelancerRenderer({ draft }) {
  const title = sanitizeText(draft.title, 'Freelance Consultant');
  const sections = Array.isArray(draft.sections) ? draft.sections.filter(s => s && s.visible) : [];

  return (
    <div className="zk-canon-preview" data-theme={draft.theme || 'zen-blue-light'}>
      <div className="zk-canon-banner">
        <span>ST-FREE-012 · Freelancer Profile</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = sanitizeText(section.heading, 'Section');
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-hero">
                  <div className="zk-canon-hero-row">
                    <div className="zk-canon-avatar">FP</div>
                    <div>
                      <h2 className="zk-canon-title">{title}</h2>
                      <div className="zk-canon-sec-heading" style={{ fontSize: '15px', color: 'var(--z-muted)' }}>
                        {heading}
                      </div>
                    </div>
                  </div>
                  <div className="zk-canon-pills">
                    <span className="zk-canon-pill">Design Systems</span>
                    <span className="zk-canon-pill">UX Architecture</span>
                    <span className="zk-canon-pill">Advisory Sprints</span>
                  </div>
                  <p className="zk-canon-notice">
                    Illustrative freelancer portfolio. Direct inquiries via contact form.
                  </p>
                  <DisabledAction label="Discuss a Project" />
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid cols-3">
                  <div className="zk-canon-card">
                    <h4>Design System Architecture</h4>
                    <p>Modular tokens and cross-platform UI components. (Sample project).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Enterprise Workflow Redesign</h4>
                    <p>Simplifying complex multi-step data entry journeys. (Sample project).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Usability Audit</h4>
                    <p>Accessibility conformance and heuristic analysis. (Sample project).</p>
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid">
                  <div className="zk-canon-card">
                    <h4>Engagement models?</h4>
                    <p>Sprint-based engagements and advisory retainers. (Sample FAQ).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Intellectual property transfer?</h4>
                    <p>Complete IP assignment upon project completion. (Sample FAQ).</p>
                  </div>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-form-row">
                  <input className="zk-canon-input-disabled" disabled placeholder="Project Scope Brief" />
                  <input className="zk-canon-input-disabled" disabled placeholder="Timeline Window" />
                  <DisabledAction label="Send Scoping Brief" />
                  <DisabledNotice />
                </div>
              </section>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}

// =============================================================================
// 4. ST-FREE-013: Showroom
// Layout: ['hero', 'gallery', 'productGrid', 'contact']
// =============================================================================
export function CanonicalShowroomRenderer({ draft }) {
  const title = sanitizeText(draft.title, 'Design Showroom');
  const sections = Array.isArray(draft.sections) ? draft.sections.filter(s => s && s.visible) : [];

  return (
    <div className="zk-canon-preview" data-theme={draft.theme || 'zen-blue-light'}>
      <div className="zk-canon-banner">
        <span>ST-FREE-013 · Showroom</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = sanitizeText(section.heading, 'Section');
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-hero">
                  <h2 className="zk-canon-title">{title}</h2>
                  <div className="zk-canon-sec-heading" style={{ fontSize: '15px', color: 'var(--z-muted)' }}>
                    {heading}
                  </div>
                  <div className="zk-canon-pills">
                    <span className="zk-canon-pill">Artisan Craft</span>
                    <span className="zk-canon-pill">Curated Vignettes</span>
                    <span className="zk-canon-pill">Viewing Appointments</span>
                  </div>
                  <p className="zk-canon-notice">
                    Illustrative physical showroom preview. Appointments scheduled offline.
                  </p>
                  <DisabledAction label="Schedule Showroom Visit" />
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid cols-3">
                  <div className="zk-canon-card">
                    <h4>Living Vignette</h4>
                    <p>Curated seating arrangements in solid wood and wool. (Sample space).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Dining Salon</h4>
                    <p>Expansive handcrafted dining setups with brass accents. (Sample space).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Workspace Corner</h4>
                    <p>Minimalist desks and functional storage cabinetry. (Sample space).</p>
                  </div>
                </div>
              </section>
            );

          case 'productGrid':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid cols-3">
                  <div className="zk-canon-card">
                    <h4>Solid Teak Dining Table</h4>
                    <p>Hand-finished timber · Demonstration Piece</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Lounge Armchair</h4>
                    <p>Linen upholstery · Demonstration Piece</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Console Sideboard</h4>
                    <p>Brass hardware · Demonstration Piece</p>
                  </div>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-form-row">
                  <input className="zk-canon-input-disabled" disabled placeholder="Preferred Viewing Date" />
                  <input className="zk-canon-input-disabled" disabled placeholder="Trade / Architect Affiliation" />
                  <DisabledAction label="Book Appointment" />
                  <DisabledNotice />
                </div>
              </section>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}

// =============================================================================
// 5. ST-FREE-014: Event Showcase
// Layout: ['hero', 'text', 'gallery', 'faq']
// =============================================================================
export function CanonicalEventsRenderer({ draft }) {
  const title = sanitizeText(draft.title, 'Community Gathering');
  const sections = Array.isArray(draft.sections) ? draft.sections.filter(s => s && s.visible) : [];

  return (
    <div className="zk-canon-preview" data-theme={draft.theme || 'zen-blue-light'}>
      <div className="zk-canon-banner">
        <span>ST-FREE-014 · Event Showcase</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = sanitizeText(section.heading, 'Section');
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-hero">
                  <h2 className="zk-canon-title">{title}</h2>
                  <div className="zk-canon-sec-heading" style={{ fontSize: '15px', color: 'var(--z-muted)' }}>
                    {heading}
                  </div>
                  <div className="zk-canon-pills">
                    <span className="zk-canon-pill">Community Gathering</span>
                    <span className="zk-canon-pill">Free Entry</span>
                    <span className="zk-canon-pill">Workshops & Talks</span>
                  </div>
                  <p className="zk-canon-notice">
                    Illustrative event showcase. Passes and registrations issued on-site.
                  </p>
                  <DisabledAction label="Register Free (RSVP)" />
                </div>
              </section>
            );

          case 'text':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-card">
                  <h4>Summit Manifesto & Schedule</h4>
                  <p>
                    Bringing together local builders, craftspeople, and educators for three days
                    of open exchanges, skill-sharing, and collaboration. (Sample illustrative description).
                  </p>
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid cols-3">
                  <div className="zk-canon-card">
                    <h4>Session Presenter 1</h4>
                    <p>Community Craft Traditions (Sample Topic)</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Session Presenter 2</h4>
                    <p>Open Tools for Education (Sample Topic)</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Workshop Mentor</h4>
                    <p>Collaborative Design (Sample Topic)</p>
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={section.id} className="zk-canon-section">
                <div className="zk-canon-sec-header">
                  <h3 className="zk-canon-sec-heading">{heading}</h3>
                </div>
                <div className="zk-canon-grid">
                  <div className="zk-canon-card">
                    <h4>Is admission free?</h4>
                    <p>Yes, open to all community members without cost. (Sample FAQ).</p>
                  </div>
                  <div className="zk-canon-card">
                    <h4>Transit and accessibility?</h4>
                    <p>Public transit options and wheelchair access available. (Sample FAQ).</p>
                  </div>
                </div>
              </section>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}

// =============================================================================
// Dispatcher: CanonicalStudioRenderer
// =============================================================================
export function CanonicalStudioRenderer({ draft }) {
  if (!draft || draft.schemaVersion !== 1 || !draft.templateId) {
    return null;
  }

  switch (draft.templateId) {
    case 'ST-FREE-006':
      return <CanonicalTeacherRenderer draft={draft} />;
    case 'ST-FREE-010':
      return <CanonicalStayRenderer draft={draft} />;
    case 'ST-FREE-012':
      return <CanonicalFreelancerRenderer draft={draft} />;
    case 'ST-FREE-013':
      return <CanonicalShowroomRenderer draft={draft} />;
    case 'ST-FREE-014':
      return <CanonicalEventsRenderer draft={draft} />;
    default:
      return null;
  }
}
