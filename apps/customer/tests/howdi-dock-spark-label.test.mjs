import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DOCK_ITEMS,
  moveDockItem,
  readDockItems,
  renameDockItem,
  replaceDockItem,
} from '../src/components/howdiDockItems.js';

const tampered = JSON.stringify([
  { key: 'connect', label: 'Connect' },
  { key: 'shop', label: 'Shop' },
  { key: 'spark', label: 'Jobs' },
  { key: 'move', label: 'Move' },
  { key: 'work', label: 'Jobs' },
  { key: 'learn', label: 'Learn' },
]);

const items = readDockItems(tampered);
const dockSource = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/components/HowdiDockV2.jsx'), 'utf8');
assert.match(dockSource, /if \(key === 'spark'\) \{[\s\S]*?requestHowdiDestination\('search'\)/,
  'the centre Spark dock entry opens SP01/Aurora through the existing navigation bridge');
assert.equal(items[2].key, 'spark');
assert.equal(items[2].label, 'Spark', 'stored Spark label must not replace the canonical label');
assert.equal(items[4].label, 'Jobs', 'a personal label on another shortcut still applies');
assert.deepEqual(items.map((item) => item.key), DEFAULT_DOCK_ITEMS.map((item) => item.key));

assert.equal(renameDockItem(items, 2, 'Jobs'), items, 'editor cannot rename Spark');
assert.equal(moveDockItem(items, 2, -1), items, 'editor cannot move Spark left');
assert.equal(moveDockItem(items, 2, 1), items, 'editor cannot move Spark right');
assert.equal(moveDockItem(items, 1, 1), items, 'editor cannot move Shop into Spark’s slot');
assert.equal(moveDockItem(items, 3, -1), items, 'editor cannot move Move into Spark’s slot');
assert.equal(replaceDockItem(items, 2, 'work'), items, 'editor cannot replace Spark');
assert.equal(replaceDockItem(items, 0, 'spark'), items, 'editor cannot put Spark in another slot');

const moved = moveDockItem(items, 0, 1);
assert.equal(moved[0].key, 'shop');
assert.equal(moved[1].key, 'connect');
assert.equal(moved[2].key, 'spark');
assert.equal(moved[2].label, 'Spark');

console.log('howdi-dock-spark-label: pass');
