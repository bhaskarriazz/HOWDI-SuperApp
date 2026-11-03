/**
 * HOWDI Q-012D-R1 — Canonical Studio Preview Renderers (Exact Schema v1 Contract)
 * Approved Reference: Q-012D-R1 Studio Preview Visual Correction Report (19 pages)
 * 
 * Standalone, schema-v1-compliant preview renderers for the five canonical Site Studio templates:
 * - ST-FREE-006: Independent Teacher  ['hero', 'gallery', 'text', 'contact']
 * - ST-FREE-010: Stay & Travel         ['hero', 'gallery', 'faq', 'contact']
 * - ST-FREE-012: Freelancer Profile    ['hero', 'gallery', 'faq', 'contact']
 * - ST-FREE-013: Showroom              ['hero', 'gallery', 'productGrid', 'contact']
 * - ST-FREE-014: Event Showcase        ['hero', 'text', 'gallery', 'faq']
 * 
 * Strict Guarantees:
 * 1. Consumes only Schema v1 draft input ({ schemaVersion: 1, templateId, title, theme, sections, nextSectionId }).
 * 2. Exactly six draft keys and four section keys: any missing or extra key throws UNSUPPORTED_FIELD.
 * 3. Enforces valid nextSectionId (1..10000 safe integer), throws INVALID_COUNTER if missing/invalid/out-of-range.
 * 4. Refuses (throws INVALID_TEXT) on invalid/overlength text (>80 chars) or reserved control characters.
 * 5. Refuses unknown template IDs (UNKNOWN_TEMPLATE) and unapproved themes (INVALID_THEME).
 * 6. Renders sections in EXACT draft.sections order.
 * 7. Hides any section with visible === false.
 * 8. Resolves canonical IDs directly to verified React preview components.
 * 9. Uses exclusively Zen V2 CSS tokens (--z-page, --z-card, --z-soft, --z-cobalt, --z-ink, --z-line, --z-tile, --z-muted).
 * 10. NO live forms, booking, RSVP, checkout, payments, or network calls.
 * 11. All sample copy is non-factual, illustrative demonstration content.
 */

import React from 'react';
import './canonical-preview.css';

export const MAX_TEXT_LENGTH = 80;
const ALLOWED_THEMES = new Set(['zen-blue-light', 'zen-blue-dark']);
const ALLOWED_SECTION_TYPES = new Set(['hero', 'text', 'gallery', 'productGrid', 'faq', 'contact', 'footer']);
const DRAFT_KEYS = Object.freeze(['schemaVersion', 'templateId', 'title', 'theme', 'sections', 'nextSectionId']);
const SECTION_KEYS = Object.freeze(['id', 'type', 'heading', 'visible']);
const CANONICAL_ID = /^ST-FREE-[0-9]{3}$/u;
const SECTION_ID = /^sec-[0-9]{1,4}$/u;
const RESERVED = /[\u0000-\u001f\u007f<>]/u;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) &&
    Object.getPrototypeOf(v) === Object.prototype;
}

// Exactly these keys: none missing, none extra
function exactKeys(value, allowed, code, what) {
  const keys = Reflect.ownKeys(value);
  if (keys.length !== allowed.length || keys.some((k) => typeof k !== 'string' || !allowed.includes(k))) {
    fail(code, `Unsupported or missing ${what} field`);
  }
}

export function cleanText(value, limit = MAX_TEXT_LENGTH, what = 'Text') {
  if (typeof value !== 'string') {
    fail('INVALID_TEXT', `${what} must be text`);
  }
  const result = value.normalize('NFC').trim();
  if (!result || result.length > limit || RESERVED.test(result)) {
    fail('INVALID_TEXT', `${what} must be 1 to ${limit} characters without reserved characters`);
  }
  return result;
}

