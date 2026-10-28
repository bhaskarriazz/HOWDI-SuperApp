// R4 source-contract checks for the wiring the behavioural tests cannot reach.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const src = (rel) => readFileSync(join(here, "..", "src", rel), "utf8");
const homeFile = src("v8/connect/ConnectHomeV2.jsx");
// Only the ConnectHomeV2 component body; PostV2 below it keeps its own local comment state.
const home = homeFile.slice(0, homeFile.indexOf("export function PostV2"));
assert.ok(home.length > 1000 && home.includes("export default function ConnectHomeV2"));

test("Home stores every account-private feed, Story and group slot in scoped state", () => {
  for (const name of ["posts", "stories", "groups", "convs", "suggest", "live", "err", "toast", "pending", "refresh", "fy", "fol"]) {
    const cap = name[0].toUpperCase() + name.slice(1);
    assert.match(home, new RegExp(`\\[${name}, set${cap}\\] = useScopedState\\(scopeNow,`), `${name} must be scoped`);
    assert.doesNotMatch(home, new RegExp(`\\[${name}, set${cap}\\] = useState\\(`), `${name} must not be plain state`);
  }
});

test("Home single-flight keys and refresh watermarks are scoped", () => {
  assert.match(home, /const key = `\$\{String\(scopeLive\.current\)\}\|\$\{q\.toString\(\)\}`/);
  assert.match(home, /wmRef\.current\.scope === scopeLive\.current/);
});

test("Story creation receives the verified owner and the save toast reflects the result", () => {
  assert.match(home, /owner=\{draftOwnerOf\(user\)\}/);
  assert.doesNotMatch(home, /who=\{me\?\.public_username/);
  assert.match(home, /onSaved=\{\(r\) => setToast\(r && r\.ok \?/);
});

test("no draft path falls back to a generic or username key", () => {
  const prompts = src("v8/connect/prompts.js"); const vibe = src("v8/connect/VibeCreateV2.jsx");
  assert.doesNotMatch(prompts, /howdiStoryDraft:v1/); assert.doesNotMatch(prompts, /draftKey\s*=\s*\(who\)/);
  assert.doesNotMatch(vibe, /public_username \|\| u\?\.id \|\| "me"/);
  assert.match(vibe, /draftKeyOf\(owner\)/);
});

test("the host boundary reaches Profile's Journey and App mounts ProfileV2 with it", () => {
  const profile = src("v8/connect/ProfileV2.jsx"); const app = src("App.jsx");
  assert.match(profile, /muteScope=\{boundaryOf\(sessionBoundary\) \|\| ""\}/);
  assert.equal((app.match(/<ProfileV2 sessionBoundary=\{connectSessionBoundary\}/g) || []).length, 2);
});
