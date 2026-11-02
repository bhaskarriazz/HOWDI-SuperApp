# HOWDI Q-012D — Canonical Template Content Contract Matrix

**Queue:** `Q-012D`  
**Owner:** Gemini (Education, Product Studio, Starter Themes, Community Modules)  
**Status:** **PLANNING / CONTRACT SPECIFICATION (IMPLEMENTATION ON HOLD)**  
**Target Audience:** Founder, Claude Main (Integration Owner), Claude Code (Site Studio Owner)  
**Preserved Remote Commit Baseline:** [`origin/gemini/q012-studio-learn-catalog`](https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/q012-studio-learn-catalog) (`5f6e8af`)  

---

## 1. Executive Summary

Following Founder review of the Zen V2 / Atlas visual specifications for the five canonical Site Studio starter templates:
- `ST-FREE-006` — Independent Teacher (`EDUCATION`)
- `ST-FREE-010` — Stay & Travel (`HOSPITALITY`)
- `ST-FREE-012` — Freelancer Profile (`CREATOR`)
- `ST-FREE-013` — Showroom (`RETAIL`)
- `ST-FREE-014` — Event Showcase (`COMMUNITY`)

This document establishes the **Content Contract Matrix** bridging the rich design specifications with Claude Code's canonical structured draft engine (`studio-model.mjs`).

### Current Schema Baseline (`studio-model.mjs` Schema v1)
The authoritative v1 draft model enforces strict field boundaries to prevent injection and maintain atomic state:
- **Draft Level Keys:** `schemaVersion` (1), `templateId`, `title`, `theme` (`'zen-blue-light' | 'zen-blue-dark'`), `sections`, `nextSectionId`. Any additional key throws `UNSAFE_FIELD`.
- **Section Level Keys:** `id` (`sec-[0-9]+`), `type` (`hero | text | gallery | productGrid | faq | contact | footer`), `heading`, `visible`. Any additional key throws `UNSAFE_FIELD`.

---

## 2. Detailed Compatibility Matrix: Proposed Features vs. Current Draft Fields

