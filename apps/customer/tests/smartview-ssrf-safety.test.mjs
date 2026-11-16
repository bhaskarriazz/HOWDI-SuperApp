import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SV_DIR = path.resolve(__dirname, "../src/v8/zen/spark/smartview");

const { classify, isPrivateHost, EMPTY, addHistory, openTab, closeTab, saveLink, newCollection } = await import(
  pathToFileURL(path.join(SV_DIR, "svLogic.mjs")).href
);
const { searchWeb, openOut, groundSparkWithWeb } = await import(
  pathToFileURL(path.join(SV_DIR, "smartviewApi.js")).href
);

test("SSRF Protection: Blocks loopback, private networks, link-local metadata and non-http schemes", () => {
  const blockedTargets = [
    "127.0.0.1",
    "http://127.0.0.1:8080",
    "10.0.0.1",
    "http://10.254.1.1",
    "192.168.1.1",
    "https://192.168.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "169.254.169.254", // AWS/cloud metadata service
    "http://169.254.169.254/latest/meta-data/",
    "localhost",
    "http://localhost:3000",
    "router.local",
    "http://[::1]/",
    "javascript:alert(1)",
    "data:text/html,<h1>bad</h1>",
    "file:///etc/passwd",
  ];

  for (const target of blockedTargets) {
    const res = classify(target);
    assert.equal(
      res.verdict,
      "blocked",
      `Target "${target}" must be blocked as SSRF / private / dangerous scheme`
    );
  }
});

test("Credential Embedding and Lookalike Protection", () => {
  assert.equal(classify("https://user:password@example.com").verdict, "unsafe");
  assert.equal(classify("http://example.com").verdict, "unsafe"); // plain http insecure
  assert.equal(classify("hpay-refund-help.xyz").verdict, "unsafe");
  assert.equal(classify("hpay.howdi.in").verdict, "ok"); // legitimate howdi domain
  assert.equal(classify("https://telanganatourism.gov.in").verdict, "ok");
});

test("SmartView Session-isolated Tabs, History & Collections", () => {
  let s = EMPTY();
  const siteA = classify("thehindu.com");
  const siteB = classify("bbc.com");

  // History tracking
  s = addHistory(s, siteA, 1000);
  assert.equal(s.history.length, 1);
  s = addHistory(s, siteA, 2000); // re-visit moves instead of duplicate
  assert.equal(s.history.length, 1);
  s = addHistory(s, siteB, 3000);
  assert.equal(s.history.length, 2);

  // Private tab leaves no history
  s = openTab(s, { url: "https://secret.com", host: "secret.com" }, true, "priv-1");
  assert.equal(s.tabs.length, 1);
  assert.equal(s.tabs[0].priv, true);
  assert.equal(s.history.length, 2, "Private tab must not add to history");
  s = closeTab(s, "priv-1");
  assert.equal(s.tabs.length, 0);

  // Collections deduplication
  s = saveLink(s, "Saved links", { url: siteA.url, title: "The Hindu" });
  s = saveLink(s, "Saved links", { url: siteA.url, title: "The Hindu" });
  assert.equal(s.collections[0].links.length, 1);
});

test("Paid Search & AI Providers Remain Disabled by Default", async () => {
  const fakeCtx = {
    api: async () => ({ ok: false, status: "unconfigured", error: "SEARCH_NOT_CONFIGURED" }),
  };

  const res = await searchWeb(fakeCtx, "weather today");
  assert.equal(res.ok, false);
  assert.equal(res.error, "SEARCH_NOT_CONFIGURED");
  assert.ok(
    res.message.includes("preview mode") || res.message.includes("not configured"),
    "Must report truthful unconfigured preview state"
  );
});

test("Spark Grounding Bridge generates safe markdown citations without network calls", () => {
  const fakeSearchResult = {
    ok: true,
    results: [
      { title: "Article One", url: "https://example.com/one", domain: "example.com", snippet: "Snippet one" },
    ],
  };

  const grounded = groundSparkWithWeb("test query", fakeSearchResult);
  assert.ok(grounded !== null);
  assert.equal(grounded.citations.length, 1);
  assert.equal(grounded.citations[0].markdown, "[Article One](https://example.com/one)");
  assert.ok(grounded.groundingPrompt.includes("Current Web Grounding"));
});
