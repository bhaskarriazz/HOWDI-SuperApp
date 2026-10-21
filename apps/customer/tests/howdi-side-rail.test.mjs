import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RAIL_ITEMS, RAIL_FOOT, railActiveKey } from '../src/components/howdiRailItems.js';

// Approved desktop rail (Gallery X01/X02): Home, Connect, Shop, Spark, Move, Work, Learn + HPay, My HOWDI at the foot.
assert.deepEqual(RAIL_ITEMS.map((i) => i.label), ['Home', 'Connect', 'Shop', 'Spark', 'Move', 'Work', 'Learn']);
assert.deepEqual(RAIL_FOOT.map((i) => i.label), ['HPay', 'My HOWDI']);

// Every rail key that is not Spark must be answered by the App's existing howdi:navigate bridge (no navigation logic of its own).
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
for (const { key } of [...RAIL_ITEMS, ...RAIL_FOOT]) {
  if (key === 'spark') continue; // opens the Spark sheet in the dock root
  assert.ok(new RegExp(`case "${key}":`).test(app), `App bridge has no case for rail key "${key}"`);
}

// Active-state mapping.
assert.equal(railActiveKey('connect', true), 'home');
assert.equal(railActiveKey('', true), 'home');
assert.equal(railActiveKey('connect', false), 'connect');
assert.equal(railActiveKey('messages', false), 'connect');
assert.equal(railActiveKey('vibe', false), 'connect');
assert.equal(railActiveKey('shop', true), 'shop');
assert.equal(railActiveKey('hpay', false), 'hpay');

// Mobile is preserved: the rail and the dock replacement are scoped to >=1280px only.
const css = fs.readFileSync(new URL('../src/components/HowdiSideRail.css', import.meta.url), 'utf8');
assert.ok(/\.howdi-rail \{ display: none; \}/.test(css), 'rail must be hidden by default (phone/tablet)');
assert.ok(/@media \(min-width: 1280px\)[\s\S]*?\.howdi-dock-v2[\s\S]*?display: none !important/.test(css), 'dock is hidden only inside the >=1280px block');
console.log('howdi-side-rail: ok');
