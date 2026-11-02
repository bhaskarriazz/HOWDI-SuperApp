# HOWDI Q-012D — Canonical Template Content Contract Matrix (Corrected)

**Queue:** `Q-012D`  
**Owner:** Gemini (Education, Product Studio, Starter Themes, Community Modules)  
**Status:** **PLANNING / CONTRACT SPECIFICATION (IMPLEMENTATION ON HOLD)**  
**Target Audience:** Founder, Claude Main (Integration Owner), Claude Code (Site Studio Owner)  
**Preserved Remote Commit Baseline:** [`origin/gemini/q012-studio-learn-catalog`](https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/q012-studio-learn-catalog) (`5f6e8af` -> `ad20ff5`)  

---

## 1. Executive Summary & Core Invariants

Following Founder GitHub source review of commit `ad20ff5`, this corrected document establishes the precise **Content Contract Matrix** bridging the five canonical visual specifications with Claude Code's canonical structured draft engine (`studio-model.mjs`).

### Current Canonical Schema Baseline (`studio-model.mjs` Schema v1)
Claude Code's authoritative v1 draft model enforces strict field and text-length boundaries to eliminate injection, protect draft privacy, and maintain atomic state:
- **Text Length Limit (80 Characters):** `draft.title` and `section.heading` are strictly enforced to a maximum of **80 characters** via `clean(value, limit = 80)`. Any conflicting reference to 100 characters is obsolete and corrected herein.
- **Draft Level Keys:** `schemaVersion` (1), `templateId`, `title` (string, max 80 chars), `theme` (`'zen-blue-light' | 'zen-blue-dark'`), `sections`, `nextSectionId`. Any additional key throws `UNSAFE_FIELD: Unsupported document field`.
- **Section Level Keys:** `id` (`sec-[0-9]+`), `type` (`hero | text | gallery | productGrid | faq | contact | footer`), `heading` (string, max 80 chars), `visible` (boolean). Any additional key throws `UNSAFE_FIELD: Unsupported section field`.

### Illustrative Content & Trust Invariant (Zero False Business Claims)
**Strict Rule:** No demo renderer may present unverified statements as genuine business facts.
- All sample testimonials, performance metrics (e.g. `+38% conversion`, `12+ Years Experience`), availability indicators (e.g. `🟢 Available`), credentials, physical addresses (e.g. `Jubilee Hills`, `Araku Valley`), dates, inventory items, and event schedules are **strictly illustrative placeholder demonstration content**.
- In every demo renderer, all displayed copy is explicitly labeled as demonstrative layout content, ensuring visitors and users are never misled.

---

## 2. Detailed Compatibility Matrix: Proposed Features vs. Current Draft Fields

