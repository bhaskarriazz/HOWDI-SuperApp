"use strict";

const dns = require("node:dns").promises;
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const { URL } = require("node:url");

const MAX_READER_BYTES = 500_000;
const MAX_SEARCH_BYTES = 256_000;
const READER_DEADLINE_MS = 15_000;
const SEARCH_DEADLINE_MS = 6_000;
const PRIVATE_V4 = [
  [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8],
  [0xa9fe0000, 16], [0xac100000, 12], [0xc0000000, 24], [0xc0000200, 24],
  [0xc0586300, 24], [0xc0a80000, 16], [0xc6120000, 15], [0xc6336400, 24],
  [0xcb007100, 24], [0xe0000000, 4], [0xf0000000, 4],
];

function ipv4Number(address) {
  const parts = address.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return parts.reduce((value, part) => ((value << 8) | Number(part)) >>> 0, 0);
}

function inV4Range(address, base, bits) {
  const value = ipv4Number(address);
  if (value === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (base & mask);
}

function ipv6Groups(address) {
  const value = address.toLowerCase().split("%")[0];
  if (!value || value.includes("%")) return null;
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parseHalf = (part) => part ? part.split(":").map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? Number.parseInt(x, 16) : NaN)) : [];
  const left = parseHalf(halves[0]);
  const right = parseHalf(halves[1] || "");
  if ([...left, ...right].some((x) => !Number.isInteger(x))) return null;
  const fill = 8 - left.length - right.length;
  if ((halves.length === 1 && fill !== 0) || (halves.length === 2 && fill < 1)) return null;
  const groups = [...left, ...Array(fill).fill(0), ...right];
  return groups.length === 8 ? groups : null;
}

function publicIp(address) {
  const family = net.isIP(address);
  if (family === 4) return !PRIVATE_V4.some(([base, bits]) => inV4Range(address, base, bits));
  if (family !== 6) return false;
  const g = ipv6Groups(address);
  if (!g) return false;
  // Conservative: only globally assigned unicast space, excluding protocol,
  // transition and documentation ranges. This also rejects mapped IPv4.
  const globalUnicast = (g[0] & 0xe000) === 0x2000;
  const protocolAssignment = g[0] === 0x2001 && g[1] <= 0x01ff;
  const documentation = (g[0] === 0x2001 && g[1] === 0x0db8) || (g[0] === 0x3fff && (g[1] & 0xfff0) === 0);
  const transition = g[0] === 0x2002;
  return globalUnicast && !protocolAssignment && !documentation && !transition;
}