export function validateDraftForPreview(draft) {
  if (!isPlainObject(draft)) {
    fail('INVALID_DRAFT', 'A draft must be a plain object');
  }
  exactKeys(draft, DRAFT_KEYS, 'UNSUPPORTED_FIELD', 'draft');
  if (draft.schemaVersion !== 1) {
    fail('INVALID_DRAFT', 'Only schema version 1 is supported');
  }
  if (typeof draft.templateId !== 'string' || !CANONICAL_ID.test(draft.templateId)) {
    fail('UNKNOWN_TEMPLATE', 'Unknown template');
  }
  if (!CANONICAL_RENDERER_COMPONENTS[draft.templateId]) {
    fail('UNKNOWN_TEMPLATE', `Unsupported or unknown canonical template ID: ${draft.templateId}`);
  }
  cleanText(draft.title, MAX_TEXT_LENGTH, 'The title');
  if (typeof draft.theme !== 'string' || !ALLOWED_THEMES.has(draft.theme)) {
    fail('INVALID_THEME', 'Unknown look');
  }
  if (!Array.isArray(draft.sections) || draft.sections.length < 1 || draft.sections.length > 24) {
    fail('INVALID_SECTIONS', 'Invalid number of sections');
  }

  const ids = new Set();
  for (const s of draft.sections) {
    if (!isPlainObject(s)) {
      fail('INVALID_SECTION', 'A section must be a plain object');
    }
    exactKeys(s, SECTION_KEYS, 'UNSUPPORTED_FIELD', 'section');
    if (typeof s.id !== 'string' || !SECTION_ID.test(s.id) || ids.has(s.id)) {
      fail('INVALID_SECTION', 'Invalid or repeated section id');
    }
    ids.add(s.id);
    if (typeof s.type !== 'string' || !ALLOWED_SECTION_TYPES.has(s.type)) {
      fail('INVALID_SECTION', 'Unknown section type');
    }
    cleanText(s.heading, MAX_TEXT_LENGTH, 'A section heading');
    if (typeof s.visible !== 'boolean') {
      fail('INVALID_SECTION', 'Section visibility must be true or false');
    }
  }

  if (!Number.isSafeInteger(draft.nextSectionId) || draft.nextSectionId < 1 || draft.nextSectionId > 10000) {
    fail('INVALID_COUNTER', 'Invalid section counter');
  }

  return draft;
}

/**
 * Derive 2-letter uppercase initials from draft title (P1-5).
 */
export function deriveInitials(title) {
  if (!title || typeof title !== 'string') return 'HW';
  const clean = title.normalize('NFC').trim().replace(/[^a-zA-Z0-9\s]/g, '');
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'HW';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * Accessible disabled action component with lock icon and helper text (P0-3, P1-3, Criterion 7).
 */
export function DisabledAction({ label = 'Action', helperText = 'Not available yet. Nothing is sent.', actionId }) {
  const btnId = actionId || `btn-action-${Math.random().toString(36).slice(2, 7)}`;
  const helperId = `helper-${btnId}`;

  return (
    <div className="zk-canon-action-wrap">
      <button
        type="button"
        id={btnId}
        tabIndex={0}
        aria-disabled="true"
        aria-describedby={helperId}
        className="zk-canon-btn-primary-disabled"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); } }}
      >
        <svg className="zk-canon-btn-lock-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
        <span>{label}</span>
      </button>
      <p id={helperId} className="zk-canon-helper-line">
        {helperText}
      </p>
    </div>
  );
}

/**
 * Single top preview notice ribbon (P1-2, Criterion 6).
 */
export function DisabledNotice() {
  return (
    <div className="zk-canon-ribbon" role="note">
      <svg className="zk-canon-ribbon-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <span>Illustrative preview · sample content · actions are off</span>
    </div>
  );
}

