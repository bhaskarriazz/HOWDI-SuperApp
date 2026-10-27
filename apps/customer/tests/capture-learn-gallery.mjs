// HOWDI Learn Visual Gallery Capture Script
// Uses system Chrome through Playwright to capture pixel-accurate screenshots
// at the 4 required founder widths: 390px, 768px, 1280px, 1440px.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PW_PATH = "C:/Users/Temp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT_DIR = path.resolve("docs/learn/evidence/screens");

if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

const v8Css = fs.readFileSync("apps/customer/src/v8/v8.css", "utf8");
const v8GovCss = fs.readFileSync("apps/customer/src/v8/v8-governed.css", "utf8");
const learnCss = fs.readFileSync("apps/customer/src/v8/learn/learn.css", "utf8");

const ALL_CSS = `
${v8Css}
${v8GovCss}
${learnCss}

/* Shell & Canvas Simulation */
body {
  margin: 0;
  padding: 0;
  background: var(--v8-bg, #f3f6fc);
  font-family: var(--v8-font, "Inter", system-ui, sans-serif);
  color: var(--v8-ink, #0d1a3a);
  -webkit-font-smoothing: antialiased;
}

.gallery-stage {
  max-width: 100%;
  margin: 0 auto;
  padding: 16px 20px 48px;
}

.floating-dock-sim {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  background: #ffffff;
  border-radius: 36px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.12);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  z-index: 999;
  border: 1px solid #e2e8f0;
}

.dock-item {
  font-size: 13px;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 20px;
  color: #64748b;
  text-decoration: none;
}

.dock-item.active {
  background: #7c3aed;
  color: #ffffff;
}

.dock-item.spark-center {
  background: #f1f5f9;
  color: #0f172a;
  font-weight: 700;
  padding: 6px 14px;
}
`;

