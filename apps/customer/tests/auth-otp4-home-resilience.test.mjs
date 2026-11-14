import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchHomeSections, readHomeSections } from "../src/components/howdiHomeData.js";
import { OTP_CODE_LENGTH, resolveOtpCodeLength } from "../src/components/howdiAuthOtp.js";
import { readHpayPreview } from "../src/v8/zen/spark/hpayPreview.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

test("OTP stays four digits and rejects unsupported server lengths", () => {
  assert.equal(OTP_CODE_LENGTH, 4);
  assert.equal(resolveOtpCodeLength({ code_length: 4 }), 4);
  assert.equal(resolveOtpCodeLength({ code_length: "4" }), 4);
  assert.equal(resolveOtpCodeLength({}), 4);
  assert.equal(resolveOtpCodeLength({ code_length: 6 }), null);

  const auth = read("../src/components/HowdiAuthV2.jsx");
  assert.match(auth, /const codeLength = DEFAULT_CODE_LENGTH/);
  assert.match(auth, /resolveOtpCodeLength\(res\.json\) !== DEFAULT_CODE_LENGTH/);
  assert.match(auth, /resolveOtpCodeLength\(data\) !== DEFAULT_CODE_LENGTH/);
  assert.match(auth, /setDigits\(Array\(DEFAULT_CODE_LENGTH\)\.fill\(""\)\)/);
  assert.doesNotMatch(auth, /setCodeLength|Array\(len\)/);
});

test("Home manifest preserves good and empty sections when another section fails", async () => {
  const payload = {
    status: "success",
    sections: {
      forYou: { state: "error", items: [{ shouldNotRender: true }] },
      worksRecommendations: { state: "ready", items: [{ public_key: "worker-1" }] },
      continueYourJourney: { state: "empty", items: [] },
      dailyQuote: { state: "hidden", item: { shouldNotRender: true } },
    },
  };
  const sections = await fetchHomeSections({ keys: Object.keys(payload.sections), fetchImpl: async () => okResponse(payload) });
  assert.equal(sections.forYou.state, "error");
  assert.deepEqual(sections.forYou.items, []);
  assert.deepEqual(sections.worksRecommendations.items, [{ public_key: "worker-1" }]);
  assert.equal(sections.continueYourJourney.state, "empty");
  assert.deepEqual(sections.dailyQuote.items, []);
  assert.equal(sections.dailyQuote.item, null);
});

test("Home feed HTTP 403 and 500 responses become retryable errors", async () => {
  for (const status of [403, 500]) {
    await assert.rejects(
      fetchHomeSections({
        keys: ["forYou"],
        fetchImpl: async () => ({ ok: false, status, json: async () => ({ message: "Unavailable" }) }),
      }),
      (error) => error.status === status,
    );
  }
});

test("Home feed rejects empty responses and rejected API promises", async () => {
  await assert.rejects(fetchHomeSections({ keys: ["forYou"], fetchImpl: async () => okResponse(null) }), /empty or invalid/i);
  await assert.rejects(readHomeSections(() => Promise.reject(new Error("network rejected")), ["forYou"]), /network rejected/);
});

test("Home retries request only the failed section and retain the shell", async () => {
  let requested;
  const sections = await fetchHomeSections({
    keys: ["worksRecommendations"],
    fetchImpl: async (url) => {
      requested = new URL(url, "https://howdi.test").searchParams.get("sections");
      return okResponse({ status: "success", sections: { worksRecommendations: { state: "ready", items: [{ public_key: "worker-2" }] } } });
    },
  });
  assert.equal(requested, "worksRecommendations");
  assert.equal(sections.worksRecommendations.items[0].public_key, "worker-2");

  const home = read("../src/v8/zen/home/HomeMain.jsx");
  assert.match(home, /<Page id="G01"/);
  assert.match(home, /setSt\(\{ status: "error", s: Object\.fromEntries/);
  assert.match(home, /readHomeSections\(ctx\.api, \[key\]/);
  assert.match(home, /sectionRetry\("forYou"/);
  assert.match(home, /Some Home sections couldn’t load/);
  assert.doesNotMatch(home, /Home didn’t load\. Try again/);

  const wide = read("../src/v8/zen/home/HomeWide.jsx");
  assert.match(wide, /orders\.status === "error"[\s\S]*Try again/);
  assert.match(wide, /spaces\.status === "error"[\s\S]*Try again/);
  assert.match(wide, /Promise\.resolve\(\)\.then\(\(\) => canSettle\(\) \? ctx\.api\("\/api\/v8\/activity\/timeline\?limit=8"/);
  assert.match(wide, /Promise\.resolve\(\)\.then\(\(\) => canSettle\(\) \? ctx\.api\("\/api\/v8\/org\/spaces"/);

  const legacyHome = read("../src/components/HowdiHome.jsx");
  assert.match(legacyHome, /retryHomeSection/);
  assert.match(legacyHome, /retryShop/);
  assert.match(legacyHome, /<div className="howdi-home-root v8-page"/);
});

test("HPay wallet reads stay GET-only and synchronous API throws are handled", async () => {
  const routes = read("../src/v8/zen/zenRoutes.js");
  const screens = read("../src/v8/zen/spark/HPayScreens.jsx");
  const common = read("../src/v8/zen/spark/common.jsx");
  const app = read("../src/App.jsx");
  const calls = [];

  await readHpayPreview((...args) => { calls.push(args); return Promise.resolve({ status: "success" }); });
  assert.deepEqual(calls, [["/api/hpay/me", { method: "GET" }]]);
  await assert.rejects(readHpayPreview(() => { throw new Error("sync failure"); }), /sync failure/);
  assert.match(routes, /default:\s*return Z\("spark", "H01"\)/);
  assert.match(routes, /case "wallet": case "hpay": case "hpay-wallet": return Z\("spark", "H01"\)/);
  assert.match(app, /const ZEN_ON=typeof window==="undefined"\|\|!\//);
  assert.match(screens, /<ZPreviewBanner>\{HOLD\}<\/ZPreviewBanner>/);
  assert.match(screens, /Preview — payments not live/);
  assert.doesNotMatch(screens, /ctx\.api|fetch\s*\(/);
  assert.match(common, /readHpayPreview\(ctx\.api\)\.then/);
  assert.doesNotMatch(common, /\/api\/hpay\/[^"]*["'][^)]*method:\s*["'](?:POST|PUT|PATCH|DELETE)/i);
});

test("Workspace Launcher, first-run orientation, and SC04 notices composer stay unmounted", () => {
  const app = read("../src/App.jsx");
  const schoolTools = read("../src/v8/zen/learn/SchoolTools.jsx");

  assert.doesNotMatch(app, /HowdiWorkspaceLauncher|resolveWorkspaceItems|HowdiFirstRunOrientation|resolveOrientationPillars/);
  assert.match(schoolTools, /Notices on Visual HOLD/);
  assert.doesNotMatch(schoolTools, /<Notices api=\{api\}\s*\/>/);
});
