import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { OTP_CODE_LENGTH } from "../src/components/howdiAuthOtp.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("G06 presence selection is local to the authenticated session and username", () => {
  const account = read("../src/v8/zen/home/HomeAccount.jsx");
  const g06 = account.slice(account.indexOf("export function G06"), account.indexOf("// ---------------------------------------------------------------- G07 Roles"));

  assert.match(g06, /ctx\?\.user\?\.public_username/);
  assert.match(g06, /moduleSessionKey\(ctx\)/);
  assert.match(g06, /<G06Account key=\{scope\}/);
  assert.match(g06, /signedIn\(ctx\) && Boolean\(handle\) && moduleSessionReady\(ctx\)/);
  assert.match(g06, /data-testid="G06-presence-picker"/);
  assert.match(g06, /This status stays on this device for this signed-in account\. It is not shared with contacts\./);
  assert.match(g06, /maxLength=\{60\}/);
  assert.doesNotMatch(g06, /localStorage|sessionStorage|presence\/heartbeat|userId/);
});

test("G01 filters only matching local data and keeps category filters independent", () => {
  const home = read("../src/v8/zen/home/HomeMain.jsx");
  const start = home.indexOf("const normalizePlace =");
  const end = home.indexOf("// ---------------------------------------------------------------- G01 Home");
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const filterHomeFeed = vm.runInNewContext(`${home.slice(start, end)}\nfilterHomeFeed`);

  const quote = { city: "Khammam" };
  const post = { city: "Wyra" };
  const worker = { location: "Khammam, Telangana" };
  const all = filterHomeFeed("all", "Khammam", { quote, post, worker });
  assert.equal(all.quote, quote);
  assert.equal(all.post, post);
  assert.equal(all.worker, worker);

  const local = filterHomeFeed("local", "Khammam", { quote, post, worker });
  assert.equal(local.quote, quote);
  assert.equal(local.post, null);
  assert.equal(local.worker, worker);
  assert.equal(local.includeQuote, true);
  assert.equal(local.includeUpdates, true);

  const updates = filterHomeFeed("updates", "Khammam", { quote, post, worker });
  assert.equal(updates.quote, null);
  assert.equal(updates.post, post);
  assert.equal(updates.worker, null);

  const quotes = filterHomeFeed("quotes", "Khammam", { quote, post, worker });
  assert.equal(quotes.quote, quote);
  assert.equal(quotes.post, null);
  assert.equal(quotes.worker, null);
  assert.match(home, /<ZChips items=\{feedFilters\} value=\{feedFilter\} onChange=\{setFeedFilter\} \/>/);
});

test("G01 keeps its synchronous authEpoch fence and existing section fallbacks", () => {
  const home = read("../src/v8/zen/home/HomeMain.jsx");
  const boundary = home.slice(home.indexOf("export function G01"), home.indexOf("function HomeMain"));

  assert.match(boundary, /const scope = moduleSessionKey\(ctx\)/);
  assert.match(boundary, /activeScope\.current = scope/);
  assert.match(boundary, /moduleSessionReady\(ctx\)/);
  assert.match(boundary, /<HomeMain key=\{scope\}/);
  assert.match(home, /const st = current \? state : \{ status: "loading", s: \{\}, error: null \}/);
  assert.match(home, /sectionRetry\("dailyQuote", "Today’s quote"\)/);
  assert.match(home, /sectionRetry\("forYou", "People you follow"\)/);
  assert.match(home, /sectionRetry\("worksRecommendations", "Nearby services"\)/);
});

test("OTP remains four digits and Workspace Launcher, Orientation, and SC04 remain unmounted", () => {
  assert.equal(OTP_CODE_LENGTH, 4);
  const app = read("../src/App.jsx");
  const schoolTools = read("../src/v8/zen/learn/SchoolTools.jsx");

  assert.doesNotMatch(app, /HowdiWorkspaceLauncher|resolveWorkspaceItems|HowdiFirstRunOrientation|resolveOrientationPillars/);
  assert.match(schoolTools, /Notices on Visual HOLD/);
  assert.doesNotMatch(schoolTools, /<Notices api=\{api\}\s*\/>/);
});