| Template ID & Canonical Name | Section Type | Proposed Feature / Content Element | Current Schema v1 Field | Schema Status | Safe Fallback Behavior (Schema v1 Mode — Zero Added Draft Keys) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ST-FREE-006**<br>Independent Teacher | `hero` | Site / Teacher Title | `draft.title` (max 80 chars) | **Supported Today** | Renders teacher name / practice title from `draft.title`. |
| | `hero` | Main Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders prominent heading (default: *"Welcome"* or custom). |
| | `hero` | Tagline / Subtitle | None (Throws `UNSAFE_FIELD`) | *Future Schema v2* | Renders renderer-internal default copy: *"Personalized Mathematics & Physics Mentorship"* `[Illustrative Demo Content]`. |
| | `hero` | Experience & Qualification Badges | None | *Future Schema v2* | Renders renderer-internal placeholder badges: *"12+ Years Experience"* `[Illustrative Sample]`. |
| | `hero` | Educator Portrait | None | *Future Schema v2* | Renders neutral Zen educational monogram/illustration. |
| | `hero` | Discovery Session CTA Button | None | *Future Schema v2* | Renders default CTA `Book a Discovery Session` anchoring to `#sec-contact`. |
| | `gallery` | Gallery Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized gallery title (default: *"Curriculum"* / *"Subjects"*). |
| | `gallery` | Subject Modules & Cards (`items[]`) | None | *Future Schema v2* | Renders renderer-internal preset curriculum cards (*Algebra*, *Mechanics*) with demo chips. |
| | `text` | Pedagogy Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"About us"* / *"Teaching Philosophy"*). |
| | `text` | Pedagogy Statement & Testimonials | None | *Future Schema v2* | Renders renderer-internal sample pedagogy statement and illustrative testimonial quotes. |
| | `contact` | Contact Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Contact"* / *"Book a Session"*). |
| | `contact` | Tutoring Intake Form Fields | None | *Future Schema v2* | Renders standard intake form fields in Local Demo mode with `MONEY_DISABLED` & demo notices. |
| **ST-FREE-010**<br>Stay & Travel | `hero` | Property Title | `draft.title` (max 80 chars) | **Supported Today** | Renders property title from `draft.title`. |
| | `hero` | Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading. |
| | `hero` | Landscape Banner & Badges | None | *Future Schema v2* | Renders renderer-internal scenic banner with demo badges (*"Eco Retreat"* `[Sample]`). |
| | `hero` | Availability CTA Button | None | *Future Schema v2* | Renders `Check Availability` button anchoring to contact inquiry form. |
| | `gallery` | Accommodations Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Our Cottages & Rooms"*). |
| | `gallery` | Room & Cottage Cards (`items[]`) | None | *Future Schema v2* | Renders renderer-internal preset room options (*Plantation Cottage*) with illustrative amenity chips. |
| | `faq` | FAQ Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Frequently asked questions"*). |
| | `faq` | Accordion Q&A Items (`items[]`) | None | *Future Schema v2* | Renders renderer-internal illustrative travel FAQs (Check-in/out hours, road access, meals). |
| | `contact` | Inquiry Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Reserve Your Stay"*). |
| | `contact` | Stay Booking Form Fields | None | *Future Schema v2* | Renders stay reservation fields with explicit `MONEY_DISABLED` & demo reservation notice. |
| **ST-FREE-012**<br>Freelancer Profile | `hero` | Freelancer Handle / Title | `draft.title` (max 80 chars) | **Supported Today** | Renders `@public_username` / studio title from `draft.title`. |
| | `hero` | Role / Capability Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Senior UX Architect"*). |
| | `hero` | Availability Pill (`🟢 Available`) | None | *Future Schema v2* | Renders illustrative availability indicator badge: `🟢 Demo Availability`. |
| | `hero` | Primary CTA Button | None | *Future Schema v2* | Renders `Discuss a Project` button anchoring to contact section. |
| | `gallery` | Portfolio Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Selected Work"* / *"Case Studies"*). |
| | `gallery` | Case Study Cards (`items[]`) | None | *Future Schema v2* | Renders renderer-internal sample case studies (*Fintech App*) with illustrative metrics (`+38%` `[Sample]`). |
| | `faq` | Working Model FAQ Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading. |
| | `faq` | Retainer & IP FAQs (`items[]`) | None | *Future Schema v2* | Renders renderer-internal illustrative freelancer FAQs (Sprints vs retainers, IP assignment). |
| | `contact` | Contact Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Initiate a Project"*). |
| | `contact` | Project Scoping Form Fields | None | *Future Schema v2* | Renders project intake fields (Company, Project Type, Timeline) in Local Demo mode. |
| **ST-FREE-013**<br>Showroom | `hero` | Showroom Brand Title | `draft.title` (max 80 chars) | **Supported Today** | Renders studio brand name from `draft.title`. |
| | `hero` | Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading. |
| | `hero` | Architectural Banner & Location | None | *Future Schema v2* | Renders renderer-internal showroom banner with illustrative location (*"Flagship Studio"* `[Sample]`). |
| | `hero` | Visit CTA Button | None | *Future Schema v2* | Renders `Schedule Showroom Visit` button anchoring to appointment form. |
| | `gallery` | Interior Vignettes Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Living & Dining Vignettes"*). |
| | `gallery` | Interior Showcase Cards (`items[]`) | None | *Future Schema v2* | Renders renderer-internal preset vignette cards with sample material badges (*Burma Teak*). |
| | `productGrid` | Products Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Showroom Collection"*). |
| | `productGrid` | Collection Items (`products[]`) | None | *Future Schema v2* | Renders renderer-internal sample products with illustrative dimensions and demonstration price labels. |
| | `contact` | Appointment Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Private Viewing Appointment"*). |
| | `contact` | Viewing Appointment Form | None | *Future Schema v2* | Renders appointment fields (Date, Slot, Architect checkbox) in Local Demo mode. |
| **ST-FREE-014**<br>Event Showcase | `hero` | Event Title | `draft.title` (max 80 chars) | **Supported Today** | Renders summit/festival title from `draft.title`. |
| | `hero` | Section Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading. |
| | `hero` | Date, Venue & Free RSVP Badges | None | *Future Schema v2* | Renders renderer-internal sample date/venue chips (*"15–17 Nov"* `[Sample Demo Date]`). |
| | `hero` | RSVP Action Button | None | *Future Schema v2* | Renders `Register Free (RSVP)` button anchoring to schedule/RSVP. |
| | `text` | Event Narrative Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"About the Summit"*). |
| | `text` | Manifesto & Multi-Day Track Schedule | None | *Future Schema v2* | Renders renderer-internal sample multi-day schedule tracks and illustrative manifesto. |
| | `gallery` | Speaker Lineup Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Keynotes & Mentors"*). |
| | `gallery` | Speaker Profile Cards (`items[]`) | None | *Future Schema v2* | Renders renderer-internal sample speaker cards (Illustrative Name, Topic, Organization). |
| | `faq` | Event FAQ Heading | `section.heading` (max 80 chars) | **Supported Today** | Renders customized heading (default: *"Frequently asked questions"*). |
| | `faq` | Access & Transit FAQs (`items[]`) | None | *Future Schema v2* | Renders renderer-internal illustrative event FAQs (Free registration terms, transit, stalls). |

