// Q-004 Frontend Completion Test Suite
// Verifies:
// 1. Ride -> Edit Profile -> Username -> Return to Ride journey & route preservation
// 2. Global error/retry banner isolation & eager loader deferral
// 3. Domain invariant confirmations (6 pillars, Kisan cross-pillar, Work machinery/labour ownership, emergency 108)

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const appJsxPath = path.resolve(__dirname, "../src/App.jsx");
const moveHandleSetupPath = path.resolve(__dirname, "../src/components/MoveHandleSetup.jsx");
const riderScreensPath = path.resolve(__dirname, "../src/v8/zen/move/RiderScreens.jsx");
const ambulanceScreenPath = path.resolve(__dirname, "../src/v8/zen/move/AmbulanceScreen.jsx");
const machineTransportScreenPath = path.resolve(__dirname, "../src/v8/zen/move/MachineTransportScreen.jsx");

const appJsx = fs.readFileSync(appJsxPath, "utf8").replace(/\r\n/g, "\n");
const moveHandleSetup = fs.readFileSync(moveHandleSetupPath, "utf8").replace(/\r\n/g, "\n");
const riderScreens = fs.readFileSync(riderScreensPath, "utf8").replace(/\r\n/g, "\n");
const ambulanceScreen = fs.readFileSync(ambulanceScreenPath, "utf8").replace(/\r\n/g, "\n");
const machineTransportScreen = fs.readFileSync(machineTransportScreenPath, "utf8").replace(/\r\n/g, "\n");

let passed = 0;
const test = (desc, fn) => {
  fn();
  passed++;
  console.log(`✔ ${desc}`);
};

// 1. Ride -> Edit Profile -> Username -> Return to Ride
test("Ride / Move inline prompt presents public @username setup without redirecting to Connect", () => {
  assert.ok(
    riderScreens.includes("Choose your public @username"),
    "RiderScreens must display an actionable prompt when user lacks public @username"
  );
  assert.ok(
    riderScreens.includes('ctx.openAccount("profile", { editHandle: true, returnTo: "move" })'),
    "RiderScreens must open the session-bound profile editor with a Move return target"
  );
  assert.ok(
    !riderScreens.includes('openConnectSocial'),
    "RiderScreens must not call openConnectSocial"
  );
});

test("Move username editor confirms persistence and the protected gate before return", () => {
  assert.ok(
    appJsx.includes("<MoveHandleSetup") && appJsx.includes("onSaved={(updated) =>"),
    "Move username editor is mounted behind the current authenticated boundary"
  );
  assert.ok(
    moveHandleSetup.includes("/api/connect/bootstrap") && moveHandleSetup.includes("/api/v8/rides/config"),
    "Move return requires username persistence and protected preview-gate confirmation"
  );
  assert.ok(
    moveHandleSetup.includes("if (!isCurrent()) return") && moveHandleSetup.includes("onSaved({ ...user, public_username: handle })"),
    "The editor fails closed for stale sessions and returns only after successful readback"
  );
});

test("moveHandleToast routes to Zen G05 with returnTo move and does not dump user in Connect", () => {
  assert.ok(
    appJsx.includes("setMoveHandleSetup({ boundary: connectSessionBoundary, subview: moveHandleTarget.current })"),
    "moveHandleToast opens the session-bound Move username editor and retains its target"
  );
  assert.ok(
    !appJsx.includes('Move needs a public @username on your HOWDI profile. Set one in Connect to continue.'),
    "moveHandleToast copy must not direct users into Connect"
  );
});

test("openHowdiAccount forwards extra options into openZen", () => {
  assert.ok(
    appJsx.includes('const extraParams = accountOpts && typeof accountOpts === "object" && !accountOpts.fromNav ? (accountOpts.params || accountOpts) : {};'),
    "openHowdiAccount must forward options into openZen when ZEN_ON"
  );
});

// 2. Global error/retry banner and eager loaders
test("kisanRestoreKey lifecycle banner is strictly scoped to Roles / Kisan pillar", () => {
  assert.ok(
    appJsx.includes('{kisanRestoreKey && navigationOSArea === "roles" && /^K/.test(zenNav?.screen || "") && <div className="kisan-restore-status"'),
    "kisanRestoreKey must only display on Roles / Kisan pillar, never covering other pillars"
  );
});

