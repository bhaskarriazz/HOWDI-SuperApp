// Q-010-R2 N1 — the legacy Security Center (reachable with ?legacy=1) must list and end the canonical sign-in sessions.
// Its old route (POST /api/security/sessions/:id/end) only flagged a legacy register row: the "ended" device stayed signed
// in. Backend proof that an ended session cannot authenticate: backend/tests/stage2b-pg/09-q010r2-session-revocation.cjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const app = readFileSync(join(SRC, "App.jsx"), "utf8");
const body = (name) => { const i = app.indexOf(`const ${name} = async`); assert.ok(i > 0, `${name} exists`); return app.slice(i, app.indexOf("\n  };\n", i)); };

test("legacy Security Center loads devices from the canonical session list", () => {
  const load = body("loadSecurityCenter");
  assert.match(load, /\/api\/auth\/sessions\/me/);
  assert.doesNotMatch(load, /\/api\/security\/sessions\/me/);
});

test("legacy 'End session' revokes the canonical session by opaque ref", () => {
  const end = body("endDeviceSession");
  assert.match(end, /\/api\/auth\/sessions\/revoke/);
  assert.match(end, /ref:/);
  assert.doesNotMatch(end, /\/api\/security\/sessions\//);
});

test("no customer source still calls the retired legacy end route", () => {
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) ? [p] : []; });
  const hits = walk(SRC).filter((p) => /api\/security\/sessions\/\$\{[^}]+\}\/end/.test(readFileSync(p, "utf8")));
  assert.deepEqual(hits, []);
});