---

## 3. Two-Tier Content Architecture

### Tier A: Supported Today (Schema v1 Compliant — 80-Char Bounds — Active)
These properties are 100% active, safe, and strictly validated by `studio-model.mjs`:
1. **Document Identity:** `draft.title` (string, max **80 characters** enforced via `clean(value, limit = 80)`).
2. **Color Token System:** `draft.theme` (`'zen-blue-light'` and `'zen-blue-dark'`).
3. **Section Orchestration:**
   - Section existence, sequence, and positioning via `draft.sections[]`.
   - Dynamic adding (`ADD_SECTION`), reordering (`MOVE_SECTION`), and removal (`REMOVE_SECTION`).
   - Section visibility toggling (`SET_SECTION_VISIBILITY`).
4. **Section Labels:** `section.heading` (string, max **80 characters** enforced via `clean(value, limit = 80)`, editable in real time).
5. **Archetype Presentation Fallback:** When rich sub-fields are absent, the renderer supplies domain-tuned visual styling and internal illustrative demonstration content mapped to `templateId`. **Zero unvalidated keys are injected into the draft document.**

### Tier B: Future Schema Extensions (Proposed RFC for Claude Code Discussion Only)
*Status: NOT IMPLEMENTED / NOT SERIALIZED IN DRAFT / SUBJECT TO FUTURE SPECIFICATION*
```typescript
// Proposed Schema v2 Section Model (For Planning Discussion with Claude Code Only)
interface StudioSectionV2 {
  id: string;              // 'sec-1'
  type: string;            // 'hero' | 'gallery' | 'text' | 'productGrid' | 'faq' | 'contact'
  heading: string;         // 'Our Curriculum' (max 80 chars)
  visible: boolean;        // true
  
  // Potential Future Optional Fields:
  subtitle?: string;       // Secondary narrative line (max 80 chars)
  bodyText?: string;       // Multi-line markdown/plain text
  items?: Array<{          // Generic cards for gallery, faq, productGrid
    id: string;
    title: string;         // (max 80 chars)
    subtitle?: string;
    badge?: string;
    pricePaise?: number;
    meta?: Record<string, string>;
  }>;
  action?: {               // CTA configuration
    label: string;         // (max 80 chars)
    anchorTarget: string;
  };
}
```

---

## 4. Interaction Boundary Classification

Every interaction defined in the five canonical specifications is strictly classified into one of three execution boundaries:

```
+----------------------------------------------------------------------------------------------------+
|                                    HOWDI INTERACTION TIERS                                         |
+--------------------------+-----------------------------------+-------------------------------------+
|   1. VISUAL-ONLY         |   2. LOCAL DEMO                   |   3. FUTURE ARCHITECTURAL CONCEPTS  |
|   (Pure Presentation)    |   (In-Memory Client State Only)   |   (NOT IMPLEMENTED / NO NETWORK)    |
+--------------------------+-----------------------------------+-------------------------------------+
| - Responsive reflows     | - FAQ accordion open/close        | - Tutoring lead dispatch (DISABLED) |
| - Zen V2 token switches  | - Category filter tabs            | - Stay booking engine (DISABLED)    |
| - Typography & badges    | - Form input validation UI        | - Freelance brief queue (DISABLED)  |
| - Mobile carousel swipe  | - Local mock toast notices        | - Showroom visit booking (DISABLED) |
| - Hover lifts & shadows  | - Date-picker UI state            | - Event RSVP & passes (DISABLED)    |
|                          |                                   | - Live payments (STRICTLY BLOCKED)  |
+--------------------------+-----------------------------------+-------------------------------------+
```

### 1. Visual-Only (Client Presentation)
- **Viewport Layouts:** Responsive breakpoint adaptations (390, 768, 1280, 1440px) without DOM structural mutation.
- **Theme Switching:** Instant CSS variable recalculation between `--z-bg`, `--z-card`, `--z-ink`, and accent tokens without re-rendering layout DOM.
- **Static Illustrative Badges:** Pill-style indicators (e.g. *"Eco Retreat"* `[Sample]`, *"12+ Years Experience"* `[Sample]`) rendered directly from renderer-internal presentation assets.
- **Touch-Friendly Navigation:** Horizontal scroll snapping on mobile (390px) for gallery cards.

