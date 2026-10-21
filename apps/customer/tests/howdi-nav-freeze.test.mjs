import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_DOCK_ITEMS, DESTINATIONS } from '../src/components/howdiDockItems.js';
// FOUNDER-NAV-FREEZE-001: six pillars, fixed order, Spark centre, no Home in the dock.
assert.deepEqual(DEFAULT_DOCK_ITEMS.map((i) => i.key), ['connect', 'shop', 'spark', 'move', 'work', 'learn']);
assert.deepEqual(DEFAULT_DOCK_ITEMS.map((i) => i.label), ['Connect', 'Shop', 'Spark', 'Move', 'Work', 'Learn']);
assert.ok(!DEFAULT_DOCK_ITEMS.some((i) => i.key === 'home'), 'no Home in the dock');
assert.equal(DEFAULT_DOCK_ITEMS[2].key, 'spark');
// No sidebar/rail may replace the dock: no rail component, no dock-hiding rule outside the existing legacy master-sidebar retirement.
const comps = fs.readdirSync(new URL('../src/components/', import.meta.url));
assert.ok(!comps.some((f) => /rail|sidebar/i.test(f) && !/Shell/.test(f)), 'no new rail/sidebar component');
const shell = fs.readFileSync(new URL('../src/howdi-shell-v2.css', import.meta.url), 'utf8');
assert.ok(/floating dock is the pillar navigation at EVERY width/.test(shell), 'shell keeps the dock-at-every-width contract');
assert.ok(!/howdi-rail/.test(shell + fs.readFileSync(new URL('../src/v8/zen/home/home.css', import.meta.url), 'utf8')), 'no rail styles');
console.log('howdi-nav-freeze: ok');
