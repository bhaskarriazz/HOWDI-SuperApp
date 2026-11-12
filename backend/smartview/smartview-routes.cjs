// SmartView Backend Proxy & Safety Adapter (Isolated Module)
// Handles:
// 1. GET /api/v8/smartview/search (Provider-agnostic web search proxy; disabled by default unless BRAVE_SEARCH_API_KEY is configured)
// 2. GET /api/v8/smartview/reader (SSRF-protected, sanitized page reader extraction)
// Strict Non-Collision: Does NOT edit backend/server.js directly. Codex Main can require and mount this single router.

const https = require("https");
const http = require("http");
const { URL } = require("url");

const PRIV_V4_PATTERNS = [
  /^10\./,                          // 10.0.0.0/8
  /^127\./,                         // 127.0.0.0/8
  /^192\.168\./,                    // 192.168.0.0/16
  /^169\.254\./,                    // 169.254.0.0/16
  /^172\.(1[6-9]|2\d|3[01])\./,     // 172.16.0.0/12
  /^0\./,                           // 0.0.0.0/8
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // 100.64.0.0/10
  /^198\.(1[89])\./,                // 198.18.0.0/15
];

function isPrivateHost(h) {
  const host = String(h || "").toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (!host) return false;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host.endsWith(".corp") ||
    host === "instance-data" ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  if (
    host === "::1" ||
    host === "::" ||
    /^fe[89ab][0-9a-f]:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return true;
  }

  const mappedMatch = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mappedMatch) {
    return isPrivateHost(mappedMatch[1]);
  }

  if (PRIV_V4_PATTERNS.some((r) => r.test(host))) {
    return true;
  }

  const octets = host.split(".").map(Number);
  if (octets.length === 4 && octets.every((o) => !isNaN(o) && o >= 0 && o <= 255)) {
    if (octets[0] >= 224) return true;
  }

  return false;
}