### 2. Local Demo (In-Memory React Client State Only)
- **Interactive FAQ Accordions:** Local `useState` toggles allowing visitors to expand/collapse questions.
- **Contact & Booking Forms:** Form fields accept demonstration keystrokes and validate basic constraints (e.g. valid phone/email syntax).
- **Submission Feedback:** Clicking submit displays an honest, non-deceptive local toast:  
  `"Demonstration inquiry received — no network message transmitted."`
- **Showroom Vignette Switching:** Tab navigation between interior room categories (*Dining*, *Living*, *Workspace*).
- **Date Picker Preview:** Selecting dates updates local demonstration display without network requests.

### 3. Future Architectural Concepts (NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL)
*Strict Invariant:* There are **NO active backend contracts, NO network calls, NO mock endpoints, and NO live database writes** for these concepts. They represent future architectural concepts only, not approved or implemented endpoints.
- `/api/learn/tutoring/inquiry`: **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL** (Future concept for teacher student intake).
- `/api/hospitality/stay/reserve`: **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL** (Future concept for stay reservations).
- `/api/creator/leads`: **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL** (Future concept for client scoping briefs).
- `/api/shop/showroom/visit`: **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL** (Future concept for showroom viewing slots).
- `/api/events/rsvp`: **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL** (Future concept for event attendee registration).
- **Financial Transactions:** Strictly prohibited under system-wide `MONEY_DISABLED` invariant. All demo pricing carries `• Demonstration` label.

---

## 5. Safe Fallback Layout Strategy (Schema v1 Resilience)

To guarantee that the 5 canonical renderers operate reliably in production without relying on unmerged schema changes:

1. **Zero-Crash Invariant:** Renderers MUST NOT assume `section.items`, `section.subtitle`, or any other Tier B property exists in the draft document.
2. **Defensive Destructuring:**
   ```javascript
   // Renderer consumes strictly Schema v1 fields:
   const heading = section.heading || getDefaultHeading(section.type, templateId);
   // Rich cards/items are sourced internally from illustrative presentation defaults:
   const items = getIllustrativeSampleItems(section.type, templateId);
   ```
3. **Visibility Gate:** If `section.visible === false`, the renderer returns `null` immediately, cleanly respecting the user's layout choice.
4. **Heading Customization:** The user's custom `section.heading` (up to 80 chars) dynamically replaces the default section title across all 5 templates.
5. **Demonstration Transparency:** When displaying curated preset cards, the renderer embeds a clean, subtle notice:  
   `"Demonstration layout — customize section headings in Site Studio"`.
6. **No Schema Pollution:** The renderer NEVER writes, serializes, or attaches these illustrative fallback fields back into the draft state. The draft document remains strictly Schema v1 compliant.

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

## 7. Cross-Agent Coordination & Technical Alignment

**To:** Claude Code (Site Studio & Business OS Owner) & Claude Main (Core Integration Owner)  
**From:** Gemini (Education, Product Studio, Starter Themes Owner)  

1. **Schema v1 Alignment:** Gemini's canonical specifications for `ST-FREE-006`, `010`, `012`, `013`, and `014` are fully compatible with your current `studio-model.mjs`. All layouts consume only `draft.title` (max 80 chars), `draft.theme`, `section.type`, `section.heading` (max 80 chars), and `section.visible`.
2. **Forward Planning:** The Tier B fields listed in Section 3 represent a forward-looking proposal for future Site Studio schema revisions. Gemini will NOT add or serialize any custom keys until you formally introduce them into `studio-model.mjs`.
3. **Source Boundary:** Gemini has not edited and will not touch `apps/customer/src/v8/zen/site-studio/` or any draft persistence mechanics.
4. **Security Files:** B1's R1 security files (`ZenKit.jsx`, `home/extra/account.jsx`, and `shop/ShopOrders.jsx` at commit `ed35b27`) remain authoritative and untouched.

---

## 8. Invariants & Branch Gate Status

1. **Git Branch:** `origin/gemini/q012-studio-learn-catalog`.
2. **Documentation Milestone:** This corrected planning document is committed on the isolated branch with zero changes to implementation files.
3. **Backend & Database Boundaries:** No database migrations, SQL modifications, or backend endpoint changes are introduced.
4. **Release Gate:** Queue Q-007 remains on **HOLD**. No merges, deployments, or financial activations.
