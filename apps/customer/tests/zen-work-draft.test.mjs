// WRK-DRAFT-001 / Work R4 draft store (policy-enforced):
// sessionStorage only, 30-minute expiry, per-worker, allow-listed fields only,
// account-isolated scoping, shared-device draft protection, and legacy v1 purge.
// node --test apps/customer/tests/zen-work-draft.test.mjs

import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
  get length() { return mem.size; },
  key: (i) => Array.from(mem.keys())[i] || null,
};

const {
  saveDraft,
  loadDraft,
  clearDraft,
  purgeLegacy,
  purgeAllWorkDrafts,
  normalizeScope,
  getDraftKey,
  DRAFT_KEY_PREFIX,
  DRAFT_KEY,
  DRAFT_TTL_MS,
  DRAFT_FIELDS,
} = await import("../src/v8/zen/work/bookDraft.mjs");

const LEGACY_V1_KEY = "howdi.work.bookdraft.v1";

// Private values that must never be persisted or restored (founder policy 2026-11-08).
const PRIVATE_FIELDS = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = {
  service: "Plumber",
  slot: "Tomorrow 10:00",
  area: "Koramangala",
  address: "12 Lane",
  landmark: "Near temple",
  pincode: "560034",
  summary: "tap leaking",
  problem: "tap leaking",
  lat: 12.9352,
  lng: 77.6245,
  accuracyM: 40,
  key: "SECRET",
  token: "x",
};

test("save/load round trip for the same worker only; restores service, slot and general area", () => {
  clearDraft();
  assert.ok(saveDraft("HW-1", FULL, 1000));
  const d = loadDraft("HW-1", 2000);
  assert.equal(d.service, "Plumber");
  assert.equal(d.slot, "Tomorrow 10:00");
  assert.equal(d.area, "Koramangala");
  assert.equal(d.address, undefined);
  assert.equal(d.summary, undefined);
  assert.equal(d.key, undefined);
  assert.equal(d.token, undefined);
  assert.equal(loadDraft("HW-2", 2000), null);
  assert.equal(loadDraft(undefined, 2000).ref, "HW-1");
});

test("restored draft has exactly the allow-listed keys and stored JSON holds no private value", () => {
  clearDraft();
  saveDraft("HW-1", FULL, 1000);
  const d = loadDraft("HW-1", 1500);
  assert.deepEqual(Object.keys(d).sort(), ["account", "area", "ref", "service", "slot", "ts"]);
  assert.deepEqual([...DRAFT_FIELDS], ["service", "slot", "area"]);
  const stored = mem.get(getDraftKey("guest"));
  for (const p of PRIVATE_FIELDS) {
    assert.equal(stored.includes(`"${p}"`), false, `stored draft must not contain field ${p}`);
  }
  for (const v of ["12 Lane", "Near temple", "560034", "tap leaking", "12.9352", "77.6245", "SECRET"]) {
    assert.equal(stored.includes(v), false, `stored draft must not contain value ${v}`);
  }
});

test("expires after 30 minutes and is removed", () => {
  clearDraft();
  saveDraft("HW-1", { area: "a" }, 1000);
  assert.equal(loadDraft("HW-1", 1000 + DRAFT_TTL_MS + 1), null);
  assert.equal(mem.has(getDraftKey("guest")), false);
});

test("clear removes it; corrupt data is dropped", () => {
  saveDraft("HW-1", { area: "a" }, 5);
  clearDraft();
  assert.equal(loadDraft("HW-1", 6), null);
  mem.set(getDraftKey("guest"), "{bad");
  assert.equal(loadDraft("HW-1"), null);
  assert.equal(mem.has(getDraftKey("guest")), false);
});

test("long allow-listed values are capped at 600 characters; long private values are not stored", () => {
  clearDraft();
  saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, 1);
  const d = loadDraft("HW-1", 2);
  assert.equal(d.area.length, 600);
  assert.equal(d.address, undefined);
  assert.equal(mem.get(getDraftKey("guest")).includes("y".repeat(20)), false);
});