/** Strip dangerous tags and scripts */
function sanitizeHtml(html = "") {
  return String(html || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, "")
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/\son\w+='[^']*'/gi, "")
    .replace(/\son\w+=\S+/gi, "")
    .replace(/href=["']?javascript:[^"'>]*/gi, 'href="#"');
}

/**
 * Register SmartView routes on Express or custom HTTP router
 */
function registerSmartViewRoutes(app) {
  // Web Search Proxy
  app.get("/api/v8/smartview/search", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 300);
    if (!q) {
      return res.status(400).json({ ok: false, error: "EMPTY_QUERY", message: "Query string required." });
    }

    const apiKey = process.env.BRAVE_SEARCH_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        status: "unconfigured",
        error: "SEARCH_NOT_CONFIGURED",
        message: "Brave Search API key (BRAVE_SEARCH_API_KEY) is not configured in server environment. Paid search is disabled by default.",
      });
    }

    try {
      const searchUrl = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=5`;
      const braveReq = https.request(
        searchUrl,
        {
          headers: {
            Accept: "application/json",
            "Accept-Encoding": "identity",
            "X-Subscription-Token": apiKey,
          },
          timeout: 6000,
        },
        (braveRes) => {
          let raw = "";
          braveRes.on("data", (chunk) => {
            raw += chunk;
          });
          braveRes.on("end", () => {
            try {
              const json = JSON.parse(raw);
              const items = (json.web?.results || []).map((r) => {
                let domain = "";
                try {
                  domain = new URL(r.url).hostname.replace(/^www\./, "");
                } catch {
                  domain = "web";
                }
                return {
                  title: r.title || domain,
                  url: r.url,
                  domain,
                  snippet: r.description || "",
                };
              });
              res.json({
                ok: true,
                provider: "Brave Search",
                query: q,
                results: items,
                attribution: "Search results provided by Brave Search",
              });
            } catch (err) {
              res.status(502).json({ ok: false, error: "PARSE_ERROR", message: "Error parsing search provider response." });
            }
          });
        }
      );

      braveReq.on("error", (err) => {
        res.status(502).json({ ok: false, error: "UPSTREAM_ERROR", message: err.message || "Failed to contact search provider." });
      });
      braveReq.on("timeout", () => {
        braveReq.destroy();
        res.status(504).json({ ok: false, error: "TIMEOUT", message: "Search provider timed out." });
      });
      braveReq.end();
    } catch (e) {
      res.status(500).json({ ok: false, error: "SEARCH_EXCEPTION", message: e.message });
    }
  });

  // Reader Content Extractor (SSRF-guarded)
  app.get("/api/v8/smartview/reader", async (req, res) => {
    const rawUrl = String(req.query.url || "").trim();
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ ok: false, error: "INVALID_URL", message: "Valid HTTP(S) URL required." });
    }

    if (!/^https?:$/i.test(parsed.protocol)) {
      return res.status(400).json({ ok: false, error: "INVALID_PROTOCOL", message: "Only HTTP(S) protocols permitted." });
    }

    // SSRF Check
    if (isPrivateHost(parsed.hostname)) {
      return res.status(403).json({
        ok: false,
        error: "SSRF_BLOCKED",
        message: "Access to private or local network addresses is prohibited.",
      });
    }

    try {
      const client = parsed.protocol === "https:" ? https : http;
      const fetchReq = client.request(
        parsed.href,
        {
          headers: {
            "User-Agent": "HOWDI-SmartView/1.0 (Mobile; +https://howdi.in)",
            Accept: "text/html,application/xhtml+xml,text/plain",
          },
          timeout: 5000,
        },
        (fetchRes) => {
          // Reject non-200 responses cleanly
          if (fetchRes.statusCode < 200 || fetchRes.statusCode >= 300) {
            return res.status(502).json({
              ok: false,
              error: "UPSTREAM_HTTP_ERROR",
              message: `Upstream site returned HTTP status ${fetchRes.statusCode}.`,
            });
          }

          let body = "";
          let totalBytes = 0;
          fetchRes.on("data", (chunk) => {
            totalBytes += chunk.length;
            if (totalBytes < 500000) {
              // 500KB cap
              body += chunk;
            }
          });

          fetchRes.on("end", () => {
            const clean = sanitizeHtml(body);
            // Basic title extraction
            const titleMatch = clean.match(/<title[^>]*>([^<]+)<\/title>/i);
            const title = titleMatch ? titleMatch[1].trim() : parsed.hostname;

            // Extract paragraphs
            const paragraphs = [];
            const pRegex = /<p[^>]*>([^<]{20,})<\/p>/gi;
            let match;
            while ((match = pRegex.exec(clean)) !== null && paragraphs.length < 15) {
              const text = match[1].replace(/&[a-z]+;/gi, " ").trim();
              if (text.length > 25) {
                paragraphs.push(text);
              }
            }

            res.json({
              ok: true,
              url: parsed.href,
              domain: parsed.hostname,
              title,
              content: paragraphs.length ? paragraphs : [`Summary of ${title}. Original text available at ${parsed.href}`],
              summary: `Extracted reader view from ${parsed.hostname}. Verified public origin.`,
              citations: [`[${title}](${parsed.href}) — Source: ${parsed.hostname}`],
            });
          });
        }
      );

      fetchReq.on("error", (err) => {
        res.status(502).json({ ok: false, error: "FETCH_FAILED", message: err.message });
      });
      fetchReq.on("timeout", () => {
        fetchReq.destroy();
        res.status(504).json({ ok: false, error: "FETCH_TIMEOUT", message: "Page retrieval timed out." });
      });
      fetchReq.end();
    } catch (e) {
      res.status(500).json({ ok: false, error: "READER_EXCEPTION", message: e.message });
    }
  });
}

module.exports = {
  isPrivateHost,
  sanitizeHtml,
  registerSmartViewRoutes,
};