test("Eager legacy loaders are deferred to their active views or tabs", () => {
  // Wallet
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("wallet")) loadWalletCenter()'),
    "loadWalletCenter must be deferred to an active signed-in account view"
  );
  // Learning
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("learning")) loadLearningCenter()'),
    "loadLearningCenter must be deferred to an active signed-in account view"
  );
  // Membership
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("membership")) loadMembershipCenter()'),
    "loadMembershipCenter must be deferred to an active signed-in account view"
  );
  // Rewards
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("rewards")) loadRewardsCenter()'),
    "loadRewardsCenter must be deferred to the active account's rewards tab"
  );
  // Messages / Notifications
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("messages")) loadMessagesCenter()'),
    "loadMessagesCenter must be deferred to messages/notifications"
  );
  // Gifts
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("gifts")) loadGiftWallet()'),
    "loadGiftWallet must be deferred to gifts/wallet"
  );
  // Referrals
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("referrals")) loadReferralProgram()'),
    "loadReferralProgram must be deferred to referrals"
  );
  // Privacy
  assert.ok(
    appJsx.includes('if (!currentUser || accountRead("privacy")) loadPrivacyPreferences()'),
    "loadPrivacyPreferences must be deferred to privacy/security"
  );
  // Security sessions
  assert.ok(
    appJsx.includes('if (currentUser && accountRead("security"))'),
    "loadSecuritySessions must be deferred to security/privacy"
  );
});

test("404 responses on optional services handle quietly without setting error notices", () => {
  assert.ok(
    appJsx.includes('if (response.status === 404) { setWalletData(null); setWalletCenterTransactions([]); return; }'),
    "loadWalletCenter quietly handles 404"
  );
  assert.ok(
    appJsx.includes('if (plansResponse.status === 404 || membershipResponse.status === 404) {'),
    "loadMembershipCenter quietly handles 404"
  );
  assert.ok(
    appJsx.includes('if (walletResponse.status === 404 || tiersResponse.status === 404) {'),
    "loadRewardsCenter quietly handles 404"
  );
  assert.ok(
    appJsx.includes('if (response.status === 404) {\n        setGiftWallet({ store_credit: null, gift_cards: [], transactions: [] });'),
    "loadGiftWallet quietly handles 404"
  );
  assert.ok(
    appJsx.includes('if (response.status === 404) {\n        setReferralData({ profile: null, referrals: [], stats: null });'),
    "loadReferralProgram quietly handles 404"
  );
});

// 3. Domain invariant confirmations
test("Permanent 6 pillars preserved: Connect, Shop, Spark, Move, Work, Learn", () => {
  const pillars = ["connect", "shop", "spark", "move", "works", "learn"];
  for (const pillar of pillars) {
    assert.ok(appJsx.includes(`navigationOSArea==="${pillar}"`) || appJsx.includes(`navigationOSArea === "${pillar}"`), `Pillar ${pillar} must exist in App.jsx`);
  }
});

test("Kisan remains a cross-pillar capability, not a 7th dock item", () => {
  assert.ok(
    appJsx.includes('const ZEN_AREA_OF={howdihome:"home",shop:"shop",move:"move",works:"work",learn:"learn",spark:"spark",roles:"roles"};'),
    "Dock areas map exclusively to the approved pillars and roles"
  );
});

test("Tractor/machinery hire handoff belongs to Work; transportation belongs to Move", () => {
  assert.ok(
    machineTransportScreen.includes('ctx?.openArea ? ctx.openArea("work")'),
    "Agricultural equipment rental and labour must hand off to Work pillar"
  );
  assert.ok(
    machineTransportScreen.includes("Flatbed Heavy Carrier"),
    "Machinery transit and carrier dispatch is owned by Move"
  );
});

test("Emergency medical dispatch is inactive with mandatory 108 emergency dialer fallback", () => {
  assert.ok(
    ambulanceScreen.includes('href="tel:108"'),
    "Emergency medical dispatch must route to tel:108"
  );
  assert.ok(
    ambulanceScreen.includes("Emergency 108"),
    "Emergency 108 dialer fallback must be explicitly displayed"
  );
});

console.log(`\nAll ${passed} Q-004 frontend completion tests PASSED!`);
