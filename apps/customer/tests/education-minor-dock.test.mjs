import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_DOCK_ITEMS,
  MINOR_SUPPRESSED_KEYS,
  isUserMinor,
  filterDockItemsForMinor,
} from "../src/components/howdiDockItems.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("isUserMinor detects minors accurately across various profile formats", () => {
  assert.equal(isUserMinor(null), false);
  assert.equal(isUserMinor({}), false);
  assert.equal(isUserMinor({ is_minor: true }), true);
  assert.equal(isUserMinor({ isMinor: true }), true);
  assert.equal(isUserMinor({ age: 15 }), true);
  assert.equal(isUserMinor({ age: 17 }), true);
  assert.equal(isUserMinor({ age: 18 }), false);
  assert.equal(isUserMinor({ age: 25 }), false);
  assert.equal(isUserMinor({ student_level: "minor" }), true);
  assert.equal(isUserMinor({ role: "STUDENT_MINOR" }), true);
  assert.equal(isUserMinor({ roles: ["CUSTOMER", "STUDENT_MINOR"] }), true);
  assert.equal(isUserMinor({ role: "CUSTOMER" }), false);
});

test("filterDockItemsForMinor suppresses Shop, Move, and Work for minors", () => {
  const allItems = [...DEFAULT_DOCK_ITEMS];
  assert.equal(allItems.length, 6);

  const forAdult = filterDockItemsForMinor(allItems, false);
  assert.equal(forAdult.length, 6);

  const forMinor = filterDockItemsForMinor(allItems, true);
  assert.equal(forMinor.length, 3);
  const minorKeys = forMinor.map((item) => item.key);
  assert.deepEqual(minorKeys, ["connect", "spark", "learn"]);
  assert.ok(!minorKeys.includes("shop"), "Shop must be suppressed for minors");
  assert.ok(!minorKeys.includes("move"), "Move must be suppressed for minors");
  assert.ok(!minorKeys.includes("work"), "Work must be suppressed for minors");
});

test("HowdiDockV2 integrates minor dock suppression and editor filtering", () => {
  const dockSrc = fs.readFileSync(path.join(__dirname, "../src/components/HowdiDockV2.jsx"), "utf8");
  assert.ok(dockSrc.includes("filterDockItemsForMinor"), "HowdiDockV2 must import filterDockItemsForMinor");
  assert.ok(dockSrc.includes("MINOR_SUPPRESSED_KEYS"), "HowdiDockV2 must import MINOR_SUPPRESSED_KEYS");
  assert.ok(dockSrc.includes("readUserIsMinor"), "HowdiDockV2 must inspect user minor status");
  assert.ok(dockSrc.includes("visibleItems"), "HowdiDockV2 must render visibleItems");
});

test("SC04 Notices is on active visual HOLD and composer is unmounted", () => {
  const toolsSrc = fs.readFileSync(path.join(__dirname, "../src/v8/zen/learn/SchoolTools.jsx"), "utf8");
  assert.ok(toolsSrc.includes("ACTIVE VISUAL HOLD"), "SC04 must declare ACTIVE VISUAL HOLD");
  assert.ok(toolsSrc.includes("Notices on Visual HOLD"), "SC04 must render Visual HOLD message");
  assert.ok(!toolsSrc.includes("<Notices api={api} />"), "SC04 unapproved Notices composer must be unmounted");
});

test("School tenant isolation enforces X-HOWDI-Space header and session scoping", () => {
  const apiSrc = fs.readFileSync(path.join(__dirname, "../src/v8/zen/learn/schoolApi.js"), "utf8");
  const sharedSrc = fs.readFileSync(path.join(__dirname, "../src/v8/zen/learn/SchoolShared.jsx"), "utf8");

  assert.ok(apiSrc.includes('"X-HOWDI-Space": space'), "school client must pass X-HOWDI-Space header");
  assert.ok(sharedSrc.includes("ctx.sessionBoundary"), "useSchool must scope storage key to sessionBoundary");
});
