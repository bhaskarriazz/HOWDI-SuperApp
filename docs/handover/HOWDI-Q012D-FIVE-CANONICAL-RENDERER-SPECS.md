# HOWDI Q-012D — Five Canonical Renderer Specifications & Atlas Visual Review Index (Corrected)

**Queue:** `Q-012D`  
**Owner:** Gemini (Education, Product Studio, Starter Themes, Community Modules)  
**Status:** **PLANNING / DESIGN PREPARATION ONLY — READ ONLY (IMPLEMENTATION ON HOLD)**  
**Target Audience:** Founder, Claude Main (Integration Owner), Claude Code (Site Studio Owner)  
**Preserved Remote Branch:** [`origin/gemini/q012-studio-learn-catalog`](https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/q012-studio-learn-catalog) (`5f6e8af` -> `ad20ff5`)  

---

## Part 1: Visual Specifications for the Five Canonical Renderers

These specifications match the exact layout schema defined in Claude Code's canonical `apps/customer/src/v8/zen/site-studio/studio-model.mjs`.

```
ST-FREE-006: ['hero', 'gallery', 'text', 'contact']
ST-FREE-010: ['hero', 'gallery', 'faq', 'contact']
ST-FREE-012: ['hero', 'gallery', 'faq', 'contact']
ST-FREE-013: ['hero', 'gallery', 'productGrid', 'contact']
ST-FREE-014: ['hero', 'text', 'gallery', 'faq']
```

### Core Constraints & Invariants
1. **Canonical Text Limit (80 Characters):** In accordance with Claude Code's `studio-model.mjs`, all user-editable text fields (`draft.title` and `section.heading`) are strictly constrained to a maximum of **80 characters** via `clean(value, limit = 80)`.
2. **Illustrative Content & Zero False Claims Invariant:** No demo renderer may present unverified statements as genuine business facts. All sample testimonials, performance metrics (e.g. `+38% conversion`, `12+ Years Experience`), availability indicators (e.g. `🟢 Available`), credentials, physical addresses, dates, inventory items, and event schedules are **strictly illustrative placeholder demonstration content**.
3. **No Active Backend Contracts:** All future inquiry, reservation, booking, or RSVP routes are **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL**. Interactive forms operate strictly in Local Demo mode.

---

### 1. `ST-FREE-006` — Independent Teacher (`EDUCATION`)

