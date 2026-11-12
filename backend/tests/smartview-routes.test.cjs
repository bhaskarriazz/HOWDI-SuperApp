"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const SmartView = require("../smartview/smartview-routes.cjs");

test("SmartView rejects non-public literals, legacy numeric hosts, credentials and non-web ports", () => {
  for (const host of ["localhost", "localhost.", "x.local", "127.0.0.1", "127.1", "2130706433", "0x7f000001", "0177.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.1.1", "[::1]", "[fe80::1]", "[fc00::1]", "[::ffff:127.0.0.1]"]) {
    assert.equal(SmartView.isPrivateHost(host), true, `${host} must be rejected`);
  }
});

test("SmartView destination validation rejects embedded credentials and nonstandard ports", () => {
  assert.throws(() => SmartView.validateDestination("https://alice:secret@example.com"), { code: "URL_CREDENTIALS_BLOCKED" });
  assert.throws(() => SmartView.validateDestination("http://example.com:8080/path"), { code: "URL_PORT_BLOCKED" });
  assert.throws(() => SmartView.validateDestination("file:///etc/passwd"), { code: "INVALID_PROTOCOL" });
  assert.equal(SmartView.validateDestination("https://example.com/read").parsed.hostname, "example.com");
});

test("DNS resolution fails closed for mixed public/private answers and pins only checked public answers", async () => {
  const mixed = async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "10.0.0.4", family: 4 },
  ];
  await assert.rejects(SmartView.resolvePublic("reader.example", mixed), { code: "SSRF_BLOCKED" });

  const publicOnly = async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
  ];
  const records = await SmartView.resolvePublic("reader.example", publicOnly);
  assert.deepEqual(records.map((x) => x.address), ["93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"]);
});

test("Reader returns actual extracted text or an explicit empty state, never fabricated content", () => {
  const parsed = new URL("https://reader.example/story");
  const empty = SmartView.extractReader(parsed, "<html><head><title>Example</title></head><body><script>not readable</script></body></html>");
  assert.equal(empty.ok, false);
  assert.equal(empty.error, "NO_READABLE_CONTENT");
  assert.equal("content" in empty, false);

  const article = SmartView.extractReader(parsed, "<title>Story</title><p>This is actual source text that is long enough to be included in the reader output.</p>");
  assert.equal(article.ok, true);
  assert.match(article.content[0], /actual source text/);
  assert.match(article.citations[0], /reader\.example/);
});

test("SmartView endpoints require a Customer session and report missing search provider honestly", async () => {
  const routes = {};
  let dnsCalls = 0;
  SmartView.registerSmartViewRoutes({ get: (p, handler) => { routes[p] = handler; } }, {
    getSessionUserFromRequest: async (req) => req.user || null,
    searchKey: () => "",
    lookup: async () => { dnsCalls++; return [{ address: "93.184.216.34", family: 4 }]; },
  });
  const response = () => ({
    headers: {}, statusCode: 200, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; this.writableEnded = true; return this; },
  });
  const search = routes["/api/v8/smartview/search"];
  const reader = routes["/api/v8/smartview/reader"];
  assert.ok(search && reader);

  const guest = response();
  await search({ query: { q: "test" } }, guest);
  assert.equal(guest.statusCode, 401);
  assert.equal(guest.body.error, "SESSION_REQUIRED");

  const notConfigured = response();
  await search({ user: { id: 1 }, query: { q: "test" } }, notConfigured);
  assert.equal(notConfigured.statusCode, 503);
  assert.equal(notConfigured.body.error, "SEARCH_NOT_CONFIGURED");
  assert.equal(notConfigured.body.unconfigured, true);
  assert.equal("results" in notConfigured.body, false);

  const privateReader = response();
  await reader({ user: { id: 1 }, query: { url: "http://169.254.169.254/latest/meta-data" } }, privateReader);
  assert.equal(privateReader.statusCode, 403);
  assert.equal(privateReader.body.error, "SSRF_BLOCKED");
  assert.equal(dnsCalls, 0, "blocked private literals must not reach DNS or outbound HTTP");
});

test("Canonical backend mounts the session-bound SmartView routes", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.match(source, /registerSmartViewRoutes\(app,\s*\{\s*getSessionUserFromRequest\s*\}\)/);
});

test("Aurora provides a normal-navigation entry to SmartView; Reader UI does not invent unavailable source", () => {
  const aurora = fs.readFileSync(path.join(__dirname, "../../apps/customer/src/v8/zen/spark/SparkAurora.jsx"), "utf8");
  const api = fs.readFileSync(path.join(__dirname, "../../apps/customer/src/v8/zen/spark/smartview/smartviewApi.js"), "utf8");
  const reader = fs.readFileSync(path.join(__dirname, "../../apps/customer/src/v8/zen/spark/smartview/SmartView.jsx"), "utf8");
  assert.match(aurora, /Open SmartView/);
  assert.match(aurora, /openZen\?\.\("spark", "SV01"\)/);
  assert.match(api, /READER_UNAVAILABLE/);
  assert.match(reader, /No page summary is available/);
  assert.match(reader, /Readable text is unavailable/);
  assert.doesNotMatch(api, /Verified source on/);
});