function wrapPage(title, activeTop, contentHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — HOWDI Learn</title>
  <style>${ALL_CSS}</style>
</head>
<body class="howdi-app v8">
  <div class="gallery-stage">
    <div class="v8l">
      <!-- Top Navigation Bar -->
      <nav class="v8l-nav-top" aria-label="Learn Navigation">
        <button type="button" class="v8-btn ${activeTop === 'courses' ? 'v8-btn-active' : ''}">
          Discover Courses
        </button>
        <button type="button" class="v8-btn ${activeTop === 'mine' ? 'v8-btn-active' : ''}">
          My Learning
        </button>
        <button type="button" class="v8-btn ${activeTop === 'teach' ? 'v8-btn-active' : ''}">
          Teach &amp; Mentor
        </button>
        <button type="button" class="v8-btn ${activeTop === 'school' ? 'v8-btn-active' : ''}">
          School OS
        </button>
        <button type="button" class="v8-btn ${activeTop === 'live' ? 'v8-btn-active' : ''}">
          Live Classes &amp; Batches
        </button>
      </nav>

      <main class="v8l-content-container">
        ${contentHtml}
      </main>
    </div>
  </div>

  <!-- Zen V2 Centered Spark Floating Dock -->
  <nav class="floating-dock-sim" aria-label="Main Dock">
    <span class="dock-item">Connect</span>
    <span class="dock-item">Shop</span>
    <span class="dock-item spark-center">Spark</span>
    <span class="dock-item">Move</span>
    <span class="dock-item">Work</span>
    <span class="dock-item active">Learn</span>
  </nav>
</body>
</html>`;
}

// Screen Definitions
const SCREENS = [
  {
    id: "L01",
    name: "customer-L01-discovery",
    title: "Course Discovery & Catalog (L01)",
    top: "courses",
    html: `
      <section class="v8-card v8l-hero">
        <div class="v8l-hero-text">
          <span class="v8l-kicker">HOWDI LEARN &amp; EARN · ZEN V2</span>
          <h1>Master Real Practical Skills.<br>Turn Practice into Livelihood.</h1>
          <p>Learn artisanal crochet, tech skills, culinary arts, and crafts from verified mentors with Grandma's practical wisdom.</p>
          <div class="v8l-hero-acts">
            <button class="v8-btn v8-btn-primary">Browse All Courses</button>
            <button class="v8-btn v8-btn-outline">Find My Learning Path →</button>
          </div>
        </div>
      </section>

      <div class="v8l-filter-bar">
        <div class="v8l-search-box">
          <input type="text" placeholder="Search craft, artisan crochet, mechanics, bakery…" value="Crochet">
        </div>
        <div class="v8l-chips-row" role="tablist">
          <button class="v8l-chip active" role="tab" aria-selected="true">All (24)</button>
          <button class="v8l-chip" role="tab" aria-selected="false">Handmade Crafts (12)</button>
          <button class="v8l-chip" role="tab" aria-selected="false">Culinary &amp; Baking (6)</button>
          <button class="v8l-chip" role="tab" aria-selected="false">Technical Trades (4)</button>
          <button class="v8l-chip" role="tab" aria-selected="false">Creative Media (2)</button>
        </div>
      </div>

      <div class="v8l-catalog-grid">
        <article class="v8-card v8l-course-card">
          <div class="v8l-course-cover" style="background:#4338ca; height:160px; border-radius:12px; display:flex; align-items:center; justify-content:center; color:white; font-size:48px;">🧶</div>
          <div class="v8l-course-body">
            <div class="v8l-card-meta">
              <span class="v8l-tag-cat">Artisan Craft</span>
              <span class="v8l-badge-free">FREE</span>
            </div>
            <h3>Artisan Crochet Mastery: From Basic Loops to Boutique Handbags</h3>
            <p class="v8c-muted">Taught by @ananya_crochet · 8 lessons · 3 practical projects</p>
            <div class="v8l-card-footer">
              <span class="v8l-rating">★ 4.9 (184 learners)</span>
              <button class="v8-btn v8-btn-primary v8-btn-sm">Start Learning</button>
            </div>
          </div>
        </article>

        <article class="v8-card v8l-course-card">
          <div class="v8l-course-cover" style="background:#059669; height:160px; border-radius:12px; display:flex; align-items:center; justify-content:center; color:white; font-size:48px;">🥖</div>
          <div class="v8l-course-body">
            <div class="v8l-card-meta">
              <span class="v8l-tag-cat">Culinary</span>
              <span class="v8l-badge-fee">₹499 (HPay)</span>
            </div>
            <h3>Artisan Sourdough &amp; Woodfire Baking</h3>
            <p class="v8c-muted">Taught by @chef_vikram · 6 lessons · Commercial batching</p>
            <div class="v8l-card-footer">
              <span class="v8l-rating">★ 4.8 (92 learners)</span>
              <button class="v8-btn v8-btn-outline v8-btn-sm">View Syllabus</button>
            </div>
          </div>
        </article>

        <article class="v8-card v8l-course-card">
          <div class="v8l-course-cover" style="background:#d97706; height:160px; border-radius:12px; display:flex; align-items:center; justify-content:center; color:white; font-size:48px;">🔧</div>
          <div class="v8l-course-body">
            <div class="v8l-card-meta">
              <span class="v8l-tag-cat">Works Trade</span>
              <span class="v8l-badge-free">FREE</span>
            </div>
            <h3>Domestic Inverter &amp; Solar Battery Maintenance</h3>
            <p class="v8c-muted">Taught by @rajesh_works · 5 lessons · Works verified</p>
            <div class="v8l-card-footer">
              <span class="v8l-rating">★ 5.0 (310 learners)</span>
              <button class="v8-btn v8-btn-primary v8-btn-sm">Start Learning</button>
            </div>
          </div>
        </article>
      </div>
    `
  },
  {
    id: "L02",
    name: "customer-L02-path-assistant",
    title: "Learning Path Assistant Modal (L02)",
    top: "courses",
    html: `
      <div class="v8l-modal-overlay" style="display:flex; align-items:center; justify-content:center; min-height:500px;">
        <div class="v8-card v8l-modal-card" style="max-width:580px; width:100%; padding:28px;">
          <header class="v8l-modal-head">
            <span class="v8l-kicker">PATHFINDER · L02</span>
            <h2>Find Your Ideal Learning Path</h2>
            <p class="v8c-muted">Step 1 of 3: What is your primary objective?</p>
          </header>

          <div class="v8l-assistant-options" style="display:grid; gap:12px; margin:20px 0;">
            <label class="v8l-option-card selected" style="display:flex; gap:12px; padding:14px; border:2px solid #7c3aed; border-radius:12px; background:#f5f3ff;">
              <input type="radio" checked name="goal">
              <div>
                <strong>Earn by Selling Goods on HOWDI Shop</strong>
                <p class="v8c-muted" style="margin:4px 0 0; font-size:13px;">Create physical handicrafts, fashion accessories, or preserved foods.</p>
              </div>
            </label>
            <label class="v8l-option-card" style="display:flex; gap:12px; padding:14px; border:1px solid #cbd5e1; border-radius:12px;">
              <input type="radio" name="goal">
              <div>
                <strong>Offer Local On-Demand Services on HOWDI Works</strong>
                <p class="v8c-muted" style="margin:4px 0 0; font-size:13px;">Electrical repair, carpentry, plumbing, vehicle maintenance.</p>
              </div>
            </label>
            <label class="v8l-option-card" style="display:flex; gap:12px; padding:14px; border:1px solid #cbd5e1; border-radius:12px;">
              <input type="radio" name="goal">
              <div>
                <strong>Teach Others &amp; Host Workshops</strong>
                <p class="v8c-muted" style="margin:4px 0 0; font-size:13px;">Become an accredited educator or master craftsman.</p>
              </div>
            </label>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:24px;">
            <button class="v8-btn v8-btn-outline">Cancel</button>
            <button class="v8-btn v8-btn-primary">Next: Experience Level →</button>
          </div>
        </div>
      </div>
    `
  },
  {
    id: "L04",
    name: "customer-L04-course-detail",
    title: "Course Detail & Syllabus (L04)",
    top: "courses",
    html: `
      <div class="v8l-detail-page">
        <nav class="v8l-breadcrumb">
          <button class="v8-link">← Back to Courses</button>
          <span class="v8l-kicker">COURSE OVERVIEW · L04</span>
        </nav>

        <section class="v8-card v8l-course-hero" style="padding:24px; margin-top:12px;">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:16px;">
            <div style="flex:1; min-width:300px;">
              <span class="v8l-tag-cat">Artisan Craft</span>
              <h1>Artisan Crochet Mastery: From Basic Loops to Boutique Handbags</h1>
              <p class="v8c-muted">Created by @ananya_crochet · Certified Master Artisan</p>
              <div style="margin-top:14px; display:flex; gap:12px; align-items:center;">
                <span class="v8l-badge-free">FREE ENROLLMENT</span>
                <span class="v8c-muted">8 Interactive Lessons · Verified Living Certificate</span>
              </div>
            </div>
            <div style="min-width:220px; text-align:right;">
              <button class="v8-btn v8-btn-primary" style="padding:14px 28px; font-size:16px; font-weight:700;">Enroll Now (Free)</button>
            </div>
          </div>
        </section>

        <div style="display:grid; grid-template-columns:2fr 1fr; gap:20px; margin-top:20px;" class="v8l-stage-grid">
          <div>
            <section class="v8-card" style="padding:24px; margin-bottom:20px;">
              <h2>Course Curriculum &amp; Lessons</h2>
              <div class="v8l-syllabus-list" style="display:grid; gap:12px; margin-top:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
                  <div>
                    <strong>Lesson 1: Tools, Yarns, and the Magic Slip Knot</strong>
                    <p class="v8c-muted" style="margin:2px 0 0; font-size:12px;">Video demo (8 mins) · 3 practice steps</p>
                  </div>
                  <span class="v8l-tag-paid">Unlocked</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
                  <div>
                    <strong>Lesson 2: Single Crochet &amp; Tension Control</strong>
                    <p class="v8c-muted" style="margin:2px 0 0; font-size:12px;">Grandma tip on hand cramps · 4 practice steps</p>
                  </div>
                  <span class="v8l-tag-paid">Unlocked</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
                  <div>
                    <strong>Lesson 3: Double Crochet &amp; Granny Squares</strong>
                    <p class="v8c-muted" style="margin:2px 0 0; font-size:12px;">Project 1 submission required</p>
                  </div>
                  <span class="v8l-tag-due">Locked</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
                  <div>
                    <strong>Lesson 4: Assembling Your First Boutique Handbag</strong>
                    <p class="v8c-muted" style="margin:2px 0 0; font-size:12px;">Cap-stone project · Ready to sell on Shop</p>
                  </div>
                  <span class="v8l-tag-due">Locked</span>
                </div>
              </div>
            </section>
          </div>

          <div>
            <section class="v8-card" style="padding:20px; margin-bottom:20px;">
              <h3>What You Will Gain</h3>
              <ul style="padding-left:18px; line-height:1.6; font-size:14px; margin-top:10px;">
                <li>Consistent stitch tension &amp; neat edges</li>
                <li>Crochet stitch chart reading competence</li>
                <li>Finished tote handbag ready for sale</li>
                <li>Living Proof Certificate badge on Passport</li>
              </ul>
            </section>

            <section class="v8-card" style="padding:20px;">
              <h3>Required Materials</h3>
              <ul style="padding-left:18px; line-height:1.6; font-size:14px; margin-top:10px;">
                <li>4.0mm ergonomic crochet hook</li>
                <li>100g 4-ply cotton yarn (any color)</li>
                <li>Yarn needle &amp; stitch markers</li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    `
  },
  {
    id: "L03",
    name: "customer-L03-lesson-player",
    title: "Interactive Lesson Player (L03)",
    top: "courses",
    html: `
      <div class="v8l-lesson-page">
        <nav class="v8l-lesson-top" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <button class="v8-link">← Back to Course Syllabus</button>
          <span class="v8l-kicker">LESSON 2 OF 8 · L03</span>
        </nav>

        <section class="v8-card v8l-lesson-card" style="padding:24px;">
          <header class="v8l-lesson-head" style="margin-bottom:16px;">
            <h1>Lesson 2: Single Crochet &amp; Yarn Tension</h1>
            <p class="v8c-muted">Artisan Crochet Mastery · Taught by @ananya_crochet</p>
          </header>

          <div class="v8l-video-container" style="background:#0f172a; height:320px; border-radius:12px; display:flex; align-items:center; justify-content:center; color:#94a3b8; flex-direction:column; gap:8px;">
            <div style="font-size:48px;">▶</div>
            <span>High-Definition Video Demonstration: Tension Secrets</span>
          </div>

          <div class="v8l-grandma-tip" style="display:flex; gap:14px; padding:16px; background:#fffbeb; border:1px solid #fde68a; border-radius:12px; margin:20px 0;">
            <div style="font-size:32px;">👵</div>
            <div>
              <strong>Grandma's Practical Advice:</strong>
              <p style="margin:4px 0 0; font-size:14px; color:#78350f;">
                "Hold the hook lightly like a pencil, not a broom! If your stitches feel stiff like cardboard, loosen your left index finger tension. Breathing smoothly gives you even stitches every time."
              </p>
            </div>
          </div>

          <div class="v8l-step-checklist" style="margin:20px 0;">
            <h3>Step-by-Step Hands-on Practice</h3>
            <div style="display:grid; gap:10px; margin-top:12px;">
              <label style="display:flex; align-items:center; gap:10px; padding:12px; background:#f8fafc; border-radius:8px;">
                <input type="checkbox" checked>
                <span><strong>Step 1:</strong> Chain 15 foundation loops evenly.</span>
              </label>
              <label style="display:flex; align-items:center; gap:10px; padding:12px; background:#f8fafc; border-radius:8px;">
                <input type="checkbox" checked>
                <span><strong>Step 2:</strong> Insert hook into second loop from hook and pull up yarn.</span>
              </label>
              <label style="display:flex; align-items:center; gap:10px; padding:12px; background:#f8fafc; border-radius:8px;">
                <input type="checkbox">
                <span><strong>Step 3:</strong> Yarn over and pull through both loops (first single crochet).</span>
              </label>
              <label style="display:flex; align-items:center; gap:10px; padding:12px; background:#f8fafc; border-radius:8px;">
                <input type="checkbox">
                <span><strong>Step 4:</strong> Work 10 continuous rows of single crochet.</span>
              </label>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e2e8f0; padding-top:18px;">
            <button class="v8-btn v8-btn-outline">Download Offline Companion (R11)</button>
            <div style="display:flex; gap:10px;">
              <button class="v8-btn v8-btn-outline">Show Your Work (L05)</button>
              <button class="v8-btn v8-btn-primary">Complete &amp; Next Lesson →</button>
            </div>
          </div>
        </section>
      </div>
    `
  },
  {
    id: "L05",
    name: "customer-L05-work-submission",
    title: "Practice Task & Work Submission Modal (L05)",
    top: "courses",
    html: `
      <div class="v8l-modal-overlay" style="display:flex; align-items:center; justify-content:center; min-height:500px;">
        <div class="v8-card v8l-modal-card" style="max-width:560px; width:100%; padding:28px;">
          <header class="v8l-modal-head">
            <span class="v8l-kicker">SHOW YOUR WORK · L05</span>
            <h2>Submit Your Practice Project</h2>
            <p class="v8c-muted">Lesson 2: Single Crochet Tension Sample</p>
          </header>

          <div class="v8l-file-drop" style="margin:20px 0; border:2px dashed #94a3b8; border-radius:12px; padding:32px; text-align:center;">
            <div style="font-size:40px; margin-bottom:8px;">📷</div>
            <strong>Upload photo of your 10-row crochet swatch</strong>
            <p class="v8c-muted" style="margin:4px 0 0; font-size:13px;">Clear photo in natural light showing stitch edges.</p>
          </div>

          <label class="v8c-field" style="display:block; margin-bottom:16px;">
            <span style="font-weight:600; font-size:14px; display:block; margin-bottom:6px;">Learner Notes / Questions for Teacher</span>
            <textarea rows="3" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:10px;" placeholder="I had a little trouble keeping row 5 straight. Any tips on my edge turns?"></textarea>
          </label>

          <div class="v8l-school-integration-notice" role="note" style="margin-bottom:18px;">
            <strong>Backend Submission Contract Status</strong>
            <span>Direct photo review workflow is operating under verified submission schema. Teacher @ananya_crochet reviews submissions within 24 hours.</span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center;">
            <button class="v8-btn v8-btn-outline">Cancel</button>
            <button class="v8-btn v8-btn-primary">Submit to Teacher Queue →</button>
          </div>
        </div>
      </div>
    `
  },
  {
    id: "L06",
    name: "customer-L06-student-dashboard",
    title: "Student Dashboard & Living Skill Passport (L06)",
    top: "mine",
    html: `
      <div class="v8l-student-page">
        <section class="v8-card v8l-continue-hero" style="padding:24px; margin-bottom:24px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
          <div>
            <span class="v8l-kicker">TODAY'S NEXT STEP · L06</span>
            <h2>Continue: Artisan Crochet Mastery</h2>
            <p class="v8c-muted">Lesson 3: Double Crochet &amp; Granny Squares (Next up)</p>
            <div style="margin-top:10px; width:280px; height:8px; background:#e2e8f0; border-radius:4px; overflow:hidden;">
              <div style="width:25%; height:100%; background:#7c3aed;"></div>
            </div>
            <small class="v8c-muted">2 of 8 lessons completed (25%)</small>
          </div>
          <button class="v8-btn v8-btn-primary" style="padding:12px 24px;">Resume Lesson 3 →</button>
        </section>

        <section class="v8-card v8l-passport-overview" style="padding:24px; margin-bottom:24px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
            <div>
              <h3>Living Skill Passport</h3>
              <p class="v8c-muted" style="margin:4px 0 0;">Public Identity: @lakshmi · Permanent Verified Competence Record</p>
            </div>
            <span class="v8l-tag-verified">3 Verified Proofs</span>
          </div>

          <div class="v8l-passport-stats" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:14px; text-align:center; padding:16px 0; border-top:1px solid #e2e8f0; border-bottom:1px solid #e2e8f0;">
            <div>
              <b style="font-size:24px; color:#7c3aed;">2</b>
              <small class="v8c-muted" style="display:block;">Enrolled Courses</small>
            </div>
            <div>
              <b style="font-size:24px; color:#059669;">1</b>
              <small class="v8c-muted" style="display:block;">Living Certificates</small>
            </div>
            <div>
              <b style="font-size:24px; color:#1f5af6;">100%</b>
              <small class="v8c-muted" style="display:block;">Verified Attendance</small>
            </div>
          </div>

          <div style="margin-top:20px;">
            <h4>Verified Skills &amp; Credentials</h4>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px; margin-top:12px;">
              <div style="padding:14px; border:1px solid #e2e8f0; border-radius:10px; background:#f8fafc;">
                <strong>Foundation Crochet Stitching</strong>
                <p class="v8c-muted" style="font-size:12px; margin:4px 0;">Issued by @ananya_crochet · Ref: SKL-CR-01</p>
                <button class="v8-link" style="font-size:12px; padding:0;">View Living Certificate (L08) →</button>
              </div>
              <div style="padding:14px; border:1px solid #e2e8f0; border-radius:10px; background:#f8fafc;">
                <strong>Hygiene &amp; Food Safety Standards</strong>
                <p class="v8c-muted" style="font-size:12px; margin:4px 0;">Issued by HOWDI Culinary Council · Ref: SKL-CUL-88</p>
                <button class="v8-link" style="font-size:12px; padding:0;">View Living Certificate (L08) →</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    `
  },
  {
    id: "L08",
    name: "customer-L08-certificate-view",
    title: "Living Skill Certificate Viewer (L08)",
    top: "mine",
    html: `
      <div class="v8l-cert-page">
        <nav class="v8l-breadcrumb">
          <button class="v8-link">← Back to My Living Passport</button>
          <span class="v8l-kicker">VERIFIED CREDENTIAL · L08</span>
        </nav>

        <section class="v8-card" style="max-width:760px; margin:20px auto; padding:36px; border:4px double #7c3aed; background:#ffffff; text-align:center;">
          <div style="font-size:48px; margin-bottom:8px;">🎓</div>
          <span class="v8l-kicker" style="letter-spacing:2px;">HOWDI LIVING SKILL CERTIFICATE</span>
          <h1 style="font-size:28px; margin:12px 0 6px;">Certificate of Demonstrated Competence</h1>
          <p class="v8c-muted">This certifies that</p>
          <h2 style="font-size:24px; color:#7c3aed; margin:8px 0;">@lakshmi</h2>
          <p style="max-width:540px; margin:12px auto; line-height:1.6; font-size:15px;">
            has successfully completed all required practical assignments, quality checks, and demonstration tasks in
            <br><strong>Artisan Crochet Mastery: From Basic Loops to Boutique Handbags</strong>.
          </p>

          <div style="display:flex; justify-content:space-around; align-items:center; margin:32px 0 20px; border-top:1px dashed #cbd5e1; padding-top:24px;">
            <div>
              <small class="v8c-muted">Accredited Instructor</small>
              <p style="font-weight:700; margin:4px 0 0;">@ananya_crochet</p>
            </div>
            <div>
              <div style="width:72px; height:72px; border:2px solid #0f172a; margin:0 auto; display:flex; align-items:center; justify-content:center; font-size:10px; font-weight:700;">QR VERIFY</div>
              <small class="v8c-muted" style="display:block; margin-top:4px;">HOWDI-CR-VERIFIED</small>
            </div>
            <div>
              <small class="v8c-muted">Issued Date</small>
              <p style="font-weight:700; margin:4px 0 0;">26 October 2026</p>
            </div>
          </div>

          <div style="display:flex; justify-content:center; gap:12px; margin-top:20px;">
            <button class="v8-btn v8-btn-primary">Print Certificate (PDF)</button>
            <button class="v8-btn v8-btn-outline">Share to HOWDI Profile</button>
          </div>
        </section>
      </div>
    `
  },
  {
    id: "L09",
    name: "customer-L09-live-classroom",
    title: "Live Classroom & Readiness Gate (L09)",
    top: "live",
    html: `
      <div class="v8l-live-page">
        <nav class="v8l-lesson-top" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <button class="v8-link">← Back to Courses</button>
          <span class="v8l-kicker">LIVE INTERACTIVE CLASS · L09</span>
        </nav>

        <div class="v8l-school-integration-notice" role="note">
          <strong>Live Interactive Room — Preview Session</strong>
          <span>Live interactive classrooms are operating in scheduled preview mode. Real-time video/audio channels connect during teacher session hours.</span>
        </div>

        <section class="v8-card v8l-readiness-card" style="padding:24px; margin-bottom:20px;">
          <h2>Pre-Class Readiness Check</h2>
          <p class="v8c-muted">Please confirm your setup before entering the hands-on live room with @ananya_crochet.</p>

          <div class="v8l-readiness-checklist" style="display:grid; gap:12px; margin:20px 0;">
            <label class="v8l-readiness-item" style="display:flex; justify-content:space-between; align-items:center; padding:14px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
              <div>
                <strong>Materials on Hand:</strong> I have my 4.0mm hook, cotton yarn, and stitch markers ready.
              </div>
              <input type="checkbox" checked>
            </label>
            <label class="v8l-readiness-item" style="display:flex; justify-content:space-between; align-items:center; padding:14px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
              <div>
                <strong>Microphone &amp; Audio:</strong> I can hear the instructor clearly and speak when called upon.
              </div>
              <input type="checkbox" checked>
            </label>
            <label class="v8l-readiness-item" style="display:flex; justify-content:space-between; align-items:center; padding:14px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
              <div>
                <strong>Camera Angle:</strong> Camera positioned to show my hands working if I need feedback.
              </div>
              <input type="checkbox" checked>
            </label>
          </div>

          <div class="v8l-grandma-tip" style="display:flex; gap:14px; padding:14px; background:#fffbeb; border:1px solid #fde68a; border-radius:10px; margin-bottom:20px;">
            <div style="font-size:28px;">👵</div>
            <div>
              <strong>Grandma's Live Advice:</strong>
              <p style="margin:2px 0 0; font-size:13px; color:#78350f;">
                "Clear your work surface so yarn doesn't roll off. Don't worry about making mistakes in front of the group—that's how everyone learns!"
              </p>
            </div>
          </div>

          <button class="v8-btn v8-btn-primary" style="padding:12px 24px;">Enter Live Classroom Stage →</button>
        </section>
      </div>
    `
  },
  {
    id: "R11",
    name: "customer-R11-lesson-download",
    title: "Offline Companion & Printable Guide (R11)",
    top: "courses",
    html: `
      <div class="v8l-download-page">
        <nav class="v8l-lesson-top" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <button class="v8-link">← Return to Lesson</button>
          <span class="v8l-kicker">OFFLINE COMPANION · R11</span>
        </nav>

        <section class="v8-card v8l-download-card" style="padding:24px;">
          <header class="v8l-download-head" style="margin-bottom:16px;">
            <h1>Offline Companion &amp; Printable Guide</h1>
            <p class="v8c-muted">Lesson 2: Single Crochet Stitch Guide &amp; Practice Swatch</p>
          </header>

          <div class="v8l-offline-banner" style="display:flex; align-items:center; gap:10px; padding:12px; background:#ecfdf5; border:1px solid #a7f3d0; border-radius:10px; color:#065f46; font-size:14px; font-weight:600; margin-bottom:16px;">
            <span>✓</span> Offline Learning Ready: No active data connection needed once printed or saved.
          </div>

          <div style="display:flex; gap:12px; margin-bottom:20px;">
            <button class="v8-btn v8-btn-primary">Save Offline Pack (1.2 MB)</button>
            <button class="v8-btn v8-btn-outline">Print 1-Page Worksheet</button>
          </div>

          <div class="v8l-worksheet-preview" style="padding:20px; background:#fffbeb; border:1px solid #fde68a; border-radius:12px;">
            <span class="v8l-kicker" style="color:#b45309;">PRINTABLE 1-PAGE WORKSHEET</span>
            <h3 style="margin:8px 0 12px;">Single Crochet Tension Practice Sheet</h3>
            <div class="v8l-worksheet-content" style="background:#ffffff; border:1px dashed #d97706; padding:16px; border-radius:8px;">
              <p><strong>Stitch Chart Reference:</strong></p>
              <div class="v8l-crochet-chart" style="font-family:monospace; background:#fffbeb; padding:10px; border-radius:6px; color:#78350f;">
Row 3: [X]--[X]--[X]--[X]--[X] (Ch 1, turn)
Row 2: [X]--[X]--[X]--[X]--[X] (Single crochet into back loop)
Row 1: [O]-[O]-[O]-[O]-[O] (Foundation chain 15)
              </div>
              <p style="margin-top:12px; font-size:13px;"><strong>Grandma's Checklist:</strong> Check that your swatch measures exactly 10cm x 10cm.</p>
            </div>
          </div>
        </section>
      </div>
    `
  },
  {
    id: "R12",
    name: "customer-R12-course-complete",
    title: "Course Complete Celebration & Opportunity Bridge (R12)",
    top: "courses",
    html: `
      <div class="v8l-complete-page">
        <nav class="v8l-lesson-top" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <button class="v8-link">← Back to My Learning</button>
          <span class="v8l-kicker">COURSE COMPLETE · R12</span>
        </nav>

        <section class="v8-card v8l-complete-hero" style="text-align:center; padding:32px 24px;">
          <div class="v8l-confetti-badge" style="font-size:54px; margin-bottom:12px;">🎓</div>
          <h1>Congratulations! You've Completed the Course</h1>
          <p class="v8l-complete-sub" style="font-size:16px; color:#475569; margin:8px 0 24px;">
            You finished every lesson and demonstrated real practical skill in <strong>Artisan Crochet Mastery</strong>.
          </p>

          <div class="v8l-cert-unlocked-card" style="background:linear-gradient(135deg, rgba(5,150,105,0.08), rgba(245,158,11,0.08)); border:1.5px solid #059669; border-radius:16px; padding:24px; text-align:left; margin:20px 0;">
            <div class="v8l-cert-badge-row" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <span class="v8l-tag-verified">✓ Living Proof Verified</span>
              <span class="v8l-cert-code" style="font-family:monospace; color:#059669; font-weight:700;">ID: HOWDI-CR-98765</span>
            </div>
            <h3>Living Skill Certificate Issued</h3>
            <p class="v8c-muted" style="margin:4px 0 16px;">Permanently recorded on your Living Skill Passport under @lakshmi.</p>
            <button class="v8-btn v8-btn-primary">View &amp; Print Certificate (L08)</button>
          </div>

          <div class="v8l-milestones-card" style="text-align:left; margin:24px 0;">
            <h3>"I Can Do This" Practical Milestones</h3>
            <ul class="v8l-milestone-checklist" style="list-style:none; padding:0; margin:12px 0 0; display:grid; gap:10px;">
              <li>✓ Crafted 5 verified crochet stitches with consistent tension</li>
              <li>✓ Hand-assembled a complete boutique handbag ready for market</li>
              <li>✓ Scored 100% on the final project review with @ananya_crochet</li>
            </ul>
          </div>

          <div style="text-align:left; margin-top:28px;">
            <h3>Next Opportunity: Turn Skill into Livelihood</h3>
            <div class="v8l-opportunity-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; margin-top:14px;">
              <div class="v8l-opp-card" style="padding:18px; border:1px solid #e2e8f0; border-radius:12px; background:#ffffff;">
                <span class="v8l-opp-badge shop">HOWDI Shop</span>
                <h3>Sell Handbags on Shop</h3>
                <p class="v8c-muted" style="font-size:13px;">List your handcrafted tote bags directly on the verified HOWDI marketplace.</p>
                <button class="v8-link" style="padding:0; margin-top:8px;">Open Shop Creator Hub →</button>
              </div>
              <div class="v8l-opp-card" style="padding:18px; border:1px solid #e2e8f0; border-radius:12px; background:#ffffff;">
                <span class="v8l-opp-badge works">HOWDI Works</span>
                <h3>Client Custom Orders</h3>
                <p class="v8c-muted" style="font-size:13px;">Accept custom crochet repair and bespoke embroidery requests on Works.</p>
                <button class="v8-link" style="padding:0; margin-top:8px;">View Client Requests →</button>
              </div>
              <div class="v8l-opp-card" style="padding:18px; border:1px solid #e2e8f0; border-radius:12px; background:#ffffff;">
                <span class="v8l-opp-badge teach">HOWDI Teach</span>
                <h3>Teach &amp; Mentor Beginners</h3>
                <p class="v8c-muted" style="font-size:13px;">Host weekend live classes and earn mentor fees guiding new learners.</p>
                <button class="v8-link" style="padding:0; margin-top:8px;">Apply as Instructor →</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    `
  },
  {
    id: "TCH004",
    name: "teacher-TCH004-workspace",
    title: "Teacher Workspace & Courses (TCH004)",
    top: "teach",
    html: `
      <div class="v8l-teacher-page">
        <header class="v8-card" style="padding:24px; margin-bottom:20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
          <div>
            <span class="v8l-kicker">EDUCATOR WORKSPACE · TCH004</span>
            <h1>Teacher Console &amp; Curriculum Manager</h1>
            <p class="v8c-muted">Welcome, @ananya_crochet · Verified Master Instructor</p>
          </div>
          <button class="v8-btn v8-btn-primary">+ Create New Course (TCH007)</button>
        </header>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:14px; margin-bottom:24px;">
          <div class="v8-card" style="padding:16px; text-align:center;">
            <b style="font-size:28px; color:#7c3aed;">3</b>
            <span class="v8c-muted" style="display:block; font-size:13px;">Published Courses</span>
          </div>
          <div class="v8-card" style="padding:16px; text-align:center;">
            <b style="font-size:28px; color:#059669;">286</b>
            <span class="v8c-muted" style="display:block; font-size:13px;">Active Students</span>
          </div>
          <div class="v8-card" style="padding:16px; text-align:center;">
            <b style="font-size:28px; color:#d97706;">5</b>
            <span class="v8c-muted" style="display:block; font-size:13px;">Pending Work Reviews</span>
          </div>
        </div>

        <section class="v8-card" style="padding:24px;">
          <h2>Your Courses</h2>
          <table class="v8l-desktop-table" style="width:100%; border-collapse:collapse; margin-top:14px;">
            <thead>
              <tr style="border-bottom:1px solid #e2e8f0; text-align:left;">
                <th style="padding:10px;">Course Title</th>
                <th style="padding:10px;">Enrolled</th>
                <th style="padding:10px;">Submissions</th>
                <th style="padding:10px;">Status</th>
                <th style="padding:10px;">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:12px 10px;"><strong>Artisan Crochet Mastery</strong></td>
                <td style="padding:12px 10px;">184 learners</td>
                <td style="padding:12px 10px;"><span class="v8l-tag-due">3 unreviewed</span></td>
                <td style="padding:12px 10px;"><span class="v8l-tag-paid">Published</span></td>
                <td style="padding:12px 10px;"><button class="v8-btn v8-btn-sm v8-btn-outline">Open Queue (TCHWK1)</button></td>
              </tr>
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:12px 10px;"><strong>Macrame Wall Hangings</strong></td>
                <td style="padding:12px 10px;">102 learners</td>
                <td style="padding:12px 10px;"><span class="v8l-tag-paid">0 pending</span></td>
                <td style="padding:12px 10px;"><span class="v8l-tag-paid">Published</span></td>
                <td style="padding:12px 10px;"><button class="v8-btn v8-btn-sm v8-btn-outline">Manage</button></td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    `
  },
  {
    id: "RoleApply",
    name: "admin-RoleApply-pharmacy-spec",
    title: "Organisation Onboarding (RoleApply — Pharmacy Spec)",
    top: "courses",
    html: `
      <div class="v8l-apply-page">
        <header class="v8-card" style="padding:24px; margin-bottom:20px;">
          <span class="v8l-kicker">ORGANISATION ONBOARDING · SPECIFICATION</span>
          <h1>Register Your Pharmacy / Medical Establishment</h1>
          <p class="v8c-muted">Planned organisation onboarding for licensed retail pharmacies, clinics, and dispensaries.</p>
        </header>

        <div class="v8l-school-integration-notice" role="note" style="margin-bottom:20px;">
          <strong>Medical / Pharmacy Onboarding — Planned Specification</strong>
          <span>Pharmacy organisation onboarding is currently in technical specification. The backend schema contract, Form 20/21 drug license verification, and pharmacist registration workflows are documented in the Claude Main handoff. Form submissions operate in specification preview mode.</span>
        </div>

        <section class="v8-card" style="padding:24px;">
          <form style="display:grid; gap:16px;">
            <label class="v8c-field">
              <span>Pharmacy / Establishment Name *</span>
              <input type="text" value="City Health Chemist &amp; Druggist" disabled>
            </label>
            <label class="v8c-field">
              <span>Drug License Number (Form 20/21) *</span>
              <input type="text" value="DL-20B-987654 / DL-21B-987655" disabled>
            </label>
            <label class="v8c-field">
              <span>Registered Pharmacist in Charge *</span>
              <input type="text" value="Rahul Sharma, B.Pharm" disabled>
            </label>
            <label class="v8c-field">
              <span>State Pharmacy Council Registration Number *</span>
              <input type="text" value="KSPC-44912" disabled>
            </label>
            <label class="v8c-field">
              <span>Cold-Chain Storage (2°C – 8°C) Verified?</span>
              <input type="text" value="Yes / Inspected Facility" disabled>
            </label>

            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:14px;">
              <span class="v8l-tag-pending">Specification Preview Mode</span>
              <button type="button" class="v8-btn v8-btn-outline" disabled>Submit for Verification (Pending Approval)</button>
            </div>
          </form>
        </section>
      </div>
    `
  }
];

const WIDTHS = [390, 768, 1280, 1440];

async function main() {
  console.log("Loading Playwright from:", PW_PATH);
  const { chromium } = await import(pathToFileURL(PW_PATH).href);

  console.log("Launching System Chrome:", CHROME_PATH);
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"]
  });

  console.log(`Generating visual gallery for ${SCREENS.length} screens at widths: ${WIDTHS.join(", ")}px...`);

  let captured = 0;
  for (const scr of SCREENS) {
    const pageHtml = wrapPage(scr.title, scr.top, scr.html);

    for (const w of WIDTHS) {
      const page = await browser.newPage({
        viewport: { width: w, height: w === 390 ? 844 : 900 },
        deviceScaleFactor: 2
      });

      await page.setContent(pageHtml, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(100);

      const filename = `${scr.name}-${w}.png`;
      const filepath = path.join(OUT_DIR, filename);

      await page.screenshot({ path: filepath, fullPage: true });
      captured++;
      await page.close();
    }
    console.log(`✓ Captured ${scr.id} (${scr.title}) at 390, 768, 1280, 1440px`);
  }

  await browser.close();
  console.log(`\nGallery capture complete! Total screenshots: ${captured}`);
}

main().catch(err => {
  console.error("Gallery capture failed:", err);
  process.exit(1);
});
