import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");

test("Wave 5 P2 Task 1: Kisan Crop Preference Onboarding Sheet (AGR-001 in ZenKisan.jsx)", () => {
  const file = path.join(root, "src/v8/zen/roles/ZenKisan.jsx");
  const code = fs.readFileSync(file, "utf8");

  // Verify KisanPrefSheet exists and is exported
  assert.match(code, /export function KisanPrefSheet/, "KisanPrefSheet must be exported");

  // Verify wired to PUT /api/kisan/profile
  assert.match(code, /\/api\/kisan\/profile/, "Must call /api/kisan/profile");
  assert.match(code, /method:\s*["']PUT["']/, "Must use PUT method for saving profile");
  assert.match(code, /location_text/, "Must pass location_text to profile PUT");
  assert.match(code, /language_code/, "Must pass language_code to profile PUT");

  // Verify location text max 120 constraint matching backend
  assert.match(code, /maxLength=\{120\}/, "Must enforce maxLength 120 on location input");

  // Verify primary crops selection from MANDI staples
  assert.match(code, /Object\.keys\(MANDI\)\.map/, "Must render crops from MANDI staples");

  // Verify K01 includes Farm & Crop Setup entry point
  assert.match(code, /FARM & CROP SETUP/, "K01 must contain FARM & CROP SETUP section");
  assert.match(code, /KisanPrefSheet/, "K01 must render KisanPrefSheet");

  // Verify area handoff to K03 remains wired
  assert.match(code, /area:\s*area\s*\|\|\s*profile\?\.location_text/, "K01 must pass area to K03");
});

test("Wave 5 P2 Task 2: Work Job Description Checklist & Presets in W02 (ZenWorkBook.jsx)", () => {
  const file = path.join(root, "src/v8/zen/work/ZenWorkBook.jsx");
  const code = fs.readFileSync(file, "utf8");

  // Verify WORK_TASK_PRESETS exported
  assert.match(code, /export const WORK_TASK_PRESETS/, "WORK_TASK_PRESETS must be exported");
  assert.match(code, /"Plumber":/, "WORK_TASK_PRESETS must include Plumber");
  assert.match(code, /"Electrician":/, "WORK_TASK_PRESETS must include Electrician");
  assert.match(code, /"Farm labour":/, "WORK_TASK_PRESETS must include Farm labour");
  assert.match(code, /"Tractor & machinery":/, "WORK_TASK_PRESETS must include Tractor & machinery");

  // Verify W02 renders quick presets
  assert.match(code, /QUICK PRESETS ·/, "W02 must display quick presets header");
  assert.match(code, /togglePreset/, "W02 must have togglePreset function");
  assert.match(code, /setSummary/, "Preset toggle must update summary state");

  // Verify summary max length 600 respected
  assert.match(code, /slice\(0,\s*600\)/, "Preset toggle must enforce 600 char limit");

  // Verify area prefill and dirty guard preserved
  assert.match(code, /const initialArea = params\.area/, "W02 must consume params.area");
  assert.match(code, /useDirtyGuard/, "W02 must preserve useDirtyGuard");
});

test("Wave 5 P2 Task 3: School Admissions Status & Class Filter in CA05 (SchoolScreens.jsx)", () => {
  const file = path.join(root, "src/v8/zen/learn/SchoolScreens.jsx");
  const code = fs.readFileSync(file, "utf8");

  // Verify STATUS_FILTERS defined
  assert.match(code, /STATUS_FILTERS\s*=/, "STATUS_FILTERS must be defined");
  assert.match(code, /"submitted"/, "STATUS_FILTERS must include submitted");
  assert.match(code, /"under_review"/, "STATUS_FILTERS must include under_review");
  assert.match(code, /"enrolled"/, "STATUS_FILTERS must include enrolled");

  // Verify api.admissions call passes state filter
  assert.match(code, /api\.admissions\(\{\s*state:\s*stateFilter\s*\|\|\s*undefined\s*\}\)/, "Must query admissions with state filter");

  // Verify UI has status and class filter controls
  assert.match(code, /STATUS FILTER/, "Admissions UI must render STATUS FILTER");
  assert.match(code, /CLASS FILTER/, "Admissions UI must render CLASS FILTER when classes exist");

  // Verify Record Application modal preserved
  assert.match(code, /Record Application/, "Must preserve Record Application button");
  assert.match(code, /AdmissionSheet/, "Must preserve AdmissionSheet");
  assert.match(code, /MONEY_DISABLED=true/, "Must preserve MONEY_DISABLED=true note");
});

test("Wave 5 P2 Task 4: Move Driver Star Rating Audit in TripScreens.jsx & Backend", () => {
  const tripFile = path.join(root, "src/v8/zen/move/TripScreens.jsx");
  const tripCode = fs.readFileSync(tripFile, "utf8");

  // Verify M05 contains 1-5 star driver rating
  assert.match(tripCode, /export function M05/, "M05 Trip complete must exist");
  assert.match(tripCode, /role="radiogroup"\s*aria-label="Rating"/, "M05 must have star rating radiogroup");
  assert.match(tripCode, /\[1,\s*2,\s*3,\s*4,\s*5\]\.map/, "M05 must render 5 rating stars");

  // Verify wired to rating API
  assert.match(tripCode, /act\(`\/\$\{r\.code\}\/rating`,\s*\{\s*stars\s*\}\)/, "M05 must call /{code}/rating API");

  // Verify structured feedback chips in M05
  assert.match(tripCode, /Safe driving/, "Must include Safe driving tag");
  assert.match(tripCode, /On time/, "Must include On time tag");

  // Verify tips aren't charged (MONEY_DISABLED=true semantic)
  assert.match(tripCode, /Preview — tips aren’t live yet; nothing is charged/, "Tips must be non-money preview only");
});

test("Wave 5 P2 Invariants & Holds Preservation", () => {
  // 1. Verify 4-digit OTP is preserved
  const otpFile = path.join(root, "src/v8/zen/ZenLogin.jsx");
  if (fs.existsSync(otpFile)) {
    const otpCode = fs.readFileSync(otpFile, "utf8");
    assert.match(otpCode, /CODE_LENGTH:\s*4/, "Must preserve 4-digit OTP");
  }

  // 2. Verify emergency 108 ambulance dialer is direct tel:108
  const ambFile = path.join(root, "src/v8/zen/move/AmbulanceScreen.jsx");
  if (fs.existsSync(ambFile)) {
    const ambCode = fs.readFileSync(ambFile, "utf8");
    assert.match(ambCode, /href=["']tel:108["']/, "Must preserve direct tel:108 emergency dialer");
  }

  // 3. Verify unmounted state of Workspace Launcher and Orientation in App.jsx
  const appFile = path.join(root, "src/App.jsx");
  const appCode = fs.readFileSync(appFile, "utf8");
  assert.doesNotMatch(appCode, /<WorkspaceLauncher\s*\/>/, "WorkspaceLauncher must remain unmounted in App.jsx");
  assert.doesNotMatch(appCode, /<OrientationGuide\s*\/>/, "OrientationGuide must remain unmounted in App.jsx");
});
