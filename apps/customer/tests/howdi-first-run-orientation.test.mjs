// HOWDI Dismissible First-Run Orientation Tests
import assert from "node:assert/strict";
import {
  DEFAULT_DISMISSAL_STORAGE_KEY,
  isOrientationDismissed,
  dismissOrientation,
  resolveOrientationPillars,
} from "../src/components/howdiFirstRunOrientation.js";

function createMockStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    has: (k) => map.has(k),
  };
}

let pass = 0;
const t = (name, fn) => {
  fn();
  pass += 1;
  console.log("ok -", name);
};

t("storage key invariant", () => {
  assert.equal(DEFAULT_DISMISSAL_STORAGE_KEY, "howdi_home_welcome_dismissed");
});

t("not dismissed by default in fresh environment", () => {
  const mockStorage = createMockStorage();
  // Temporarily bind window.localStorage
  const orig = globalThis.window;
  globalThis.window = { localStorage: mockStorage };
  try {
    assert.equal(isOrientationDismissed(), false);
  } finally {
    globalThis.window = orig;
  }
});

t("dismissOrientation persists flag permanently", () => {
  const mockStorage = createMockStorage();
  const orig = globalThis.window;
  globalThis.window = { localStorage: mockStorage };
  try {
    assert.equal(isOrientationDismissed(), false);
    const res = dismissOrientation();
    assert.equal(res, true);
    assert.equal(isOrientationDismissed(), true);
    assert.equal(mockStorage.getItem(DEFAULT_DISMISSAL_STORAGE_KEY), "1");
  } finally {
    globalThis.window = orig;
  }
});

t("storage error handling does not throw", () => {
  const badStorage = {
    getItem() {
      throw new Error("SecurityError: Access Denied");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
  };
  const orig = globalThis.window;
  globalThis.window = { localStorage: badStorage };
  try {
    assert.equal(isOrientationDismissed(), false);
    assert.equal(dismissOrientation(), false);
  } finally {
    globalThis.window = orig;
  }
});

t("resolves exactly 3 approved navigation pillars matching dock invariants", () => {
  const pillars = resolveOrientationPillars("Khammam", "en");
  assert.equal(pillars.length, 3);
  const keys = pillars.map((p) => p.pillar);
  assert.deepEqual(keys, ["shop", "works", "connect"]);
  // Strict check: each pillar is part of the canonical 6 dock pillars
  const CANONICAL_6_PILLARS = ["connect", "shop", "spark", "move", "works", "learn"];
  for (const k of keys) {
    assert.ok(CANONICAL_6_PILLARS.includes(k), `Pillar ${k} must be in canonical 6 pillars`);
  }
});

t("respects custom locality parameter", () => {
  const khammam = resolveOrientationPillars("Khammam", "en");
  assert.ok(khammam[0].subtitle.includes("Khammam"));

  const wyra = resolveOrientationPillars("Wyra", "en");
  assert.ok(wyra[0].subtitle.includes("Wyra"));
});

t("provides high-quality bilingual Telugu text for all 3 pillars", () => {
  const en = resolveOrientationPillars("Khammam", "en");
  const te = resolveOrientationPillars("Khammam", "te");

  assert.equal(en[0].title, "Local Shops");
  assert.equal(te[0].title, "స్థానిక దుకాణాలు");

  assert.equal(en[1].title, "Home Repairs & Services");
  assert.equal(te[1].title, "గృహ మరమ్మతులు & సర్వీసులు");

  assert.equal(en[2].title, "Community Feed");
  assert.equal(te[2].title, "కమ్యూనిటీ అప్‌డేట్స్");

  // Chips
  assert.equal(te[0].chipLabel, "షాపులు చూడండి");
  assert.equal(te[1].chipLabel, "సర్వీస్ పొందండి");
  assert.equal(te[2].chipLabel, "కనెక్ట్ అవ్వండి");
});

console.log(`\nAll ${pass} first-run orientation tests passed.`);
