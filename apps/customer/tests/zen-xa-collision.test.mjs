import assert from 'node:assert/strict';
import fs from 'node:fs';
// Batch 2: code screens must not squat on approved Gallery IDs X01–X04 (Home Desktop / Connect Desktop / SmartView Desktop / Home Tablet).
const more = fs.readFileSync(new URL('../src/v8/zen/home/HomeMore.jsx', import.meta.url), 'utf8');
const home = fs.readFileSync(new URL('../src/v8/zen/home/ZenHome.jsx', import.meta.url), 'utf8');
const acct = fs.readFileSync(new URL('../src/v8/zen/home/HomeAccount.jsx', import.meta.url), 'utf8');
const security = fs.readFileSync(new URL('../src/v8/zen/home/extra/account.jsx', import.meta.url), 'utf8');
for (const n of ['01', '02', '03', '04']) {
  assert.ok(new RegExp(`export function XA${n}\\(`).test(more), `XA${n} exported`);
  assert.ok(!new RegExp(`export function X${n}\\(`).test(more), `X${n} must no longer be a code screen`);
  assert.ok(new RegExp(`<Page id="XA${n}"`).test(more), `Page id XA${n}`);
  assert.ok(new RegExp(`SCREENS\\.X${n} = XA${n};`).test(home), `legacy alias X${n} -> XA${n}`);
}
for (const [id, label] of [['XA01', 'Notifications'], ['XA02', 'Data & storage']]) assert.ok(acct.includes(`go("${id}")`) && acct.includes(label), `${label} row navigates to ${id}`);
assert.ok(security.includes('ctx.openZen?.("home", "XA04")') && security.includes('Change phone number'), 'security screen explicitly links to the unavailable phone-change flow');
assert.ok(security.includes('ctx.openZen?.("home", "X05")') && security.includes('Change email address'), 'security screen explicitly links to the unavailable email-change flow');
assert.ok(more.includes('go("XA03")'), 'Data & storage -> Auto-download goes to XA03');
assert.ok(!/go\("X0[1-4]"\)/.test(more + acct), 'no navigation to old ids');
// XA is unused elsewhere in the Zen registries (collision-free).
const used = fs.readdirSync(new URL('../src/v8/zen/', import.meta.url), { recursive: true }).filter((f) => /\.jsx?$/.test(f)).map((f) => fs.readFileSync(new URL('../src/v8/zen/' + f, import.meta.url), 'utf8')).join('\n');
assert.equal((used.match(/export function XA\d\d\(/g) || []).length, 4, 'exactly four XA screens');
console.log('zen-xa-collision: ok');
