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
  assert.match(wide, /Promise\.resolve\(\)\.then\(\(\) => ctx\.api\("\/api\/v8\/activity\/timeline\?limit=8"/);
  assert.match(wide, /Promise\.resolve\(\)\.then\(\(\) => ctx\.api\("\/api\/v8\/org\/spaces"/);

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

test("mounted Home fences account changes and logout before passive effects and ignores late responses", async () => {
  const { installDom, find, dispatch } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const { G01 } = await loadModule("./src/v8/zen/home/HomeMain.jsx");
  const { act, createElement: h, useLayoutEffect } = React;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const requests = [];
  const commits = [];
  const context = (account, epoch) => ({
    user: account ? { public_username: account, full_name: `User ${account}` } : null,
    authEpoch: epoch, authPhase: account ? "signed_in" : "signed_out",
    sessionBoundary: account ? `boundary-${account}` : null,
    api: (url) => new Promise((resolve) => requests.push({ account, url, resolve })),
    openArea() {}, openAccount() {}, requireLogin() {},
  });
  const sections = (label) => ({
    status: "success",
    sections: {
      forYou: { state: "error", items: [] },
      worksRecommendations: { state: "ready", items: [{ skill: `${label} worker` }] },
      continueYourJourney: { state: "ready", items: [{ title: `${label} course` }] },
      dailyQuote: { state: "ready", item: { text: `${label} quote` } },
    },
  });
  const pending = (account, fragment) => requests.find((r) => r.account === account && r.url.includes(fragment) && !r.answered);
  const answer = async (request, value) => {
    assert.ok(request, "expected request exists");
    request.answered = true;
    await act(async () => { request.resolve(value); });
  };
  function Probe() {
    useLayoutEffect(() => { commits.push({ text: container.textContent, requests: requests.length }); });
    return null;
  }
  const render = (ctx) => act(async () => {
    root.render(h(React.Fragment, null, h(G01, { ctx, go() {}, say() {} }), h(Probe)));
  });
  const retryFeed = async () => act(async () => {
    const button = find(container, (n) => n.tagName === "BUTTON" && n.textContent === "Try again" && n.parentNode?.textContent.includes("People you follow"));
    assert.ok(button, "feed retry is available");
    dispatch(container, button, "click");
  });
  const noAccount = (text, account) => {
    for (const value of [`User ${account}`, `${account} worker`, `${account} course`, `${account} quote`, `${account} order`, `${account} space`, `${account} late post`]) {
      assert.equal(text.includes(value), false, `stale ${value} was rendered`);
    }
  };
  const loadAccount = async (account) => {
    await answer(pending(account, "/api/connect/home"), sections(account));
    await answer(pending(account, "/api/v8/activity/timeline"), { status: "success", items: [{ kind: "order", title: `${account} order` }] });
    await answer(pending(account, "/api/v8/org/spaces"), { status: "success", spaces: [{ code: account, name: `${account} space` }] });
    for (const value of [`${account} course`, `${account} worker`, `${account} quote`, `${account} order`, `${account} space`]) assert.ok(container.textContent.includes(value), `${value} loaded`);
  };
  try {
    await render(context("A", 1));
    await loadAccount("A");
    await retryFeed();
    const lateA = pending("A", "sections=forYou");
    assert.ok(lateA);
    const beforeB = { commits: commits.length, requests: requests.length };
    await render(context("B", 2));
    const firstB = commits[beforeB.commits];
    assert.ok(firstB);
    assert.equal(firstB.requests, beforeB.requests, "first B commit precedes its passive requests");
    noAccount(firstB.text, "A");
    assert.ok(firstB.text.includes("Loading"), "new scope shows the existing loading state");
    await answer(lateA, { status: "success", sections: { forYou: { state: "ready", items: [{ content: { title: "A late post" } }] } } });
    noAccount(container.textContent, "A");
    await loadAccount("B");
    noAccount(container.textContent, "A");
    await retryFeed();
    const lateB = pending("B", "sections=forYou");
    assert.ok(lateB);
    const beforeLogout = { commits: commits.length, requests: requests.length };
    await render(context(null, 3));
    const firstGuest = commits[beforeLogout.commits];
    assert.ok(firstGuest);
    assert.equal(firstGuest.requests, beforeLogout.requests, "first guest commit precedes passive requests");
    noAccount(firstGuest.text, "B");
    assert.ok(firstGuest.text.includes("Sign in to see your Home"));
    await answer(lateB, { status: "success", sections: { forYou: { state: "ready", items: [{ content: { title: "B late post" } }] } } });
    noAccount(container.textContent, "B");

    await render(context("A", 4));
    const pendingA = [
      pending("A", "/api/connect/home"),
      pending("A", "/api/v8/activity/timeline"),
      pending("A", "/api/v8/org/spaces"),
    ];
    assert.ok(pendingA.every(Boolean), "all initial A reads are pending");
    await render(context("B", 5));
    const pendingB = [
      pending("B", "/api/connect/home"),
      pending("B", "/api/v8/activity/timeline"),
      pending("B", "/api/v8/org/spaces"),
    ];
    assert.ok(pendingB.every(Boolean), "all initial B reads are pending");
    await answer(pendingA[0], sections("A"));
    await answer(pendingA[1], { status: "success", items: [{ kind: "order", title: "A order" }] });
    await answer(pendingA[2], { status: "success", spaces: [{ code: "A", name: "A space" }] });
    noAccount(container.textContent, "A");
    await render(context(null, 6));
    await answer(pendingB[0], sections("B"));
    await answer(pendingB[1], { status: "success", items: [{ kind: "order", title: "B order" }] });
    await answer(pendingB[2], { status: "success", spaces: [{ code: "B", name: "B space" }] });
    noAccount(container.textContent, "B");
  } finally {
    await act(async () => { root.unmount(); });
    document.body.removeChild(container);
  }
});