| Template ID & Canonical Name | Section Type | Proposed Feature / Content Element | Current Schema v1 Field | Schema Status | Safe Fallback Behavior (Schema v1 Mode) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ST-FREE-006**<br>Independent Teacher | `hero` | Site / Teacher Title | `draft.title` | **Supported Today** | Renders teacher name / practice title from `draft.title`. |
| | `hero` | Main Section Heading | `section.heading` | **Supported Today** | Renders prominent heading (default: *"Welcome"* or custom). |
| | `hero` | Tagline / Subtitle | None (Throws `UNSAFE_FIELD`) | *Future Schema v2* | Renders archetype default: *"Personalized Mathematics & Physics Mentorship"*. |
| | `hero` | Experience & Qualification Badges | None | *Future Schema v2* | Renders archetype default trust badges (*"12+ Years Experience"*, *"IIT-JEE & Board"*). |
| | `hero` | Educator Portrait | None | *Future Schema v2* | Renders default Zen educational portrait graphic or stylized monogram. |
| | `hero` | Discovery Session CTA Button | None | *Future Schema v2* | Renders default CTA `Book a Discovery Session` anchoring to `#sec-contact`. |
| | `gallery` | Gallery Section Heading | `section.heading` | **Supported Today** | Renders customized gallery title (default: *"Curriculum"* / *"Subjects"*). |
| | `gallery` | Subject Modules & Cards (`items[]`) | None | *Future Schema v2* | Renders archetype preset curriculum cards (*Algebra*, *Mechanics*, *Olympiad*) with chips. |
| | `text` | Pedagogy Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"About us"* / *"Teaching Philosophy"*). |
| | `text` | Pedagogy Statement & Testimonials | None | *Future Schema v2* | Renders archetype preset pedagogy manifesto and verified parent testimonials. |
| | `contact` | Contact Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Contact"* / *"Book a Session"*). |
| | `contact` | Tutoring Intake Form Fields | None | *Future Schema v2* | Renders standard educational intake form (Grade, Subject, Target Exam) in Local Demo mode. |
| **ST-FREE-010**<br>Stay & Travel | `hero` | Retreat / Property Name | `draft.title` | **Supported Today** | Renders property title from `draft.title`. |
| | `hero` | Section Heading | `section.heading` | **Supported Today** | Renders customized heading. |
| | `hero` | Landscape Banner & Badges | None | *Future Schema v2* | Renders archetype scenic banner with badges (*"Eco Retreat"*, *"Solar Powered"*). |
| | `hero` | Availability CTA Button | None | *Future Schema v2* | Renders `Check Availability` button anchoring to inquiry form. |
| | `gallery` | Accommodations Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Our Cottages & Rooms"*). |
| | `gallery` | Room & Cottage Cards (`items[]`) | None | *Future Schema v2* | Renders preset room options (*Plantation Cottage*, *Heritage Stone Room*) with amenity chips. |
| | `faq` | FAQ Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Frequently asked questions"*). |
| | `faq` | Accordion Q&A Items (`items[]`) | None | *Future Schema v2* | Renders preset travel FAQs (Check-in/out hours, road access, meals, cancellations). |
| | `contact` | Inquiry Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Reserve Your Stay"*). |
| | `contact` | Stay Booking Form Fields | None | *Future Schema v2* | Renders stay reservation fields (Dates, Adults, Meal preference) with `MONEY_DISABLED` notice. |
| **ST-FREE-012**<br>Freelancer Profile | `hero` | Freelancer Handle / Title | `draft.title` | **Supported Today** | Renders `@public_username` / studio title from `draft.title`. |
| | `hero` | Role / Capability Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Senior UX Architect"*). |
| | `hero` | Availability Pill (`🟢 Available`) | None | *Future Schema v2* | Renders archetype availability status badge. |
| | `hero` | Primary CTA Button | None | *Future Schema v2* | Renders `Discuss a Project` button anchoring to contact section. |
| | `gallery` | Portfolio Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Selected Work"* / *"Case Studies"*). |
| | `gallery` | Case Study Cards (`items[]`) | None | *Future Schema v2* | Renders preset project cards (*Fintech App*, *Design Systems*) with metric chips. |
| | `faq` | Working Model FAQ Heading | `section.heading` | **Supported Today** | Renders customized heading. |
| | `faq` | Retainer & IP FAQs (`items[]`) | None | *Future Schema v2* | Renders preset freelancer FAQs (Sprints vs retainers, IP assignment, timezone). |
| | `contact` | Contact Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Initiate a Project"*). |
| | `contact` | Project Scoping Form Fields | None | *Future Schema v2* | Renders project intake fields (Company, Project Type, Timeline, Target Budget Band). |
| **ST-FREE-013**<br>Showroom | `hero` | Showroom Brand Title | `draft.title` | **Supported Today** | Renders studio brand name from `draft.title`. |
| | `hero` | Section Heading | `section.heading` | **Supported Today** | Renders customized heading. |
| | `hero` | Architectural Banner & Location | None | *Future Schema v2* | Renders flagship location banner (*"Jubilee Hills Studio"*). |
| | `hero` | Visit CTA Button | None | *Future Schema v2* | Renders `Schedule Showroom Visit` button anchoring to appointment form. |
| | `gallery` | Interior Vignettes Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Living & Dining Vignettes"*). |
| | `gallery` | Interior Showcase Cards (`items[]`) | None | *Future Schema v2* | Renders preset vignette cards with material badges (*Burma Teak*, *Hand-rubbed Brass*). |
| | `productGrid` | Products Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Showroom Collection"*). |
| | `productGrid` | Collection Items (`products[]`) | None | *Future Schema v2* | Renders preset product items with dimensions, finishes, and demonstration pricing badges. |
| | `contact` | Appointment Section Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Private Viewing Appointment"*). |
| | `contact` | Viewing Appointment Form | None | *Future Schema v2* | Renders appointment fields (Date, Slot, Architect checkbox) in Local Demo mode. |
| **ST-FREE-014**<br>Event Showcase | `hero` | Event Title | `draft.title` | **Supported Today** | Renders summit/festival title from `draft.title`. |
| | `hero` | Section Heading | `section.heading` | **Supported Today** | Renders customized heading. |
| | `hero` | Date, Venue & Free RSVP Badges | None | *Future Schema v2* | Renders archetype date/venue chips (*"15–17 Nov"*, *"Shilparamam"*). |
| | `hero` | RSVP Action Button | None | *Future Schema v2* | Renders `Register Free (RSVP)` button anchoring to schedule/RSVP. |
| | `text` | Event Narrative Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"About the Summit"*). |
| | `text` | Manifesto & Multi-Day Track Schedule | None | *Future Schema v2* | Renders preset multi-day schedule tracks and event manifesto. |
| | `gallery` | Speaker Lineup Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Keynotes & Mentors"*). |
| | `gallery` | Speaker Profile Cards (`items[]`) | None | *Future Schema v2* | Renders preset speaker cards (Name, Topic, Organization) with avatar placeholders. |
| | `faq` | Event FAQ Heading | `section.heading` | **Supported Today** | Renders customized heading (default: *"Frequently asked questions"*). |
| | `faq` | Access & Transit FAQs (`items[]`) | None | *Future Schema v2* | Renders preset event FAQs (Free registration terms, transit, stalls, accessibility). |

