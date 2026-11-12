// HOWDI SmartView P0 Completion & Security Regression Test Suite
// Validates:
//   1. Multi-layer SSRF protections (loopbacks, RFC1918, link-local metadata, CGNAT, multicast, IPv6, dword/hex IP notations, internal TLDs)
//   2. Protocol scheme whitelist (http/https only; blocks javascript:, data:, file:, blob:)
//   3. Credential stripping & lookalike detection (blocks user:pass@host, hpay phishing domains; preserves real howdi domains)
//   4. Binary download detection (.apk, .exe, .dmg, .zip -> unsupported)
//   5. Per-account session isolation & private tab purging
//   6. Reader view utilities (read time, domain classification, citation generation, HTML sanitization)
//   7. SmartView API & Spark grounding contracts (honest failure when unconfigured, no synthetic fabrication)
//   8. Navigation route resolution in zenRoutes.js
//   9. Backend proxy route definitions & SSRF safety in backend/smartview/smartview-routes.cjs

import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const svDir = path.join(here, "../src/v8/zen/spark/smartview");
const logicPath = path.join(svDir, "svLogic.mjs");
const apiPath = path.join(svDir, "smartviewApi.js");
const routesPath = path.join(here, "../src/v8/zen/zenRoutes.js");
const backendProxyPath = path.join(here, "../../../backend/smartview/smartview-routes.cjs");

const L = await import(pathToFileURL(logicPath).href);
const API = await import(pathToFileURL(apiPath).href);
const { routeSpark, routeLegacyArea } = await import(pathToFileURL(routesPath).href);

// -------------------------------------------------------------------------------------------------- 1. Multi-Layer SSRF Protections
test("SSRF Protection: Block loopback and local hostnames", () => {
  const loopbacks = ["localhost", "127.0.0.1", "127.0.0.2", "127.255.255.254", "0.0.0.0", "router.local", "server.internal"];
  for (const host of loopbacks) {
    assert.equal(L.isPrivateHost(host), true, `Loopback ${host} must be blocked`);
    const c = L.classify(host);
    assert.equal(c.verdict, "blocked", `classify(${host}) must be verdict: blocked`);
  }
});

test("SSRF Protection: Block RFC1918 private subnets (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)", () => {
  const privates = [
    "10.0.0.1", "10.254.254.254",
    "172.16.0.1", "172.20.10.5", "172.31.255.254",
    "192.168.0.1", "192.168.1.100", "192.168.254.254"
  ];
  for (const ip of privates) {
    assert.equal(L.isPrivateHost(ip), true, `Private IP ${ip} must be blocked`);
    assert.equal(L.classify(ip).verdict, "blocked", `classify(${ip}) must be blocked`);
  }

  // Public IP boundary checks (should NOT be flagged as private)
  const publics = ["172.32.0.1", "172.15.255.255", "8.8.8.8", "1.1.1.1", "142.250.190.46"];
  for (const ip of publics) {
    assert.equal(L.isPrivateHost(ip), false, `Public IP ${ip} must not be flagged private`);
  }
});

test("SSRF Protection: Block Cloud Metadata & Link-Local (169.254.0.0/16)", () => {
  const metadata = ["169.254.169.254", "169.254.0.1", "169.254.254.254", "metadata.google.internal"];
  for (const target of metadata) {
    assert.equal(L.isPrivateHost(target), true, `Metadata target ${target} must be blocked`);
    assert.equal(L.classify(target).verdict, "blocked", `classify(${target}) must be blocked`);
  }
});

test("SSRF Protection: Block Carrier-Grade NAT (100.64.0.0/10) and Multicast (224.0.0.0/4)", () => {
  const cgnat = ["100.64.0.1", "100.100.1.1", "100.127.255.254"];
  for (const ip of cgnat) {
    assert.equal(L.isPrivateHost(ip), true, `CGNAT ${ip} must be blocked`);
  }
  const multicast = ["224.0.0.1", "239.255.255.250", "240.0.0.1", "255.255.255.255"];
  for (const ip of multicast) {
    assert.equal(L.isPrivateHost(ip), true, `Multicast/Reserved ${ip} must be blocked`);
  }
});

test("SSRF Protection: Block IPv6 private, loopback, and IPv4-mapped notation", () => {
  const ipv6Targets = [
    "::1",
    "[::1]",
    "fe80::1",
    "fc00::1",
    "fd00::1234",
    "::ffff:127.0.0.1",
    "::ffff:192.168.1.1",
    "::ffff:169.254.169.254"
  ];
  for (const target of ipv6Targets) {
    assert.equal(L.isPrivateHost(target), true, `IPv6 target ${target} must be blocked`);
  }
});