test("legacy v1 draft (may hold a private address) is purged on load, save and clear", () => {
  clearDraft();
  mem.set(LEGACY_V1_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", 1500), null);
  assert.equal(mem.has(LEGACY_V1_KEY), false);

  mem.set(LEGACY_V1_KEY, "{}");
  assert.ok(saveDraft("HW-1", FULL, 1500));
  assert.equal(mem.has(LEGACY_V1_KEY), false);

  mem.set(LEGACY_V1_KEY, "{}");
  clearDraft();
  assert.equal(mem.has(LEGACY_V1_KEY), false);
});

// Work R4 Explicit Protection Tests
test("Work R4: account-isolated draft persistence binds draft to user identity", () => {
  purgeAllWorkDrafts();
  assert.ok(saveDraft("HW-1", { service: "Plumber", area: "Khammam" }, "usr_alpha", 1000));
  
  // User Alpha can read own draft
  const dAlpha = loadDraft("HW-1", "usr_alpha", 1500);
  assert.ok(dAlpha);
  assert.equal(dAlpha.area, "Khammam");
  assert.equal(dAlpha.account, "account:usr_alpha");

  // User Beta cannot read User Alpha's draft
  const dBeta = loadDraft("HW-1", "usr_beta", 1500);
  assert.equal(dBeta, null, "User Beta must not read User Alpha's draft");

  // Guest cannot read User Alpha's draft
  const dGuest = loadDraft("HW-1", "guest", 1500);
  assert.equal(dGuest, null, "Guest must not read User Alpha's draft");
});

test("Work R4: safe guest-to-authenticated-user transition migrates and deletes guest draft", () => {
  purgeAllWorkDrafts();
  // Guest prepares draft
  assert.ok(saveDraft("HW-9", { service: "Electrician", slot: "10am", area: "Hanamkonda" }, "guest", 1000));
  assert.equal(mem.has(getDraftKey("guest")), true);

  // User Alpha signs in and loads draft
  const migrated = loadDraft("HW-9", "usr_alpha", 1500);
  assert.ok(migrated);
  assert.equal(migrated.service, "Electrician");
  assert.equal(migrated.area, "Hanamkonda");
  assert.equal(migrated.account, "account:usr_alpha");

  // Crucial check: guest draft key must be immediately purged
  assert.equal(mem.has(getDraftKey("guest")), false, "Guest draft must be purged after migrating to User Alpha");
  assert.equal(mem.has(DRAFT_KEY), false, "Guest legacy mirror must be purged after migrating to User Alpha");

  // User Beta signs in next: must not see the migrated guest draft
  const dBeta = loadDraft("HW-9", "usr_beta", 1600);
  assert.equal(dBeta, null, "User Beta must not see previous guest draft migrated to User Alpha");
});

test("Work R4: purgeAllWorkDrafts clears all user and guest drafts on sign-out", () => {
  purgeAllWorkDrafts();
  saveDraft("HW-1", { area: "Area1" }, "usr_alpha", 1000);
  saveDraft("HW-2", { area: "Area2" }, "usr_beta", 1000);
  saveDraft("HW-3", { area: "Area3" }, "guest", 1000);
  assert.ok(mem.size >= 3);

  // Sign out triggers purgeAllWorkDrafts
  purgeAllWorkDrafts();
  assert.equal(loadDraft("HW-1", "usr_alpha", 1500), null);
  assert.equal(loadDraft("HW-2", "usr_beta", 1500), null);
  assert.equal(loadDraft("HW-3", "guest", 1500), null);
  assert.equal(mem.has(DRAFT_KEY), false);
});

test("Work R4: post-logout detection purges all drafts on touch", () => {
  purgeAllWorkDrafts();
  saveDraft("HW-1", { area: "Area1" }, "usr_alpha", 1000);
  assert.ok(loadDraft("HW-1", "usr_alpha", 1200));

  // Simulate logout flag set by auth handler
  mem.set("howdiPostLogout", "1");

  // Any subsequent load or save must immediately purge and reject
  assert.equal(loadDraft("HW-1", "usr_alpha", 1300), null);
  assert.equal(mem.has(getDraftKey("usr_alpha")), false);
  assert.equal(mem.has(DRAFT_KEY), false);
});

// Work R4 Deterministic Negative Regression Tests
test("Work R4 Negative 1: Account A -> logout -> Account B strict address and draft isolation", () => {
  purgeAllWorkDrafts();
  saveDraft("HW-1", { service: "Plumber", area: "AreaA" }, "usr_alpha", 1000);
  assert.ok(loadDraft("HW-1", "usr_alpha", 1100));

  // Account switch or logout purges all drafts
  purgeAllWorkDrafts();

  // User B cannot read User A's draft
  assert.equal(loadDraft("HW-1", "usr_beta", 1200), null);
  assert.equal(mem.has(getDraftKey("usr_alpha")), false);
  assert.equal(mem.has(getDraftKey("usr_beta")), false);

  // Even if User A saves another draft without logout flag, User B is completely isolated
  saveDraft("HW-1", { service: "Plumber", area: "AreaA2" }, "usr_alpha", 1300);
  assert.equal(loadDraft("HW-1", "usr_beta", 1400), null);
  assert.equal(loadDraft("HW-1", "guest", 1400), null);
});

test("Work R4 Negative 2: Guest migration with injected private fields strictly sanitizes storage", () => {
  purgeAllWorkDrafts();
  // Manually construct a guest draft with malicious / injected private fields
  const injected = {
    ref: "HW-99",
    account: "guest",
    ts: 1000,
    service: "Electrician",
    slot: "Tomorrow 10am",
    area: "Hanamkonda",
    address: "Flat 4B, 12 Secret Lane",
    landmark: "Opposite Private Bank",
    pincode: "507001",
    problem: "Confidential leak",
    token: "bearer_stolen_token_xyz",
    key: "secret_idempotency_key",
    lat: 17.247,
    lng: 80.151,
  };
  mem.set(getDraftKey("guest"), JSON.stringify(injected));

  // User Alpha logs in and migrates the draft
  const migrated = loadDraft("HW-99", "usr_alpha", 1500);
  assert.ok(migrated);
  assert.equal(migrated.ref, "HW-99");
  assert.equal(migrated.account, "account:usr_alpha");
  assert.equal(migrated.service, "Electrician");
  assert.equal(migrated.area, "Hanamkonda");
  assert.equal(migrated.address, undefined);
  assert.equal(migrated.landmark, undefined);
  assert.equal(migrated.token, undefined);

  // Crucial check: verify the actual stored JSON in sessionStorage for User Alpha
  const storedJson = mem.get(getDraftKey("usr_alpha"));
  assert.ok(storedJson, "Migrated draft must be stored for usr_alpha");
  assert.equal(storedJson.includes("Flat 4B"), false, "Private address must never be written to storage");
  assert.equal(storedJson.includes("12 Secret Lane"), false);
  assert.equal(storedJson.includes("Opposite Private Bank"), false);
  assert.equal(storedJson.includes("507001"), false);
  assert.equal(storedJson.includes("bearer_stolen_token"), false);
  assert.equal(storedJson.includes("secret_idempotency_key"), false);
  assert.equal(storedJson.includes("Confidential leak"), false);

  const storedObj = JSON.parse(storedJson);
  assert.deepEqual(Object.keys(storedObj).sort(), ["account", "area", "ref", "service", "slot", "ts"]);
});

test("Work R4 Negative 3: Migration preserves original draft timestamp and does not extend 30-min TTL", () => {
  purgeAllWorkDrafts();
  const T0 = 10000;
  // Guest prepares draft at T0
  saveDraft("HW-1", { service: "Plumber", area: "Khammam" }, "guest", T0);

  // User logs in 25 minutes later: migration happens at T0 + 25m
  const T_MIGRATE = T0 + 25 * 60 * 1000;
  const migrated = loadDraft("HW-1", "usr_alpha", T_MIGRATE);
  assert.ok(migrated, "Draft must be migrated before expiry");
  assert.equal(migrated.ts, T0, "Migrated draft must retain original creation timestamp");

  // At 29 minutes after creation: still valid (1 minute remaining)
  const T_VALID = T0 + 29 * 60 * 1000;
  assert.ok(loadDraft("HW-1", "usr_alpha", T_VALID), "Draft should remain valid within original 30m window");

  // At 31 minutes after creation (which is only 6 minutes after migration!): MUST BE EXPIRED!
  const T_EXPIRED = T0 + 31 * 60 * 1000;
  assert.equal(loadDraft("HW-1", "usr_alpha", T_EXPIRED), null, "Draft must expire 30m from creation, NOT migration time");
  assert.equal(mem.has(getDraftKey("usr_alpha")), false, "Expired draft must be purged");

  // Also test: if guest draft is already expired at migration time, migration fails closed
  purgeAllWorkDrafts();
  saveDraft("HW-2", { service: "Plumber", area: "Khammam" }, "guest", 1000);
  const T_LATE = 1000 + 35 * 60 * 1000;
  assert.equal(loadDraft("HW-2", "usr_alpha", T_LATE), null, "Already-expired guest draft must never be migrated");
  assert.equal(mem.has(getDraftKey("guest")), false);
});

test("Work R4 Negative 4: Failed or interrupted migration cannot replay", () => {
  purgeAllWorkDrafts();
  // Guest draft prepared
  saveDraft("HW-1", { service: "Plumber", area: "Khammam" }, "guest", 1000);
  assert.ok(mem.has(getDraftKey("guest")));

  // Simulate a write failure (e.g. QuotaExceededError) when writing the migrated draft
  const origSetItem = globalThis.sessionStorage.setItem;
  let callCount = 0;
  globalThis.sessionStorage.setItem = (k, v) => {
    callCount++;
    if (k.includes("usr_alpha")) {
      throw new Error("QuotaExceededError: Storage quota exceeded");
    }
    return origSetItem(k, v);
  };

  try {
    // Migration fails closed: returns null
    const result = loadDraft("HW-1", "usr_alpha", 1500);
    assert.equal(result, null, "Migration must fail closed on write error");

    // The guest draft must have been removed so it cannot replay
    assert.equal(mem.has(getDraftKey("guest")), false, "Guest draft must not survive failed migration");
    assert.equal(mem.has(DRAFT_KEY), false);

    // Restore normal storage
    globalThis.sessionStorage.setItem = origSetItem;

    // Subsequent load call must NOT replay the failed guest draft
    const secondAttempt = loadDraft("HW-1", "usr_alpha", 1600);
    assert.equal(secondAttempt, null, "Failed migration must not replay on subsequent calls");
  } finally {
    globalThis.sessionStorage.setItem = origSetItem;
  }
});

test("Work R4 Negative 5: Alien or unverified legacy account data is never relabelled into another account", () => {
  purgeAllWorkDrafts();

  // Case A: Legacy draft belongs to another user (usr_victim)
  mem.set(DRAFT_KEY, JSON.stringify({
    ref: "HW-1",
    account: "account:usr_victim",
    service: "Plumber",
    ts: 1000,
  }));

  // Attacker signs in
  const attackerLoad = loadDraft("HW-1", "usr_attacker", 1500);
  assert.equal(attackerLoad, null, "Victim draft must not be adopted or relabelled to usr_attacker");
  assert.equal(mem.has(DRAFT_KEY), false, "Alien legacy draft must be purged");

  // Case B: Legacy draft has no account field (unverified legacy blob)
  mem.set(DRAFT_KEY, JSON.stringify({
    ref: "HW-1",
    service: "Plumber",
    ts: 1000,
  }));
  const unverifiedLoad = loadDraft("HW-1", "usr_attacker", 1500);
  assert.equal(unverifiedLoad, null, "Unverified legacy draft without guest scope must not be relabelled");
  assert.equal(mem.has(DRAFT_KEY), false);
});

test("Work R4 Negative 6: Storage denial (SecurityError / QuotaExceededError) fails closed safely", () => {
  const origStorage = globalThis.sessionStorage;
  const throwingStorage = {
    getItem: () => { throw new Error("SecurityError: Access is denied"); },
    setItem: () => { throw new Error("SecurityError: Access is denied"); },
    removeItem: () => { throw new Error("SecurityError: Access is denied"); },
    clear: () => { throw new Error("SecurityError: Access is denied"); },
    get length() { throw new Error("SecurityError: Access is denied"); },
    key: () => { throw new Error("SecurityError: Access is denied"); },
  };

  try {
    globalThis.sessionStorage = throwingStorage;

    // All operations must fail closed without uncaught exceptions
    assert.equal(saveDraft("HW-1", FULL, "guest"), false, "saveDraft must return false under storage denial");
    assert.equal(loadDraft("HW-1", "guest"), null, "loadDraft must return null under storage denial");
    assert.doesNotThrow(() => clearDraft("guest"), "clearDraft must not throw under storage denial");
    assert.doesNotThrow(() => purgeAllWorkDrafts(), "purgeAllWorkDrafts must not throw under storage denial");
    assert.doesNotThrow(() => purgeLegacy(), "purgeLegacy must not throw under storage denial");
  } finally {
    globalThis.sessionStorage = origStorage;
  }
});


test("Work R4 Negative 7 (W4-R1): removeItem denial during guest migration fails closed and prevents dual migration into Account A and Account B", () => {
  purgeAllWorkDrafts();

  // 1. Guest prepares a draft
  assert.ok(saveDraft("HW-1", FULL, "guest", 1000));
  assert.ok(mem.has(getDraftKey("guest")));

  // 2. Account A attempts to migrate the draft, but sessionStorage.removeItem denies deletion of guest key
  const origRemoveItem = globalThis.sessionStorage.removeItem;
  try {
    globalThis.sessionStorage.removeItem = (k) => {
      if (k === getDraftKey("guest") || k === DRAFT_KEY || k === DRAFT_KEY_PREFIX) {
        throw new Error("SecurityError: removeItem permission denied");
      }
      return origRemoveItem(k);
    };

    // Account A tries to load/migrate draft
    const accountALoad = loadDraft("HW-1", "usr_account_A", 1500);
    assert.equal(accountALoad, null, "Migration must FAIL CLOSED if guest draft deletion is denied");
    assert.equal(mem.has(getDraftKey("usr_account_A")), false, "Draft must NOT be written under Account A key");

    // 3. Account B subsequently attempts to load/migrate draft while deletion is still denied
    const accountBLoad = loadDraft("HW-1", "usr_account_B", 1600);
    assert.equal(accountBLoad, null, "Draft must NOT migrate into Account B either when cleanup cannot be confirmed");
    assert.equal(mem.has(getDraftKey("usr_account_B")), false, "Draft must NOT be written under Account B key");
  } finally {
    globalThis.sessionStorage.removeItem = origRemoveItem;
  }
});

test("Work R4 Negative 8 (W4-R1): readback failure after guest draft deletion fails closed and prevents migration", () => {
  purgeAllWorkDrafts();

  // 1. Guest prepares a draft
  assert.ok(saveDraft("HW-1", FULL, "guest", 1000));
  assert.ok(mem.has(getDraftKey("guest")));

  // 2. Storage simulation where removeItem is a silent no-op (readback failure: key still exists)
  const origRemoveItem = globalThis.sessionStorage.removeItem;
  try {
    globalThis.sessionStorage.removeItem = (k) => {
      if (k === getDraftKey("guest") || k === DRAFT_KEY || k === DRAFT_KEY_PREFIX) {
        // Silent failure: does not delete from mem
        return;
      }
      return origRemoveItem(k);
    };

    // Account A tries to load/migrate draft
    const accountALoad = loadDraft("HW-1", "usr_account_A", 1500);
    assert.equal(accountALoad, null, "Migration must FAIL CLOSED if readback reveals guest draft still exists");
    assert.equal(mem.has(getDraftKey("usr_account_A")), false, "Unconsumed draft must NOT be written to Account A");
  } finally {
    globalThis.sessionStorage.removeItem = origRemoveItem;
  }
});