function normalizeHost(hostname) {
  return String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

function isPrivateHost(hostname) {
  const host = normalizeHost(hostname);
  if (!host || /[%\s/@\\]/.test(host)) return true;
  if (["localhost", "instance-data", "metadata.google.internal"].includes(host) ||
      /\.(localhost|local|internal|lan|home|corp)$/.test(host)) return true;
  const family = net.isIP(host);
  if (family) return !publicIp(host);
  // Reject numeric/address-like host forms that a resolver might interpret as
  // legacy IPv4, and require a normal DNS name for all other destinations.
  if (/^[0-9.]+$/.test(host) || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return true;
  return false;
}

async function resolvePublic(hostname, lookup = dns.lookup) {
  const host = normalizeHost(hostname);
  if (isPrivateHost(host)) throw Object.assign(new Error("Private network destinations are blocked"), { code: "SSRF_BLOCKED" });
  const family = net.isIP(host);
  const records = family ? [{ address: host, family }] : await lookup(host, { all: true, verbatim: true });
  const addresses = Array.isArray(records) ? records : [records];
  if (!addresses.length || addresses.some((record) => !record || !publicIp(record.address))) {
    throw Object.assign(new Error("Destination resolves to a non-public address"), { code: "SSRF_BLOCKED" });
  }
  return addresses;
}

function validateDestination(raw) {
  let parsed;
  try { parsed = new URL(String(raw || "")); }
  catch { throw Object.assign(new Error("Valid HTTP(S) URL required"), { code: "INVALID_URL" }); }
  if (!/^https?:$/.test(parsed.protocol)) throw Object.assign(new Error("Only HTTP(S) URLs are allowed"), { code: "INVALID_PROTOCOL" });
  if (parsed.username || parsed.password) throw Object.assign(new Error("URLs containing credentials are not allowed"), { code: "URL_CREDENTIALS_BLOCKED" });
  const standardPort = parsed.protocol === "https:" ? "443" : "80";
  if (parsed.port && parsed.port !== standardPort) throw Object.assign(new Error("Only the standard port for this web protocol is allowed"), { code: "URL_PORT_BLOCKED" });
  const hostname = normalizeHost(parsed.hostname);
  if (isPrivateHost(hostname)) throw Object.assign(new Error("Private network destinations are blocked"), { code: "SSRF_BLOCKED" });
  return { parsed, hostname };
}

function requestWithDeadline(client, options, { deadlineMs, maxBytes, headers }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      err ? reject(err) : resolve(value);
    };
    const req = client.request(options, (res) => {
      const statusCode = Number(res.statusCode || 0);
      if (statusCode < 200 || statusCode >= 300) {
        res.resume();
        finish(Object.assign(new Error("Upstream returned a non-success status"), { code: "UPSTREAM_HTTP_ERROR", statusCode }));
        return;
      }
      const declaredLength = Number(res.headers["content-length"] || 0);
      if (declaredLength > maxBytes) {
        res.destroy();
        finish(Object.assign(new Error("Upstream response exceeded the size limit"), { code: "RESPONSE_TOO_LARGE" }));
        return;
      }
      const chunks = [];
      let total = 0;
      res.on("data", (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          res.destroy();
          finish(Object.assign(new Error("Upstream response exceeded the size limit"), { code: "RESPONSE_TOO_LARGE" }));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => finish(null, { statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", (err) => finish(err));
    });
    const timer = setTimeout(() => {
      req.destroy();
      finish(Object.assign(new Error("Upstream request deadline exceeded"), { code: "UPSTREAM_TIMEOUT" }));
    }, deadlineMs);
    req.on("error", (err) => finish(err));
    if (headers) for (const [key, value] of Object.entries(headers)) req.setHeader(key, value);
    req.end();
  });
}

async function safeReaderRequest(parsed, lookup = dns.lookup) {
  const port = parsed.port ? Number(parsed.port) : (parsed.protocol === "https:" ? 443 : 80);
  const addresses = await resolvePublic(parsed.hostname, lookup);
  const client = parsed.protocol === "https:" ? https : http;
  const pinnedLookup = (_host, options, callback) => {
    if (typeof options === "function") { callback = options; options = {}; }
    if (options && options.all) return callback(null, addresses.map((x) => ({ address: x.address, family: x.family })));
    callback(null, addresses[0].address, addresses[0].family);
  };
  return requestWithDeadline(client, {
    protocol: parsed.protocol,
    hostname: normalizeHost(parsed.hostname),
    port,
    path: `${parsed.pathname}${parsed.search}`,
    method: "GET",
    lookup: pinnedLookup,
    servername: net.isIP(normalizeHost(parsed.hostname)) ? undefined : normalizeHost(parsed.hostname),
    headers: {
      "User-Agent": "HOWDI-SmartView/1.0 (+https://howdi.in)",
      Accept: "text/html,application/xhtml+xml,text/plain",
      "Accept-Encoding": "identity",
      Connection: "close",
    },
  }, { deadlineMs: READER_DEADLINE_MS, maxBytes: MAX_READER_BYTES });
}

function cleanText(value) {
  return String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<(iframe|object|embed|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(n, 16))))
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ").trim();
}

function extractReader(parsed, body) {
  const titleRaw = body.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || "";
  const title = cleanText(titleRaw).slice(0, 240) || normalizeHost(parsed.hostname);
  const bodyMatch = body.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
  const sourceBody = bodyMatch ? bodyMatch[1] : body;
  const paragraphs = [];
  const paragraph = /<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi;
  let match;
  while ((match = paragraph.exec(body)) && paragraphs.length < 15) {
    const text = cleanText(match[1]);
    if (text.length >= 40) paragraphs.push(text.slice(0, 1200));
  }
  const plain = paragraphs.length ? paragraphs : cleanText(sourceBody).slice(0, 8000);
  if (!plain.length) return { ok: false, error: "NO_READABLE_CONTENT", message: "This page did not provide readable text." };
  const domain = normalizeHost(parsed.hostname);
  return {
    ok: true,
    url: parsed.href,
    domain,
    title,
    content: paragraphs.length ? paragraphs : [plain],
    summary: "Reader text was extracted from the requested page; no generated summary is included.",
    citations: [`[${title}](${parsed.href}) — Source: ${domain}`],
  };
}

async function smartViewIdentity(req, res, getSessionUserFromRequest) {
  let user = null;
  try { user = await getSessionUserFromRequest(req); } catch { /* fail closed */ }
  if (!user) {
    res.status(401).json({ ok: false, error: "SESSION_REQUIRED", message: "Sign in to use SmartView." });
    return null;
  }
  return user;
}

function registerSmartViewRoutes(app, { getSessionUserFromRequest, lookup = dns.lookup, searchKey = () => process.env.BRAVE_SEARCH_API_KEY } = {}) {
  if (!app || typeof app.get !== "function" || typeof getSessionUserFromRequest !== "function") {
    throw new TypeError("SmartView routes require the existing router and session resolver");
  }

  app.get("/api/v8/smartview/search", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!(await smartViewIdentity(req, res, getSessionUserFromRequest))) return;
    const q = String(req.query.q || "").trim().slice(0, 300);
    if (!q) return res.status(400).json({ ok: false, error: "EMPTY_QUERY", message: "Query string required." });
    const apiKey = String(searchKey() || "").trim();
    if (!apiKey) return res.status(503).json({ ok: false, status: "unconfigured", unconfigured: true, error: "SEARCH_NOT_CONFIGURED", message: "Live web search is not configured on this host. Direct URL navigation remains available." });
    try {
      const target = new URL("https://api.search.brave.com/res/v1/web/search");
      target.searchParams.set("q", q);
      target.searchParams.set("count", "5");
      const upstream = await requestWithDeadline(https, {
        protocol: "https:", hostname: "api.search.brave.com", port: 443,
        path: `${target.pathname}${target.search}`, method: "GET",
        headers: { Accept: "application/json", "Accept-Encoding": "identity", "X-Subscription-Token": apiKey, "User-Agent": "HOWDI-SmartView/1.0" },
      }, { deadlineMs: SEARCH_DEADLINE_MS, maxBytes: MAX_SEARCH_BYTES });
      const payload = JSON.parse(upstream.body);
      const results = (payload.web?.results || []).slice(0, 5).flatMap((item) => {
        try {
          const url = new URL(String(item.url || ""));
          if (!/^https?:$/.test(url.protocol) || url.username || url.password) return [];
          return [{ title: String(item.title || url.hostname).slice(0, 200), url: url.href, domain: normalizeHost(url.hostname), snippet: String(item.description || "").slice(0, 500) }];
        } catch { return []; }
      });
      return res.json({ ok: true, provider: "Brave Search", query: q, results, attribution: "Search results provided by Brave Search" });
    } catch (error) {
      const status = error.code === "UPSTREAM_TIMEOUT" ? 504 : error.code === "RESPONSE_TOO_LARGE" ? 502 : 502;
      return res.status(status).json({ ok: false, error: error.code || "SEARCH_PROVIDER_ERROR", message: "The configured search provider did not return usable results." });
    }
  });

  app.get("/api/v8/smartview/reader", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!(await smartViewIdentity(req, res, getSessionUserFromRequest))) return;
    let destination;
    try { destination = validateDestination(req.query.url); }
    catch (error) {
      const status = error.code === "SSRF_BLOCKED" || error.code === "URL_CREDENTIALS_BLOCKED" || error.code === "URL_PORT_BLOCKED" ? 403 : 400;
      return res.status(status).json({ ok: false, error: error.code || "INVALID_URL", message: error.message });
    }
    try {
      const result = await safeReaderRequest(destination.parsed, lookup);
      return res.json(extractReader(destination.parsed, result.body));
    } catch (error) {
      const blocked = error.code === "SSRF_BLOCKED";
      const status = blocked ? 403 : error.code === "UPSTREAM_TIMEOUT" ? 504 : 502;
      return res.status(status).json({ ok: false, error: blocked ? "SSRF_BLOCKED" : error.code || "READER_UNAVAILABLE", message: blocked ? "Access to a non-public network address is prohibited." : "This page could not be read safely; try opening it in your external browser." });
    }
  });
}

module.exports = { isPrivateHost, publicIp, resolvePublic, validateDestination, extractReader, registerSmartViewRoutes };
