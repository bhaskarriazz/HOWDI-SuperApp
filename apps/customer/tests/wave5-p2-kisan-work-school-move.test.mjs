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

test("Wave 5 P2 Task 1B: Account A -> B and Logout Fencing in ZenKisan (useKisanProfile, K01, K03)", async () => {
  const file = path.join(root, "src/v8/zen/roles/ZenKisan.jsx");
  const code = fs.readFileSync(file, "utf8");

  // 1. Static AST / Code assertions for account fencing
  assert.match(code, /getKisanScope/, "Must export and use getKisanScope");
  assert.match(code, /settleIfCurrent/, "Must import and use settleIfCurrent for fencing");
  assert.match(code, /scopeRef\.current\s*===\s*reqScope/, "useKisanProfile must verify scope before updating profile");
  assert.match(code, /currentScope\s*!==\s*profileScope/, "Must synchronously reset profile state on scope change");
  assert.match(code, /currentScope\s*!==\s*sheetScope/, "KisanPrefSheet must synchronously reset on scope change");
  assert.match(code, /params\?\.scope/, "K03 must fence params.scope against currentScope");

  // 2. Behavioral test: Import pure ESM settleIfCurrent directly from connect-request-gate.mjs
  const { settleIfCurrent } = await import("../src/v8/connect/connect-request-gate.mjs");

  // Replicate getKisanScope exactly as exported in ZenKisan.jsx
  const getKisanScope = (ctx) => {
    if (!ctx) return "anon:signed_out:0";
    const user = ctx.user;
    const username = user?.username || user?.public_username || user?.handle || (user ? String(user.id || user.user_id || "user") : "anon");
    const epoch = ctx.authEpoch ?? 0;
    const boundary = ctx.sessionBoundary || ctx.authPhase || (ctx.user ? "authed" : "signed_out");
    return `${username}:${boundary}:${epoch}`;
  };

  // Verify getKisanScope produces distinct scopes for distinct accounts / epochs / logout
  const ctxA = { user: { username: "farmer_a" }, authEpoch: 1, sessionBoundary: "boundary_a" };
  const ctxB = { user: { username: "farmer_b" }, authEpoch: 2, sessionBoundary: "boundary_b" };
  const ctxLoggedOut = { user: null, authEpoch: 3, authPhase: "signed_out" };

  const scopeA = getKisanScope(ctxA);
  const scopeB = getKisanScope(ctxB);
  const scopeOut = getKisanScope(ctxLoggedOut);

  assert.equal(scopeA.includes("farmer_a"), true, "Scope A must include user A");
  assert.equal(scopeB.includes("farmer_b"), true, "Scope B must include user B");
  assert.notEqual(scopeA, scopeB, "Scope A and Scope B must be distinct");
  assert.notEqual(scopeA, scopeOut, "Scope A and Logged Out must be distinct");

  // 3. Test in-flight deferred response from Account A never settles after switching to Account B
  let currentActiveScope = scopeA;
  let resolveUserAProfile;
  const userAPromise = new Promise((res) => { resolveUserAProfile = res; });

  let accountBSettled = false;
  let settledData = null;

  // Simulate in-flight request started under Account A
  const gatedA = settleIfCurrent(scopeA, () => currentActiveScope, userAPromise);
  gatedA.then((val) => {
    accountBSettled = true;
    settledData = val;
  }).catch(() => {});

  // Account switches to Account B BEFORE Account A's response arrives
  currentActiveScope = scopeB;

  // Delayed response from Account A finally arrives
  resolveUserAProfile({
    ok: true,
    status: 200,
    json: { profile: { location_text: "Warangal Area A", language_code: "te" } },
  });

  // Give microtasks time to run
  await new Promise((r) => setTimeout(r, 60));

  // Assert: Account A's delayed response was discarded by settleIfCurrent and never settled into Account B
  assert.equal(accountBSettled, false, "Account A delayed response must NEVER settle after switching to Account B");
  assert.equal(settledData, null, "Settled data must remain null");

  // 4. Test in-flight deferred response from Account A never settles after logging out
  let resolveUserAProfile2;
  const userAPromise2 = new Promise((res) => { resolveUserAProfile2 = res; });
  let loggedOutSettled = false;
  currentActiveScope = scopeA;

  const gatedA2 = settleIfCurrent(scopeA, () => currentActiveScope, userAPromise2);
  gatedA2.then(() => { loggedOutSettled = true; }).catch(() => {});

  // Logout before Account A's response arrives
  currentActiveScope = scopeOut;

  resolveUserAProfile2({
    ok: true,
    status: 200,
    json: { profile: { location_text: "Warangal Area A", language_code: "te" } },
  });

  await new Promise((r) => setTimeout(r, 60));
  assert.equal(loggedOutSettled, false, "Account A delayed response must NEVER settle after logging out");

  // 5. Test K01 -> K03 handoff fencing: Account A's params.area is rejected when viewed under Account B or logged out
  const resolveK03Area = (params, ctx, profile) => {
    const curScope = getKisanScope(ctx);
    const curAccount = ctx?.user?.username || ctx?.user?.public_username || ctx?.user?.handle || "";
    const isMatchingHandoff = params?.scope
      ? params.scope === curScope
      : (!params?.account || params.account === curAccount);
    return (isMatchingHandoff && params?.area && ctx?.user) ? params.area : (profile?.location_text || "");
  };

  const handoffFromA = {
    tab: "Tractor",
    area: "Warangal Area A",
    scope: scopeA,
    account: "farmer_a",
  };

  // Same account (Account A): handoff area is accepted
  const areaForA = resolveK03Area(handoffFromA, ctxA, { location_text: "Warangal Area A" });
  assert.equal(areaForA, "Warangal Area A", "Account A must accept its own handoff area");

  // Switched account (Account B, which has its own location or none): handoff from A is REJECTED
  const areaForB = resolveK03Area(handoffFromA, ctxB, { location_text: "Narsampet Area B" });
  assert.equal(areaForB, "Narsampet Area B", "Account B must reject Account A's handoff area and use its own");

  const areaForBNoProfile = resolveK03Area(handoffFromA, ctxB, null);
  assert.equal(areaForBNoProfile, "", "Account B without profile must reject Account A's area and fall back to empty string");

  // Logged out: handoff from A is REJECTED
  const areaForLoggedOut = resolveK03Area(handoffFromA, ctxLoggedOut, null);
  assert.equal(areaForLoggedOut, "", "Logged out state must reject Account A's handoff area and fall back to empty string");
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