test("SSRF Protection: Block Decimal (dword) and Hex IP bypass representations", () => {
  // 127.0.0.1 as dword: 2130706433, as hex: 0x7f000001
  // 169.254.169.254 as dword: 2852039166, as hex: 0xa9fea9fe
  // 192.168.1.1 as dword: 3232235777, as hex: 0xc0a80101
  const bypasses = ["2130706433", "0x7f000001", "2852039166", "0xa9fea9fe", "3232235777", "0xc0a80101"];
  for (const bypass of bypasses) {
    assert.equal(L.isPrivateHost(bypass), true, `Encoded IP bypass ${bypass} must be blocked`);
  }
});

// -------------------------------------------------------------------------------------------------- 2. Scheme & Protocol Whitelist
test("Scheme Validation: Whitelist http and https; block dangerous schemes", () => {
  const safe = ["https://example.com", "http://example.com", "thehindu.com", "gov.in"];
  for (const s of safe) {
    const c = L.classify(s);
    assert.notEqual(c.verdict, "blocked", `${s} should not be blocked for scheme`);
  }

  const dangerous = [
    "javascript:alert(1)",
    "data:text/html,<html>malicious</html>",
    "file:///etc/passwd",
    "blob:https://example.com/uuid",
    "vbscript:msgbox(1)"
  ];
  for (const d of dangerous) {
    const c = L.classify(d);
    assert.equal(c.verdict, "blocked", `Scheme ${d} must be blocked`);
  }
});

// -------------------------------------------------------------------------------------------------- 3. Credentials & Phishing / Lookalike Detection
test("Phishing & Credentials: Block embedded user:pass and lookalike domains", () => {
  const creds = "https://admin:secret123@example.com/account";
  assert.equal(L.classify(creds).verdict, "unsafe", "Embedded credentials must be flagged unsafe");

  const lookalikes = [
    "hpay-refund-help.xyz",
    "howdi-kyc-verify.live",
    "secure-login-howdi.net",
    "evil-howdi.in.attacker.com"
  ];
  for (const l of lookalikes) {
    assert.equal(L.classify(l).verdict, "unsafe", `Lookalike ${l} must be classified unsafe`);
  }

  // Real HOWDI domains must be safe
  const legitimate = ["howdi.in", "hpay.howdi.in", "spark.howdi.in", "telanganatourism.gov.in"];
  for (const legit of legitimate) {
    assert.equal(L.classify(legit).verdict, "ok", `Legitimate domain ${legit} must be ok`);
  }
});

// -------------------------------------------------------------------------------------------------- 4. Binary Download Detection
test("Download Protection: Detect binary file extensions as unsupported", () => {
  const binaries = [
    "https://example.com/app.apk",
    "https://example.com/installer.exe",
    "https://example.com/setup.msi",
    "https://example.com/archive.zip",
    "https://example.com/archive.tar.gz",
    "https://example.com/software.dmg"
  ];
  for (const b of binaries) {
    const c = L.classify(b);
    assert.equal(c.verdict, "unsupported", `Binary download ${b} must be classified unsupported`);
  }

  const normalPages = ["https://example.com/index.html", "https://example.com/news/tech", "https://example.com/article.php"];
  for (const p of normalPages) {
    assert.equal(L.classify(p).verdict, "ok", `Web page ${p} must be ok`);
  }
});

// -------------------------------------------------------------------------------------------------- 5. Session Isolation & Private Tab Purging
test("Session Isolation: Scoped storage keys per user/session and private tab purging", () => {
  assert.equal(L.getSvKey("guest"), "howdi.zen.smartview");
  assert.equal(L.getSvKey("session:boundary_123"), "howdi.zen.smartview:session:boundary_123");
  assert.equal(L.getSvKey("user:anjali"), "howdi.zen.smartview:user:anjali");

  let state = L.EMPTY();
  state = L.openTab(state, { url: "https://thehindu.com", host: "thehindu.com" }, false, "pub-1");
  state = L.openTab(state, { url: "https://secret.example.com", host: "secret.example.com" }, true, "priv-1");

  assert.equal(state.tabs.length, 2);
  assert.equal(state.tabs[0].priv, false);
  assert.equal(state.tabs[1].priv, true);

  // Purging private tabs removes priv-1 while keeping pub-1
  const purged = L.purgePrivateTabs(state);
  assert.equal(purged.tabs.length, 1);
  assert.equal(purged.tabs[0].id, "pub-1");
});