---

## 3. Two-Tier Content Architecture

To ensure immediate zero-defect runtime operation while preserving the founder-approved design ambition:

### Tier A: Supported Today (Schema v1 Compliant — Zero Extensions Required)
These properties are 100% active and validated by `studio-model.mjs`:
1. **Document Identity:** `draft.title` (string up to 100 chars).
2. **Color Token System:** `draft.theme` (`'zen-blue-light'` and `'zen-blue-dark'`).
3. **Section Orchestration:**
   - Section existence, sequence, and positioning via `draft.sections[]`.
   - Dynamic adding (`ADD_SECTION`), reordering (`MOVE_SECTION`), and removal (`REMOVE_SECTION`).
   - Section visibility toggling (`SET_SECTION_VISIBILITY`).
4. **Section Labels:** `section.heading` (string up to 100 chars, editable in real time).
5. **Archetype Curation Fallback:** Renderers provide domain-tuned visual styling and preset content structures mapped to `templateId`.

### Tier B: Future Schema Extensions (Proposed RFC for Claude Code)
When Site Studio expands beyond initial draft structuring into rich content editing, the following non-breaking fields may be considered:
```typescript
// Proposed Schema v2 Section Model (For Planning Discussion Only)
interface StudioSectionV2 {
  id: string;              // 'sec-1'
  type: string;            // 'hero' | 'gallery' | 'text' | 'productGrid' | 'faq' | 'contact'
  heading: string;         // 'Our Curriculum'
  visible: boolean;        // true
  
  // Future Optional Schema v2 Fields:
  subtitle?: string;       // Secondary narrative line
  bodyText?: string;       // Multi-line markdown/plain text
  items?: Array<{          // Generic cards for gallery, faq, productGrid
    id: string;
    title: string;
    subtitle?: string;
    badge?: string;
    pricePaise?: number;
    meta?: Record<string, string>;
  }>;
  action?: {               // CTA configuration
    label: string;
    anchorTarget: string;
  };
}
```

---

## 4. Interaction Boundary Classification

Every interaction defined in the five canonical specifications is strictly classified into one of three execution boundaries:

```
+-----------------------------------------------------------------------------------+
|                              HOWDI INTERACTION TIERS                              |
+--------------------------+------------------------------+-------------------------+
|   1. VISUAL-ONLY         |   2. LOCAL DEMO              |   3. BACKEND CONTRACT   |
|   (Pure Presentation)    |   (In-Memory Client State)   |   (Server Integration)  |
+--------------------------+------------------------------+-------------------------+
| - Responsive reflows     | - FAQ accordion open/close   | - Tutoring lead intake  |
| - Zen V2 token switches  | - Category filter tabs       | - Stay booking engine   |
| - Typography & badges    | - Form input validation UI   | - Freelance brief queue |
| - Mobile carousel swipe  | - Local mock toast notices   | - Showroom visit slots  |
| - Hover lifts & shadows  | - Date-picker UI state       | - Event RSVP & passes   |
|                          |                              | - Payments (BLOCKED)    |
+--------------------------+------------------------------+-------------------------+
```

### 1. Visual-Only (Client Presentation)
- **Viewport Layouts:** Responsive breakpoint adaptations (390, 768, 1280, 1440px) without DOM structural changes.
- **Theme Switching:** Instant CSS variable recalculation between `--z-bg`, `--z-card`, `--z-ink`, and accent tokens without re-rendering layout DOM.
- **Static Archetype Badges:** Pill-style indicators (e.g. *"Solar Powered"*, *"12+ Years Experience"*) rendered directly from template presentation assets.
- **Touch-Friendly Navigation:** Horizontal scroll snapping on mobile (390px) for gallery cards.

### 2. Local Demo (In-Memory React Client State Only)
- **Interactive FAQ Accordions:** Local `useState` toggles allowing visitors to expand/collapse questions.
- **Contact & Booking Forms:** Form fields accept demonstration keystrokes and validate basic constraints (e.g. valid phone/email syntax).
- **Submission Feedback:** Clicking submit displays an honest, non-deceptive local toast:  
  `"Demonstration inquiry received — no live message transmitted."`
