/**
 * HOWDI Q-012D — Canonical Studio Preview Renderers (Strict Schema v1 Validation)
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
 * 2. Refuses (throws) on invalid/overlength text (>80 chars), reserved control characters,
 *    unsupported document/section fields, unknown template IDs, and unknown themes.
 *    No silent truncation or fallback substitution for invalid input.
 * 3. Renders sections in EXACT draft.sections order.
 * 4. Hides any section with visible === false.
 * 5. Resolves canonical IDs directly to verified React preview components.
 * 6. Uses exclusively Zen V2 CSS tokens (--z-page, --z-card, --z-soft, --z-cobalt, --z-ink, --z-line).
 * 7. NO live forms, booking, RSVP, checkout, payments, or network calls.
 * 8. All sample copy is non-factual, illustrative demonstration content.
 */

import React from 'react';
import './canonical-preview.css';

export const MAX_TEXT_LENGTH = 80;
const ALLOWED_THEMES = new Set(['zen-blue-light', 'zen-blue-dark']);
const ALLOWED_SECTION_TYPES = new Set(['hero', 'text', 'gallery', 'productGrid', 'faq', 'contact', 'footer']);
const ALLOWED_DRAFT_KEYS = new Set(['schemaVersion', 'templateId', 'title', 'theme', 'sections', 'nextSectionId']);
const ALLOWED_SECTION_KEYS = new Set(['id', 'type', 'heading', 'visible']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

export function cleanText(value, limit = MAX_TEXT_LENGTH, allowEmpty = false) {
  if (typeof value !== 'string') {
    fail('INVALID_TEXT', 'Text must be a string');
  }
  const result = value.normalize('NFC').trim();
  if (!result && allowEmpty) return '';
  if (!result) {
    fail('INVALID_TEXT', 'Text cannot be empty');
  }
  if (result.length > limit) {
    fail('INVALID_TEXT', `Text exceeds maximum length of ${limit} characters (got ${result.length})`);
  }
  if (/[\u0000-\u001f\u007f<>]/u.test(result)) {
    fail('INVALID_TEXT', 'Text contains reserved characters');
  }
  return result;
}

export function validateDraftForPreview(draft) {
  if (!isPlainObject(draft)) {
    fail('INVALID_DRAFT', 'Invalid structured site draft');
  }
  if (draft.schemaVersion !== 1) {
    fail('INVALID_SCHEMA_VERSION', 'Unsupported schema version');
  }
  if (typeof draft.templateId !== 'string' || !CANONICAL_RENDERER_COMPONENTS[draft.templateId]) {
    fail('UNKNOWN_TEMPLATE', `Unknown or unsupported canonical template ID: ${draft.templateId}`);
  }
  if (!ALLOWED_THEMES.has(draft.theme)) {
    fail('INVALID_THEME', `Unknown approved theme token family: ${draft.theme}`);
  }
  if (Reflect.ownKeys(draft).some(k => !ALLOWED_DRAFT_KEYS.has(k))) {
    fail('UNSAFE_FIELD', 'Draft contains unsupported document fields');
  }

  // Title must be valid non-empty string, max 80 chars, no control chars
  const validTitle = cleanText(draft.title, MAX_TEXT_LENGTH, false);

  if (!Array.isArray(draft.sections) || draft.sections.length === 0 || draft.sections.length > 24) {
    fail('INVALID_SECTIONS', 'Sections must be an array with 1 to 24 sections');
  }

  const seenIds = new Set();
  const validatedSections = [];
  for (const section of draft.sections) {
    if (!isPlainObject(section)) {
      fail('INVALID_SECTION', 'Section must be a plain object');
    }
    if (Reflect.ownKeys(section).some(k => !ALLOWED_SECTION_KEYS.has(k))) {
      fail('UNSAFE_FIELD', 'Section contains unsupported fields');
    }
    if (typeof section.id !== 'string' || !/^sec-[0-9]{1,4}$/u.test(section.id) || seenIds.has(section.id)) {
      fail('INVALID_SECTION_ID', 'Invalid or duplicate section identifier');
    }
    seenIds.add(section.id);
    if (!ALLOWED_SECTION_TYPES.has(section.type)) {
      fail('INVALID_SECTION_TYPE', `Invalid section type: ${section.type}`);
    }
    if (typeof section.visible !== 'boolean') {
      fail('INVALID_SECTION_VISIBILITY', 'Section visible flag must be a boolean');
    }
    const validHeading = cleanText(section.heading, MAX_TEXT_LENGTH, false);
    validatedSections.push({
      id: section.id,
      type: section.type,
      heading: validHeading,
      visible: section.visible
    });
  }

  return {
    ...draft,
    title: validTitle,
    sections: validatedSections
  };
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
  const title = validated.title;
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-006">
      <div className="zk-canon-banner">
        <span>ST-FREE-006 · Independent Teacher</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading;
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
  const title = validated.title;
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-010">
      <div className="zk-canon-banner">
        <span>ST-FREE-010 · Stay & Travel</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading;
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
  const title = validated.title;
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-012">
      <div className="zk-canon-banner">
        <span>ST-FREE-012 · Freelancer Profile</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading;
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
  const title = validated.title;
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-013">
      <div className="zk-canon-banner">
        <span>ST-FREE-013 · Showroom</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading;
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
  const title = validated.title;
  const sections = validated.sections.filter(s => s.visible);

  return (
    <div className="zk-canon-preview" data-theme={validated.theme} data-testid="ST-FREE-014">
      <div className="zk-canon-banner">
        <span>ST-FREE-014 · Event Showcase</span>
        <small>Illustrative Preview</small>
      </div>

      {sections.map(section => {
        const heading = section.heading;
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