- **Canonical Definition:** `['ST-FREE-006', 'Independent Teacher', 'EDUCATION', ['hero', 'gallery', 'text', 'contact']]`
- **Intended Persona:** Independent educator, private academic tutor, language coach, music/arts instructor.
- **Content Hierarchy:**
  1. **Hero Section (`hero`):**
     - Professional educator portrait with warm rounded framing (aspect 4:5, neutral monogram/illustration).
     - Headline / Practice Title: *"Personalized Mathematics & Physics Mentorship"* `[Illustrative Sample Title]`.
     - Badges: *"12+ Years Experience"* `[Illustrative]`, *"IIT-JEE & Board Top Scores"* `[Illustrative]`, *"Small Batches & 1-on-1"* `[Sample]`.
     - Primary Action: `Book a Discovery Session` (anchors locally to `#sec-contact`).
  2. **Gallery Section (`gallery`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Curriculum"*).
     - Subject modules & curriculum cards (e.g. *Foundational Algebra*, *Advanced Mechanics*, *Olympiad Strategy*) `[Sample Demo Modules]`.
     - Metadata chips: Grade/Standard, Batch Size (max 6 students), Session Duration (60 min).
  3. **Text Section (`text`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"About us"*).
     - Pedagogy manifesto: *"Concept clarity over rote memorization. Weekly doubt-clearing sessions and structured problem sets."* `[Illustrative Sample Copy]`.
     - Illustrative student testimonials and parent reviews `[Sample Testimonial Content — Not Verified Business Facts]`.
  4. **Contact Section (`contact`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Contact"*).
     - Tutoring intake form: Student Name, Current Grade, Target Goals/Exams, Preferred Timings.
     - Honesty notice: `Demonstration form only — no live network submission or fee collection.`
     - Backend route status: `/api/learn/tutoring/inquiry` is **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL**.
- **Responsive Layout Matrix:**
  - **390px (Mobile):** Single vertical stack; hero portrait centered on top; subject gallery renders as vertical swipeable cards; form full width.
  - **768px (Tablet):** 2-column hero (portrait alongside bio); 2-column subject grid; compact 2-column contact grid.
  - **1280px / 1440px (Desktop):** Max 1080px container; split hero; 3-column subject cards with subtle hover lift; centered trust indicators.
- **Zen V2 Color Tokens (Light & Dark):**
  - *Light Mode:* Canvas `--z-bg` `#f8fafc`, Card `--z-card` `#ffffff`, Primary Academic Cobalt `--z-cobalt` `#1d4ed8`, Surface `#eff6ff`, Ink `--z-ink` `#0f172a`.
  - *Dark Mode:* Canvas `--z-bg` `#0f172a`, Card `--z-card` `#1e293b`, Primary Blue `#3b82f6`, Surface `#172554`, Ink `--z-ink` `#f8fafc`.
- **Empty States:**
  - *No subjects in gallery:* `"Curriculum is being updated for the upcoming academic term."`
  - *No bio text:* `"Educator profile details being finalized."`

---

### 2. `ST-FREE-010` — Stay & Travel (`HOSPITALITY`)

- **Canonical Definition:** `['ST-FREE-010', 'Stay & Travel', 'HOSPITALITY', ['hero', 'gallery', 'faq', 'contact']]`
- **Intended Persona:** Boutique homestay host, eco-resort operator, heritage haveli owner, nature trail camp manager.
- **Content Hierarchy:**
  1. **Hero Section (`hero`):**
     - Panoramic exterior/landscape banner (aspect 16:9).
     - Headline: *"Araku Valley Eco Retreat & Coffee Plantation"* `[Sample Demo Property]`.
     - Tagline: *"Peaceful, sustainable homestay amidst organic coffee hills"* `[Illustrative Copy]`.
     - Quick Badges: *"Solar Powered"* `[Sample]`, *"Farm-to-Table Meals"* `[Sample]`, *"Pet Friendly"* `[Sample]`.
     - Primary Action: `Check Availability` (anchors locally to `#sec-contact`).
  2. **Gallery Section (`gallery`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Accommodations"*).
     - Rooms & lodging options (e.g. *Plantation View Cottage*, *Heritage Stone Room*, *Riverside Glamping Tent*) `[Sample Inventory]`.
     - Amenity chips: King Bed, Balcony, Mountain View, Breakfast Included.
  3. **FAQ Section (`faq`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Frequently asked questions"*).
     - Structured accordion: Check-in / check-out hours, road accessibility / 4x4 requirements, meal timings, cancellation terms `[Illustrative FAQs]`.
  4. **Contact Section (`contact`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Reserve Your Stay"*).
     - Stay inquiry form: Check-in Date, Check-out Date, Number of Adults/Children, Meal Preference.
     - Strict `MONEY_DISABLED` notice: `Demonstration reservation only — pay directly at check-in.`
     - Backend route status: `/api/hospitality/stay/reserve` is **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL**.
- **Responsive Layout Matrix:**
  - **390px (Mobile):** Full-bleed hero banner; single-column room cards with carousel thumbnails; accordion FAQ.
  - **768px (Tablet):** 2-column room grid with amenity badges; 2-column FAQ layout.
  - **1280px / 1440px (Desktop):** Wide cinematic hero; 3-column room showcase with hover zoom; side-by-side FAQ and inquiry card.
- **Zen V2 Color Tokens (Light & Dark):**
  - *Light Mode:* Earthy sage & warm sand; Card `#ffffff`, Primary Forest `#047857`, Surface `#f0fdf4`, Accent Terracotta `#c2410c`, Ink `#1c1917`.
  - *Dark Mode:* Deep forest night; Card `#132e22`, Primary Emerald `#10b981`, Surface `#0a1c15`, Ink `#f8fafc`.
- **Empty States:**
  - *No rooms listed:* `"All accommodations currently reserved for the active season."`

---

### 3. `ST-FREE-012` — Freelancer Profile (`CREATOR`)

- **Canonical Definition:** `['ST-FREE-012', 'Freelancer Profile', 'CREATOR', ['hero', 'gallery', 'faq', 'contact']]`
- **Intended Persona:** Independent UX/product designer, tech copywriter, brand consultant, freelance frontend engineer.
- **Content Hierarchy:**
  1. **Hero Section (`hero`):**
     - Minimalist typography-led hero with creator avatar and public handle `@public_username`.
     - Headline: *"Senior UX Architect & Design Systems Engineer"* `[Sample Capability Headline]`.
     - Availability pill: `🟢 Demo Availability Indicator` `[Illustrative Demo Status]`.
     - Primary Action: `Discuss a Project` / `Download Capability Deck` (anchors locally).
  2. **Gallery Section (`gallery`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Selected Work"*).
     - Case studies / portfolio projects (e.g. *Fintech Mobile App Redesign*, *B2B Design System Tokens*, *E-Commerce Checkout Flow*) `[Sample Case Studies]`.
     - Case study chips: Impact Metric (*"+38% conversion"* `[Sample Metric]`), Deliverable (*Figma, React*), Timeline (*4 weeks*).
  3. **FAQ Section (`faq`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Frequently asked questions"*).
     - Working model FAQs: Sprint-based vs retainer, time zone overlap (IST/UTC), intellectual property assignment, communication cadences `[Illustrative FAQs]`.
  4. **Contact Section (`contact`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Initiate a Project"*).
     - Project scoping form: Company Name, Project Type, Estimated Timeline, Target Budget Band.
     - Local feedback: `"Demonstration inquiry received — no network message transmitted."`
     - Backend route status: `/api/creator/leads` is **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL**.
- **Responsive Layout Matrix:**
  - **390px (Mobile):** High-density vertical card stack, tap-to-expand case studies, sticky contact action.
  - **768px (Tablet):** 2-column case study cards with summary tags.
  - **1280px / 1440px (Desktop):** Asymmetric editorial layout with large project thumbnails, 2-column FAQ and brief submission form.
- **Zen V2 Color Tokens (Light & Dark):**
  - *Light Mode:* Minimalist slate with electric indigo; Card `#ffffff`, Primary Indigo `#4f46e5`, Surface `#eef2ff`, Ink `#0f172a`.
  - *Dark Mode:* Sleek midnight; Card `#18181b`, Primary Violet `#818cf8`, Surface `#09090b`, Ink `#fafafa`.
- **Empty States:**
  - *No case studies:* `"Client projects currently under NDA; sanitized case studies available upon request."`

---

### 4. `ST-FREE-013` — Showroom (`RETAIL`)

- **Canonical Definition:** `['ST-FREE-013', 'Showroom', 'RETAIL', ['hero', 'gallery', 'productGrid', 'contact']]`
- **Intended Persona:** Solid wood furniture studio, architectural lighting showroom, bespoke stone & tile gallery.
- **Content Hierarchy:**
  1. **Hero Section (`hero`):**
     - Architectural wide photography of physical showroom floor.
     - Headline: *"Vanguard Living — Handcrafted Teak & Brass Furniture"* `[Sample Brand Name]`.
     - Subtitle: *"Visit our flagship Jubilee Hills studio or explore the collection online"* `[Sample Demo Address]`.
     - Primary Action: `Schedule Showroom Visit` (anchors locally).
  2. **Gallery Section (`gallery`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Showroom Spaces"*).
     - Curated interior spaces (e.g. *The Dining Salon*, *Living Room Vignettes*, *Workspace Suites*) `[Sample Vignettes]`.
     - Material callouts: Reclaimed Burma Teak, Hand-rubbed Brass, Belgian Linen.
  3. **ProductGrid Section (`productGrid`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Showroom Collection"*).
     - Showroom collection items with sample dimensions, finish choices, demonstration price (`• Demonstration`), and spec sheet download `[Sample Inventory]`.
  4. **Contact Section (`contact`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Private Viewing Appointment"*).
     - Private viewing appointment form: Preferred Date, Time Slot, Architect / Trade Professional checkbox, Specific Collection of interest.
     - Local feedback: `"Demonstration appointment request recorded locally."`
     - Backend route status: `/api/shop/showroom/visit` is **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL**.
- **Responsive Layout Matrix:**
  - **390px (Mobile):** Full-bleed photography; horizontal swipe for vignettes; 1-column product detail cards.
  - **768px (Tablet):** 2-column interior vignettes and 2-column product grid.
  - **1280px / 1440px (Desktop):** Expansive architectural grid; 3-column product showcase; appointment booking card.
- **Zen V2 Color Tokens (Light & Dark):**
  - *Light Mode:* Warm luxury bronze; Card `#ffffff`, Primary Amber `#b45309`, Surface `#fefce8`, Ink `#1c1917`.
  - *Dark Mode:* Obsidian bronze; Card `#1c1917`, Primary Warm Gold `#d97706`, Surface `#0c0a09`, Ink `#fafaf9`.
- **Empty States:**
  - *Product grid empty:* `"New seasonal collection is being placed on the showroom floor."`

---

### 5. `ST-FREE-014` — Event Showcase (`COMMUNITY`)

- **Canonical Definition:** `['ST-FREE-014', 'Event Showcase', 'COMMUNITY', ['hero', 'text', 'gallery', 'faq']]`
- **Intended Persona:** Community summit host, annual cultural festival organizer, non-profit craft bazaar, local hackathon organizer.
- **Content Hierarchy:**
  1. **Hero Section (`hero`):**
     - High-energy event header with countdown / date badge.
     - Headline: *"Deccan Cultural & Innovation Summit 2026"* `[Sample Event Name]`.
     - Badges: *"15–17 November 2026"* `[Sample Demo Date]`, *"Shilparamam, Hyderabad"* `[Sample Location]`, *"Free Community Registration"*.
     - Primary Action: `Register Free (RSVP)` (anchors locally).
  2. **Text Section (`text`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"About the Summit"*).
     - Event narrative & manifesto: *"Bringing together traditional craftspeople, open-source builders, and community organizers for three days of workshops and talks."* `[Illustrative Manifesto]`.
     - Daily schedule overview (Day 1: Keynotes, Day 2: Workshops, Day 3: Open Fair) `[Sample Schedule Tracks]`.
  3. **Gallery Section (`gallery`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Keynotes & Mentors"*).
     - Keynote speakers & workshop leads cards (Portrait, Name, Topic Title, Organisation) `[Sample Demo Speaker Lineup]`.
  4. **FAQ Section (`faq`):**
     - Heading: Editable `section.heading` (max 80 chars, default: *"Frequently asked questions"*).
     - Event FAQ: Free pass entry rules (no tickets to buy), venue accessibility & transit, food stalls, volunteer opportunities `[Illustrative FAQs]`.
     - Backend route status: `/api/events/rsvp` is **NOT IMPLEMENTED / NOT APPROVED / NO NETWORK CALL**.
- **Responsive Layout Matrix:**
  - **390px (Mobile):** Event date badge on top, single-column speaker roster, accordion schedule FAQ.
  - **768px (Tablet):** 2-column speaker cards; 2-column venue / transit info.
  - **1280px / 1440px (Desktop):** Integrated date banner; 4-column speaker lineup grid; full-width accessibility & location map card.
- **Zen V2 Color Tokens (Light & Dark):**
  - *Light Mode:* Vibrant cobalt & saffron accent; Card `#ffffff`, Primary Cobalt `#2563eb`, Accent `#ea580c`, Surface `#eff6ff`, Ink `#0f172a`.
  - *Dark Mode:* Midnight indigo; Card `#1e1b4b`, Primary Blue `#60a5fa`, Accent `#fb923c`, Surface `#0f172a`, Ink `#f8fafc`.
- **Empty States:**
  - *Speaker gallery empty:* `"Speaker lineup will be announced two weeks prior to the summit."`

---

## Part 2: Preservation of Divergent Presentation Themes

The 5 divergent presentation themes authored by Gemini are retained as independent design assets:

1. `tmpl-advisory`: Retained as professional legal/tax advisory template.
2. `tmpl-fitness`: Retained as sports gym / athletics club template.
3. `tmpl-kisan`: Retained as rural farmer mandi collective template.
4. `tmpl-salon`: Retained as personal care / Ayurvedic spa template.
5. `tmpl-mobility`: Retained as EV mobility fleet / rentals template.

*Strict Architectural Rule:* None of these templates will be forced into `ST-FREE-001..015`, and no new screen IDs (`SPT019`, `KSN-STORE`, `WRK-SALON`, `MOV-FLEET`) will be registered without founder approval.

---

## Part 3: Atlas Visual Review Index (School, Events & Sports)

Following the **HOWDI Visual Authority Rule**, visual approval is strictly partitioned:

### A. Approved Visual Baselines (Proof Set in Place)

| Screen ID | Module | Title | Proof Resolution & File Location | Status |
| :--- | :--- | :--- | :--- | :--- |
| `CA04` | School OS | School Console / Academic Overview | `docs/school/evidence/CA04-console-*.png` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |
| `CA06` | School OS | Fee Records View (Offline Notice) | `docs/school/evidence/CA06-fees-*.png` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |
| `CA07` | School OS | Guardian Day (Multi-Child View) | `docs/school/evidence/CA07-guardian-*.png` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |
| `CA08` | School OS | Student Today (Timetable & Tasks) | `docs/school/evidence/CA08-student-*.png` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |
| `CA09` | School OS | School Structure & Setup | `docs/school/evidence/CA09-setup-*.png` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |
| `CAD1` | School OS | School Desktop Console | `docs/school/evidence/CAD1-desktop-*.png` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |
| `PS-VIS-01..12` | Product Studio | Complete Product Studio V1.1 Gallery | `docs/admin/HOWDI-PS-VISUAL-GALLERY-V1.1.html` (390, 768, 1280, 1440px) | **FOUNDER APPROVED** |

---

### B. Functional Proposals Pending Founder Visual Acceptance

*Note:* Every pending screen below renders an explicit notification banner:  
`"ZEN V2 CONSISTENT — NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING"` or `"awaiting final visual acceptance"`. No technical test execution constitutes visual approval.

| Screen ID | Module | Functional Scope | Review Reference Evidence | Visual Status |
| :--- | :--- | :--- | :--- | :--- |
| `SC01` | School OS | Student roster batch import & one-time codes | `docs/school/evidence/SC01-students-*.png` (4 viewports) | **PENDING FOUNDER REVIEW** |
| `SC02` | School OS | Teacher daily attendance roll call | `docs/school/evidence/SC02-attendance-*.png` & `school_sc02_*.png` (4 viewports) | **PENDING FOUNDER REVIEW** |
| `SC03` | School OS | Assessment marks entry, review & publishing | `docs/school/evidence/SC03-results-*.png` (4 viewports) | **PENDING FOUNDER REVIEW** |
| `SC04` | School OS | School notices authoring & audience publish | `docs/school/evidence/SC04-notices-*.png` (4 viewports) | **PENDING FOUNDER REVIEW** |
| `SC05` | School OS | Join school via one-time code & consent | `docs/school/evidence/SC05-join-*.png` (4 viewports) | **PENDING FOUNDER REVIEW** |
| `STU002` | School OS | Student homework submission flow | Covered in `school-react.browser.mjs` review harness | **PENDING FOUNDER REVIEW** |
| `CA05` | School OS | Admissions placeholder ("Page not built yet") | `docs/school/evidence/CA05-admissions-*.png` (4 viewports) | **PENDING FOUNDER REVIEW** |
| `EVT001` | Events | Event discovery by 10-char code & free RSVP | Live in review harness (`EVT-FARM01` test) | **PENDING FOUNDER REVIEW** |
| `EVT002` | Events | Event draft creation | In `connectEvents.jsx` | **PENDING FOUNDER REVIEW** |
| `EVT003` | Events | Organisation event schedule & sessions | In `connectEvents.jsx` | **PENDING FOUNDER REVIEW** |
| `EVT005` | Events | Event invitations & attendee list | In `connectEvents.jsx` | **PENDING FOUNDER REVIEW** |
| `EVT006` | Events | Guest check-in list for organisers | In `connectEvents.jsx` | **PENDING FOUNDER REVIEW** |
| `EVT007` | Events | Organiser attendance dashboard | In `connectEvents.jsx` | **PENDING FOUNDER REVIEW** |
| `SPT001` | Sports OS | Sports home & player/team discovery | Live in review harness | **PENDING FOUNDER REVIEW** |
| `SPT004` | Sports OS | Player profile | In `sports.jsx` | **PENDING FOUNDER REVIEW** |
| `SPT005` | Sports OS | Adult 18+ age gate policy confirmation | Live in review harness (`SPT005` test) | **PENDING FOUNDER REVIEW** |
| `SPT006` | Sports OS | Team create & roster management | In `sports.jsx` | **PENDING FOUNDER REVIEW** |
| `SPT009` | Sports OS | Turf & venue slot booking request | In `sports.jsx` | **PENDING FOUNDER REVIEW** |
| `SPT012` | Sports OS | Tournament standings & round-robin fixtures | In `sports.jsx` | **PENDING FOUNDER REVIEW** |
| `ST-FREE-001..015` | Starter Themes | 15 Starter theme renderers | Rendered via `ThemeStorefrontRenderer` | **PENDING FOUNDER REVIEW** |

---

## Part 4: Cross-Agent Technical Coordination & Invariants

1. **Delivered for Technical Review Only:** This specification is submitted to Claude Main and Claude Code for architectural review of layout compatibility. No implementation code has been committed.
2. **Security & Boundary Protection:**  
   - B1's R1 security protections in `ZenKit.jsx`, `home/extra/account.jsx`, and `shop/ShopOrders.jsx` (commit `ed35b27`) remain authoritative and protected.
   - Claude Code's `site-studio/` source directory remains 100% untouched.
   - Codex Main's live PostgreSQL and database gates remain under Codex Main's sole authority.
3. **Branch & Gate Status:**  
   - Branch `gemini/q012-studio-learn-catalog` is preserved at `5f6e8af`.
   - Q-007 integration decision remains on **HOLD**.
   - No merges, deployments, hosting changes, or financial activations.