// =============================================================================
// 1. ST-FREE-006: Independent Teacher
// Layout: ['hero', 'gallery', 'text', 'contact']
// Signature: Profile header, numbered learning path, quote block, labelled fields
// =============================================================================
export function CanonicalTeacherRenderer({ draft }) {
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const initials = deriveInitials(title);
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview zk-canon-preview--teacher" data-theme={validated.theme} data-testid="ST-FREE-006">
      <DisabledNotice />

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
                <div className="zk-canon-hero-split">
                  <div className="zk-canon-hero-left">
                    <div className="zk-canon-profile-row">
                      <div className="zk-canon-avatar" aria-hidden="true">{initials}</div>
                      <div>
                        <h1 className="zk-canon-title">{title}</h1>
                        <p className="zk-canon-subtitle">{heading}</p>
                      </div>
                    </div>
                    <div className="zk-canon-pills" style={{ marginTop: '16px' }}>
                      <span className="zk-canon-pill">Concept Focus</span>
                      <span className="zk-canon-pill">1-on-1 Sessions</span>
                      <span className="zk-canon-pill">Modular Curriculum</span>
                    </div>
                  </div>

                  <div className="zk-canon-glance-card">
                    <h3 style={{ margin: 0, fontSize: '15px' }}>At a glance</h3>
                    <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--z-muted)' }}>
                      Personalized syllabus modules, structured diagnostic evaluations, and weekly mentorship sprints.
                    </p>
                    <DisabledAction
                      label="Request Discovery Session"
                      helperText="Bookings aren't open in this preview. Not available yet. Nothing is sent."
                      actionId="teacher-hero-act"
                    />
                  </div>
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-stepper">
                  <div className="zk-canon-step-card">
                    <span className="zk-canon-step-badge">01</span>
                    <h3>Foundational Module</h3>
                    <p>Core conceptual problem-solving, rigorous mathematical principles, and analytical proofs.</p>
                  </div>
                  <div className="zk-canon-step-card">
                    <span className="zk-canon-step-badge">02</span>
                    <h3>Advanced Mentorship</h3>
                    <p>Olympiad-level competition strategies, complex proofs, and applied abstract thinking.</p>
                  </div>
                  <div className="zk-canon-step-card">
                    <span className="zk-canon-step-badge">03</span>
                    <h3>Targeted Problem Solving</h3>
                    <p>Individualized weekly diagnostic labs addressing specific student growth vectors.</p>
                  </div>
                </div>
              </section>
            );

          case 'text':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="text">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                </div>
                <div className="zk-canon-quote-block">
                  <div className="zk-canon-quote-label">Teaching Philosophy</div>
                  <p className="zk-canon-quote-text">
                    "We prioritize deep mathematical intuition over rote pattern memorization. Every student develops structured analytical confidence through guided dialectic inquiry."
                  </p>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-card">
                  <div className="zk-canon-form-grid-2">
                    <div className="zk-canon-form-row">
                      <label htmlFor="t-student-name" className="zk-canon-label">Student name</label>
                      <input id="t-student-name" type="text" disabled placeholder="e.g. Maya Sharma" className="zk-canon-input-disabled" />
                    </div>
                    <div className="zk-canon-form-row">
                      <label htmlFor="t-subject" className="zk-canon-label">Subject of interest</label>
                      <input id="t-subject" type="text" disabled placeholder="e.g. Calculus & Algebra" className="zk-canon-input-disabled" />
                    </div>
                  </div>
                  <div style={{ marginTop: '12px' }}>
                    <DisabledAction
                      label="Submit inquiry"
                      helperText="Inquiries are demonstration only. Not available yet. Nothing is sent."
                      actionId="teacher-contact-act"
                    />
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
// 2. ST-FREE-010: Stay & Travel
// Layout: ['hero', 'gallery', 'faq', 'contact']
// Signature: Full-width welcome band, 4:3 media room cards, native details/summary FAQ
// =============================================================================
export function CanonicalStayRenderer({ draft }) {
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview zk-canon-preview--stay" data-theme={validated.theme} data-testid="ST-FREE-010">
      <DisabledNotice />

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
                <div className="zk-canon-welcome-band">
                  <div>
                    <h1 className="zk-canon-title">{title}</h1>
                    <p className="zk-canon-subtitle">{heading}</p>
                    <div className="zk-canon-amenities-row" style={{ marginTop: '16px' }}>
                      <span className="zk-canon-amenity-item">
                        <svg className="zk-canon-amenity-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                        </svg>
                        Organic Gardens
                      </span>
                      <span className="zk-canon-amenity-item">
                        <svg className="zk-canon-amenity-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 00-9.78 2.096A4.001 4.001 0 003 15z" />
                        </svg>
                        Mountain Trails
                      </span>
                      <span className="zk-canon-amenity-item">
                        <svg className="zk-canon-amenity-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                        </svg>
                        Farm Dining
                      </span>
                    </div>
                  </div>
                  <DisabledAction
                    label="Check availability"
                    helperText="Reservations are handled offline. Not available yet. Nothing is sent."
                    actionId="stay-hero-act"
                  />
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-room-grid">
                  <div className="zk-canon-card">
                    <div className="zk-canon-media-slot">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                      </svg>
                      <span className="zk-canon-media-caption">Photo placeholder</span>
                    </div>
                    <h3>Cottage Suite</h3>
                    <p>Timber-framed sanctuary surrounded by native canopy with private terrace deck.</p>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-media-slot">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                      </svg>
                      <span className="zk-canon-media-caption">Photo placeholder</span>
                    </div>
                    <h3>Terrace Room</h3>
                    <p>Spacious mountain-facing veranda overlooking eastern ridge valleys and orchards.</p>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-media-slot">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                      </svg>
                      <span className="zk-canon-media-caption">Photo placeholder</span>
                    </div>
                    <h3>Garden Cabin</h3>
                    <p>Secluded stone chalet adjacent to the private estate stream and tea garden.</p>
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="faq">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                </div>
                <div className="zk-canon-faq-list">
                  <details className="zk-canon-details" open>
                    <summary className="zk-canon-summary">
                      <span>Check-in and check-out times?</span>
                      <svg className="zk-canon-chevron" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </summary>
                    <div className="zk-canon-details-content">
                      Check-in starts at 2:00 PM; check-out is at 11:00 AM. Early arrivals can be requested in advance.
                    </div>
                  </details>

                  <details className="zk-canon-details">
                    <summary className="zk-canon-summary">
                      <span>Road accessibility?</span>
                      <svg className="zk-canon-chevron" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </summary>
                    <div className="zk-canon-details-content">
                      All-weather paved roads connect the valley directly to our gate, with guest parking on-site.
                    </div>
                  </details>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-card">
                  <div className="zk-canon-form-grid-2">
                    <div className="zk-canon-form-row">
                      <label htmlFor="s-dates" className="zk-canon-label">Preferred dates</label>
                      <input id="s-dates" type="text" disabled placeholder="e.g. 14 Nov – 18 Nov" className="zk-canon-input-disabled" />
                    </div>
                    <div className="zk-canon-form-row">
                      <label htmlFor="s-party" className="zk-canon-label">Party size</label>
                      <input id="s-party" type="text" disabled placeholder="e.g. 2 Adults" className="zk-canon-input-disabled" />
                    </div>
                  </div>
                  <div style={{ marginTop: '12px' }}>
                    <DisabledAction
                      label="Request reservation"
                      helperText="Reservations are handled offline. Not available yet. Nothing is sent."
                      actionId="stay-contact-act"
                    />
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
// 3. ST-FREE-012: Freelancer Profile
// Layout: ['hero', 'gallery', 'faq', 'contact']
// Signature: Editorial header, 16:9 case studies with 01-03 numbers, 2-col def list FAQ
// =============================================================================
export function CanonicalFreelancerRenderer({ draft }) {
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview zk-canon-preview--freelancer" data-theme={validated.theme} data-testid="ST-FREE-012">
      <DisabledNotice />

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
                <div>
                  <h1 className="zk-canon-title">{title}</h1>
                  <p className="zk-canon-subtitle">{heading}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '16px', marginBottom: '20px' }}>
                    <span className="zk-canon-tag-outline">Design Systems</span>
                    <span className="zk-canon-tag-outline">UX Architecture</span>
                    <span className="zk-canon-tag-outline">Advisory Sprints</span>
                  </div>
                  <DisabledAction
                    label="Discuss a project"
                    helperText="Direct inquiries via contact form. Not available yet. Nothing is sent."
                    actionId="freelance-hero-act"
                  />
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-case-grid">
                  <div className="zk-canon-card">
                    <div className="zk-canon-cover-tile">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                      </svg>
                      <span className="zk-canon-media-caption">Cover placeholder</span>
                    </div>
                    <span className="zk-canon-index-num">01</span>
                    <h3>Design Token System</h3>
                    <p>Enterprise component tokens unifying mobile, web, and internal design tools.</p>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-cover-tile">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                      </svg>
                      <span className="zk-canon-media-caption">Cover placeholder</span>
                    </div>
                    <span className="zk-canon-index-num">02</span>
                    <h3>Workflow Redesign</h3>
                    <p>Logistics dispatch interface reducing operational latency across 12,000 daily routes.</p>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-cover-tile">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                      </svg>
                      <span className="zk-canon-media-caption">Cover placeholder</span>
                    </div>
                    <span className="zk-canon-index-num">03</span>
                    <h3>Usability Audit</h3>
                    <p>Telemetry observability dashboard redesign streamlining alert triage for engineering squads.</p>
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="faq">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                </div>
                <div className="zk-canon-def-list">
                  <div className="zk-canon-def-row">
                    <span className="zk-canon-def-dt">Engagement models</span>
                    <p className="zk-canon-def-dd">
                      Structured monthly advisory retainers or dedicated sprint contracts focused on clear milestones.
                    </p>
                  </div>
                  <div className="zk-canon-def-row">
                    <span className="zk-canon-def-dt">IP transfer</span>
                    <p className="zk-canon-def-dd">
                      Full commercial ownership and source Figma tokens transfer upon milestone completion.
                    </p>
                  </div>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-card">
                  <div className="zk-canon-form-row">
                    <label htmlFor="f-brief" className="zk-canon-label">Project brief</label>
                    <textarea id="f-brief" rows="3" disabled placeholder="Outline core objectives and scope..." className="zk-canon-textarea-disabled" />
                  </div>
                  <div className="zk-canon-form-row" style={{ marginTop: '12px' }}>
                    <label htmlFor="f-timeline" className="zk-canon-label">Timeline</label>
                    <input id="f-timeline" type="text" disabled placeholder="e.g. Q1 Sprint" className="zk-canon-input-disabled" />
                  </div>
                  <div style={{ marginTop: '16px' }}>
                    <DisabledAction
                      label="Send scoping brief"
                      helperText="Direct inquiries via contact form. Not available yet. Nothing is sent."
                      actionId="freelance-contact-act"
                    />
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
// 4. ST-FREE-013: Showroom
// Layout: ['hero', 'gallery', 'productGrid', 'contact']
// Signature: Split hero with photo first on mobile, vignette mosaic, 2-up square product cards
// =============================================================================
export function CanonicalShowroomRenderer({ draft }) {
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview zk-canon-preview--showroom" data-theme={validated.theme} data-testid="ST-FREE-013">
      <DisabledNotice />

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
                <div className="zk-canon-split-hero">
                  <div>
                    <h1 className="zk-canon-title">{title}</h1>
                    <p className="zk-canon-subtitle">{heading}</p>
                    <p className="zk-canon-middot-line">
                      Artisan craft · Curated vignettes · Viewing appointments
                    </p>
                    <div style={{ marginTop: '20px' }}>
                      <DisabledAction
                        label="Schedule Showroom Visit"
                        helperText="Appointments are scheduled offline. Not available yet. Nothing is sent."
                        actionId="showroom-hero-act"
                      />
                    </div>
                  </div>

                  <div className="zk-canon-media-slot" style={{ minHeight: '220px' }}>
                    <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                    <span className="zk-canon-media-caption">Photo placeholder</span>
                  </div>
                </div>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-vignette-mosaic">
                  <div className="zk-canon-card zk-canon-mosaic-large">
                    <div className="zk-canon-media-slot">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span className="zk-canon-media-caption">Vignette placeholder</span>
                    </div>
                    <h3>Living Vignette</h3>
                    <p>Solid plantation teak lounge suite with hand-rubbed organic oil finishes.</p>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-media-slot" style={{ aspectRatio: '16/9' }}>
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span className="zk-canon-media-caption">Photo placeholder</span>
                    </div>
                    <h3>Dining Salon</h3>
                    <p>Eight-seater sculptural conference table carved from salvaged timber.</p>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-media-slot" style={{ aspectRatio: '16/9' }}>
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span className="zk-canon-media-caption">Photo placeholder</span>
                    </div>
                    <h3>Workspace Corner</h3>
                    <p>Minimalist teak study credenza with concealed cable routing.</p>
                  </div>
                </div>
              </section>
            );

          case 'productGrid':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="productGrid">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-product-grid">
                  <div className="zk-canon-card">
                    <div className="zk-canon-media-square">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                      </svg>
                    </div>
                    <h3>Teak Dining Table</h3>
                    <p>Hand-finished timber</p>
                    <span className="zk-canon-demo-chip">Demonstration Piece</span>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-media-square">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                      </svg>
                    </div>
                    <h3>Lounge Armchair</h3>
                    <p>Hand-finished timber</p>
                    <span className="zk-canon-demo-chip">Demonstration Piece</span>
                  </div>

                  <div className="zk-canon-card">
                    <div className="zk-canon-media-square">
                      <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                      </svg>
                    </div>
                    <h3>Console Sideboard</h3>
                    <p>Hand-finished timber</p>
                    <span className="zk-canon-demo-chip">Demonstration Piece</span>
                  </div>
                </div>
              </section>
            );

          case 'contact':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">Sample</span>
                </div>
                <div className="zk-canon-card">
                  <div className="zk-canon-form-grid-2">
                    <div className="zk-canon-form-row">
                      <label htmlFor="sh-date" className="zk-canon-label">Preferred viewing date</label>
                      <input id="sh-date" type="text" disabled placeholder="e.g. Saturday afternoon" className="zk-canon-input-disabled" />
                    </div>
                    <div className="zk-canon-form-row">
                      <label htmlFor="sh-trade" className="zk-canon-label">Trade or architect affiliation (optional)</label>
                      <input id="sh-trade" type="text" disabled placeholder="Studio / Firm name" className="zk-canon-input-disabled" />
                    </div>
                  </div>
                  <div style={{ marginTop: '14px' }}>
                    <DisabledAction
                      label="Book appointment"
                      helperText="Appointments are scheduled offline. Not available yet. Nothing is sent."
                      actionId="showroom-contact-act"
                    />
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
// 5. ST-FREE-014: Event Showcase
// Layout: ['hero', 'text', 'gallery', 'faq']
// Signature: Solid cobalt poster band, lead paragraph, 64px circular speaker cards, native FAQ
// =============================================================================
export function CanonicalEventsRenderer({ draft }) {
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview zk-canon-preview--events" data-theme={validated.theme} data-testid="ST-FREE-014">
      <DisabledNotice />

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
                <div className="zk-canon-poster-band">
                  <span className="zk-canon-badge-free">Free Entry</span>
                  <div>
                    <h1 className="zk-canon-title">{title}</h1>
                    <p className="zk-canon-subtitle">{heading}</p>
                    <p style={{ margin: '8px 0 0 0', fontSize: '14px', color: 'rgba(255,255,255,0.85)' }}>
                      Community Gathering · Free Entry · Workshops & Talks
                    </p>
                  </div>
                  <DisabledAction
                    label="Register free (RSVP)"
                    helperText="Passes are issued on site. Not available yet. Nothing is sent."
                    actionId="event-hero-act"
                  />
                </div>
              </section>
            );

          case 'text':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="text">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                </div>
                <p className="zk-canon-lead-text">
                  Bringing together local builders, craftspeople, and educators for three days of open exchanges, skill-sharing, and collaboration. (Sample illustrative description).
                </p>
              </section>
            );

          case 'gallery':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                  <span className="zk-canon-sample-chip">On stage</span>
                </div>
                <div className="zk-canon-speaker-grid">
                  <div className="zk-canon-speaker-card">
                    <div className="zk-canon-speaker-avatar" aria-hidden="true">SP1</div>
                    <div>
                      <h3>Session Presenter 1</h3>
                      <p>Community Craft Traditions</p>
                    </div>
                  </div>

                  <div className="zk-canon-speaker-card">
                    <div className="zk-canon-speaker-avatar" aria-hidden="true">SP2</div>
                    <div>
                      <h3>Session Presenter 2</h3>
                      <p>Open Tools for Education</p>
                    </div>
                  </div>

                  <div className="zk-canon-speaker-card">
                    <div className="zk-canon-speaker-avatar" aria-hidden="true">WM</div>
                    <div>
                      <h3>Workshop Mentor</h3>
                      <p>Collaborative Design</p>
                    </div>
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="faq">
                <div className="zk-canon-sec-header">
                  <h2 className="zk-canon-sec-heading">{heading}</h2>
                </div>
                <div className="zk-canon-faq-list">
                  <details className="zk-canon-details" open>
                    <summary className="zk-canon-summary">
                      <span>Is admission free?</span>
                      <svg className="zk-canon-chevron" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </summary>
                    <div className="zk-canon-details-content">
                      Yes, open to all community members without cost. Passes issued on-site during registration.
                    </div>
                  </details>

                  <details className="zk-canon-details">
                    <summary className="zk-canon-summary">
                      <span>Transit and accessibility?</span>
                      <svg className="zk-canon-chevron" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </summary>
                    <div className="zk-canon-details-content">
                      Public transit options and wheelchair access available throughout the venue grounds.
                    </div>
                  </details>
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
// Canonical Renderer Component Registry & Resolver
// =============================================================================

export const CANONICAL_RENDERER_COMPONENTS = {
  'ST-FREE-006': CanonicalTeacherRenderer,
  'ST-FREE-010': CanonicalStayRenderer,
  'ST-FREE-012': CanonicalFreelancerRenderer,
  'ST-FREE-013': CanonicalShowroomRenderer,
  'ST-FREE-014': CanonicalEventsRenderer
};

export function resolveCanonicalRenderer(templateId) {
  return CANONICAL_RENDERER_COMPONENTS[templateId] || null;
}

export function CanonicalStudioRenderer({ draft }) {
  const Component = resolveCanonicalRenderer(draft?.templateId);
  if (!Component) {
    fail('UNKNOWN_TEMPLATE', `No canonical renderer registered for template ID: ${draft?.templateId}`);
  }
  return <Component draft={draft} />;
}