// -------------------------------------------------------------------------------------------------- 6. Reader Utilities & HTML Sanitization
test("Reader Mode: Read time calculation, domain classification, citation, and sanitization", () => {
  // Read time
  const sampleText = new Array(400).fill("word").join(" ");
  assert.equal(L.estimateReadTime(sampleText, 200), 2);
  assert.equal(L.estimateReadTime("", 200), 1);

  // Domain classification
  assert.equal(L.classifyDomainType("bbc.co.uk").kind, "news");
  assert.equal(L.classifyDomainType("telangana.gov.in").kind, "gov");
  assert.equal(L.classifyDomainType("mit.edu").kind, "edu");
  assert.equal(L.classifyDomainType("en.wikipedia.org").kind, "ref");
  assert.equal(L.classifyDomainType("random-site.xyz").kind, "web");

  // Citations
  const cite = L.formatCitation("https://example.com/guide", "Beginner Guide", "example.com");
  assert.ok(cite.includes("[Beginner Guide]"));
  assert.ok(cite.includes("(https://example.com/guide)"));

  // Sanitization
  const dirty = `<div>Hello<script>alert(1)</script><p onclick="hack()">Safe</p><iframe src="bad"></iframe></div>`;
  const clean = L.sanitizeHtml(dirty);
  assert.ok(!clean.includes("<script>"), "Scripts must be stripped");
  assert.ok(!clean.includes("onclick"), "Event handlers must be stripped");
  assert.ok(!clean.includes("<iframe>"), "Iframe tags must be stripped");
  assert.ok(clean.includes("Hello"), "Safe text must be preserved");
});

// -------------------------------------------------------------------------------------------------- 7. SmartView API & Spark Grounding Bridge
test("API & Spark Grounding Contract: Clean bridge without synthetic fabrication", async () => {
  // Empty query returns error object
  const emptyRes = await API.searchWeb(null, "   ");
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.error, "EMPTY_QUERY");

  // Grounding bridge produces structured format
  const mockResults = {
    ok: true,
    query: "telangana monuments",
    attribution: "Brave Web Search",
    results: [
      { title: "Charminar History", url: "https://telangana.gov.in/charminar", snippet: "Historical monument in Hyderabad." },
      { title: "Golconda Fort", url: "https://tourism.gov.in/golconda", snippet: "Fortress in Hyderabad." }
    ]
  };
  const grounded = API.groundSparkWithWeb("telangana monuments", mockResults);
  assert.equal(grounded.query, "telangana monuments");
  assert.equal(grounded.attribution, "Brave Web Search");
  assert.equal(grounded.citations.length, 2);
  assert.ok(grounded.groundingPrompt.includes("Charminar History"));
  assert.ok(grounded.groundingPrompt.includes("https://telangana.gov.in/charminar"));

  // fetchReaderContent blocks SSRF before fetch
  const blockedRes = await API.fetchReaderContent(null, "http://127.0.0.1:8080/secret");
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.error, "URL_BLOCKED");
});

// -------------------------------------------------------------------------------------------------- 8. Route Resolution in zenRoutes.js
test("Navigation Route Resolution: zenRoutes.js maps smartview and spark properly", () => {
  const svDirect = routeSpark("smartview");
  assert.equal(svDirect.zen.area, "spark");
  assert.equal(svDirect.zen.screen, "SV01");

  const svWithUrl = routeSpark("smartview https://telangana.gov.in");
  assert.equal(svWithUrl.zen.area, "spark");
  assert.equal(svWithUrl.zen.screen, "SV01");
  assert.equal(svWithUrl.zen.params.q, "https://telangana.gov.in");

  const svReader = routeSpark("sv03 https://telangana.gov.in/news");
  assert.equal(svReader.zen.area, "spark");
  assert.equal(svReader.zen.screen, "SV03");
  assert.equal(svReader.zen.params.url, "https://telangana.gov.in/news");

  const legacyArea = routeLegacyArea("smartview", "https://telangana.gov.in");
  assert.equal(legacyArea.zen.area, "spark");
  assert.equal(legacyArea.zen.screen, "SV01");
});

// -------------------------------------------------------------------------------------------------- 9. Backend Proxy Module Safety & Isolation
test("Backend Proxy Isolation: Verify smartview-routes.cjs exists and is exportable", () => {
  assert.ok(fs.existsSync(backendProxyPath), "backend/smartview/smartview-routes.cjs must exist");
  const content = fs.readFileSync(backendProxyPath, "utf8");
  assert.ok(content.includes("registerSmartViewRoutes"), "Proxy must export registerSmartViewRoutes");
  assert.ok(content.includes("/api/v8/smartview/search"), "Proxy must define /api/v8/smartview/search");
  assert.ok(content.includes("/api/v8/smartview/reader"), "Proxy must define /api/v8/smartview/reader");
  assert.ok(content.includes("BRAVE_SEARCH_API_KEY"), "Proxy must reference BRAVE_SEARCH_API_KEY");
  assert.ok(content.includes("isPrivateHost"), "Proxy must contain isPrivateHost SSRF check");
});