- **Showroom Vignette Switching:** Tab navigation between interior room categories (*Dining*, *Living*, *Workspace*).
- **Date Picker Preview:** Selecting dates updates local demonstration display without network requests.

### 3. Backend Contracts Required (Future Live API Integration — Currently Blocked)
*No mock network calls, fake endpoints, or live database writes are implemented.*  
The following contracts must be formally specified by Codex Main / Backend owners prior to activation:
- `POST /api/learn/tutoring/inquiry`: Teacher student intake dispatch.
- `POST /api/hospitality/stay/reserve`: Homestay booking & inventory lock.
- `POST /api/creator/leads`: Freelancer client scoping inquiry.
- `POST /api/shop/showroom/visit`: Physical showroom appointment reservation.
- `POST /api/events/rsvp`: Event registration and attendee QR pass issue.
- **Financial Transactions:** Strictly prohibited under system-wide `MONEY_DISABLED` invariant. All pricing displays carry `• Demonstration` label.

---

## 5. Safe Fallback Layout Strategy (Schema v1 Resilience)

To guarantee that the 5 canonical renderers operate reliably in production without relying on unmerged schema changes:

1. **Zero-Crash Invariant:** Renderers MUST NOT assume `section.items`, `section.subtitle`, or any other Tier B property exists.
2. **Defensive Destructuring:**
   ```javascript
   const heading = section.heading || getDefaultHeading(section.type, templateId);
   const items = section.items || getCuratedDefaults(section.type, templateId);
   ```
3. **Visibility Gate:** If `section.visible === false`, the renderer returns `null` immediately, cleanly respecting the user's layout choice.
4. **Heading Customization:** The user's custom `section.heading` dynamically replaces the default section title across all 5 templates.
5. **Demonstration Transparency:** When displaying curated preset cards, the renderer embeds a clean, subtle notice:  
   `"Demonstration layout — customize section headings in Site Studio"`.

---

## 6. Preservation of Divergent Presentation Themes

The five divergent presentation themes previously authored are preserved as independent design assets:
- `tmpl-advisory`: Preserved as Legal & Chartered Advisory storefront.
- `tmpl-fitness`: Preserved as Athletics Club & Gym storefront.
- `tmpl-kisan`: Preserved as Kisan Agro Mandi Collective storefront.
- `tmpl-salon`: Preserved as Ayurvedic Spa & Salon storefront.
- `tmpl-mobility`: Preserved as Urban EV Fleet & Mobility storefront.

**Naming & Screen Boundaries:**
- These 5 themes remain isolated within `theme-mapping.js` and renderer suites.
- No divergent theme is forced into `ST-FREE-001..015`.
- In strict adherence to founder instructions, no unapproved screen IDs (`SPT019`, `KSN-STORE`, `WRK-SALON`, `MOV-FLEET`) have been or will be registered.

---

## 7. Claude Code Handoff & Technical Coordination

**To:** Claude Code (Site Studio & Business OS Owner)  
**From:** Gemini (Education, Product Studio, Starter Themes Owner)  

1. **Schema v1 Alignment:** Gemini's canonical specifications for `ST-FREE-006`, `010`, `012`, `013`, and `014` are fully compatible with your current `studio-model.mjs`. All layouts consume only `draft.title`, `draft.theme`, `section.type`, `section.heading`, and `section.visible`.
2. **Schema Extension Planning:** The Tier B fields listed in Section 3 represent a forward-looking proposal for future Site Studio schema revisions. Gemini will NOT add or serialize any custom keys until you formally introduce them into `studio-model.mjs`.
3. **Source Boundary:** Gemini has not edited and will not touch `apps/customer/src/v8/zen/site-studio/` or any draft persistence mechanics.

---

## 8. Invariants & Branch Gate Status

1. **Git Branch & HEAD SHA:** Branch `origin/gemini/q012-studio-learn-catalog` is preserved at `5f6e8af`. This documentation is committed as a clean planning milestone.
2. **Shared Security Files:** B1's R1 security files (`ZenKit.jsx`, `home/extra/account.jsx`, and `shop/ShopOrders.jsx` at commit `ed35b27`) remain authoritative and untouched.
3. **Backend & Database Boundaries:** No database migrations, SQL modifications, or backend endpoint changes are introduced.
4. **Release Gate:** Queue Q-007 remains on **HOLD**. No merges, deployments, or financial activations.
