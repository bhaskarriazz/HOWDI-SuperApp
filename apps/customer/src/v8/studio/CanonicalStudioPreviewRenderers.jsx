/**
 * HOWDI Q-012D — Canonical Studio Preview Renderers (Exact Schema v1 Contract)
 * 
 * Standalone, schema-v1-compliant preview renderers for the five canonical Site Studio templates:
 * - ST-FREE-006: Independent Teacher  ['hero', 'gallery', 'text', 'contact']
 * - ST-FREE-010: Stay & Travel        ['hero', 'gallery', 'faq', 'contact']
 * - ST-FREE-012: Freelancer Profile   ['hero', 'gallery', 'faq', 'contact']
 * - ST-FREE-013: Showroom             ['hero', 'gallery', 'productGrid', 'contact']
 * - ST-FREE-014: Event Showcase       ['hero', 'text', 'gallery', 'faq']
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
 * 9. Uses exclusively Zen V2 CSS tokens (--z-page, --z-card, --z-soft, --z-cobalt, --z-ink, --z-line).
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
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-006">
      <div className="zk-canon-banner">
        <span>ST-FREE-006 · Independent Teacher</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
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
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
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
              <section key={section.id} className="zk-canon-section" data-section-type="text">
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
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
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
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-010">
      <div className="zk-canon-banner">
        <span>ST-FREE-010 · Stay & Travel</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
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
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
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
              <section key={section.id} className="zk-canon-section" data-section-type="faq">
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
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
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
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-012">
      <div className="zk-canon-banner">
        <span>ST-FREE-012 · Freelancer Profile</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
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
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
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
              <section key={section.id} className="zk-canon-section" data-section-type="faq">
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
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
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
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-013">
      <div className="zk-canon-banner">
        <span>ST-FREE-013 · Showroom</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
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
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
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
              <section key={section.id} className="zk-canon-section" data-section-type="productGrid">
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
              <section key={section.id} className="zk-canon-section" data-section-type="contact">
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
  const validated = validateDraftForPreview(draft);
  const title = validated.title.normalize('NFC').trim();
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-014">
      <div className="zk-canon-banner">
        <span>ST-FREE-014 · Event Showcase</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading.normalize('NFC').trim();
        switch (section.type) {
          case 'hero':
            return (
              <section key={section.id} className="zk-canon-section" data-section-type="hero">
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
              <section key={section.id} className="zk-canon-section" data-section-type="text">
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
              <section key={section.id} className="zk-canon-section" data-section-type="gallery">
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
              <section key={section.id} className="zk-canon-section" data-section-type="faq">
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
// Canonical Renderer Component Registry & Resolver
// =============================================================================
export const CANONICAL_RENDERER_COMPONENTS = Object.freeze({
  'ST-FREE-006': CanonicalTeacherRenderer,
  'ST-FREE-010': CanonicalStayRenderer,
  'ST-FREE-012': CanonicalFreelancerRenderer,
  'ST-FREE-013': CanonicalShowroomRenderer,
  'ST-FREE-014': CanonicalEventsRenderer,
});

export function resolveCanonicalRenderer(templateId) {
  if (!templateId || typeof templateId !== 'string') return null;
  return CANONICAL_RENDERER_COMPONENTS[templateId] || null;
}

// =============================================================================
// Dispatcher: CanonicalStudioRenderer
// =============================================================================
export function CanonicalStudioRenderer({ draft }) {
  const validated = validateDraftForPreview(draft);
  const Renderer = CANONICAL_RENDERER_COMPONENTS[validated.templateId];
  if (!Renderer) {
    fail('UNKNOWN_TEMPLATE', `No renderer available for template: ${validated.templateId}`);
  }
  return <Renderer draft={validated} />;
}
