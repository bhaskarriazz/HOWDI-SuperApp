// SmartView — pure, on-device logic, security classifications, and SSRF boundary guards.
// Enforces strict protocol validation, private-network filtering, content sanitization, and per-account session isolation.

export const SV_KEY = "howdi.zen.smartview";
export const getSvKey = (viewerKey) => (viewerKey && viewerKey !== "guest" ? `${SV_KEY}:${viewerKey}` : SV_KEY);

export const EMPTY = () => ({
  tabs: [],
  history: [],
  collections: [{ name: "Saved links", links: [] }],
  saveHistory: true,
  clearOnExit: false,
});

const PRIV_V4_PATTERNS = [
  /^10\./,                          // 10.0.0.0/8
  /^127\./,                         // 127.0.0.0/8 (loopback)
  /^192\.168\./,                    // 192.168.0.0/16
  /^169\.254\./,                    // 169.254.0.0/16 (link-local / cloud metadata)
  /^172\.(1[6-9]|2\d|3[01])\./,     // 172.16.0.0/12
  /^0\./,                           // 0.0.0.0/8
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // 100.64.0.0/10 (CGNAT)
  /^198\.(1[89])\./,                // 198.18.0.0/15 (benchmarking)
];

const DOWNLOAD_EXT = /\.(apk|exe|msi|dmg|zip|rar|7z|iso|tar|gz|bin|deb|rpm)$/i;
const HOWDI_OK = /(^|\.)howdi\.in$/i;
const LOOKALIKE = /(hpay|howdi|upi|paytm|phonepe|gpay)/i;

/** Strict IP and Private-Network SSRF Detection */
export function isPrivateHost(h) {
  const host = String(h || "").toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (!host) return false;

  // Named local and internal domains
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

  // IPv6 loopback, link-local, and unique-local
  if (
    host === "::1" ||
    host === "::" ||
    /^fe[89ab][0-9a-f]:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return true;
  }

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  const mappedMatch = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mappedMatch) {
    return isPrivateHost(mappedMatch[1]);
  }

  // Pure integer / decimal IP notation (e.g. 2130706433 = 127.0.0.1)
  if (/^\d+$/.test(host)) {
    const num = parseInt(host, 10);
    if (!isNaN(num) && num >= 0 && num <= 4294967295) {
      const o1 = (num >>> 24) & 255;
      const o2 = (num >>> 16) & 255;
      const o3 = (num >>> 8) & 255;
      const o4 = num & 255;
      return isPrivateHost(`${o1}.${o2}.${o3}.${o4}`);
    }
  }

  // Hexadecimal notation (e.g. 0x7f000001)
  if (/^0x[0-9a-f]+$/i.test(host)) {
    const num = parseInt(host, 16);
    if (!isNaN(num) && num >= 0 && num <= 4294967295) {
      const o1 = (num >>> 24) & 255;
      const o2 = (num >>> 16) & 255;
      const o3 = (num >>> 8) & 255;
      const o4 = num & 255;
      return isPrivateHost(`${o1}.${o2}.${o3}.${o4}`);
    }
  }

  // Standard dotted-decimal IPv4 checks
  if (PRIV_V4_PATTERNS.some((r) => r.test(host))) {
    return true;
  }

  // Multicast & Broadcast/Reserved (224.0.0.0/4 and 240.0.0.0/4)
  const octets = host.split(".").map(Number);
  if (octets.length === 4 && octets.every((o) => !isNaN(o) && o >= 0 && o <= 255)) {
    if (octets[0] >= 224) return true; // 224-255 multicast/reserved
  }

  return false;
}

/**
 * Classify input into:
 * { kind: "empty"|"search"|"url", url?, host?, path?, verdict: "ok"|"blocked"|"unsafe"|"unsupported", reasons: [{icon,title,sub}], q? }
 */
export function classify(input) {
  const raw = String(input || "").trim().slice(0, 2000);
  if (!raw) return { kind: "empty", verdict: "ok", reasons: [] };

  // Explicit non-web scheme detection (javascript, data, file, blob, etc.)
  const schemeMatch = raw.match(/^([a-z][a-z0-9+.-]*):/i);
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1]) && !/^[^/]*:\d+/.test(raw)) {
    const sc = schemeMatch[1].toLowerCase();
    return {
      kind: "url",
      url: raw,
      host: `${sc}:`,
      verdict: "blocked",
      reasons: [
        {
          icon: "alert",
          title: "Not a web page",
          sub: `"${sc}:" links can run code or open local files, so SmartView blocks them for your safety.`,
        },
      ],
    };
  }

  // Text queries containing whitespace or missing dots/colons are treated as search (unless localhost)
  if (/\s/.test(raw) || (!raw.includes(".") && !raw.includes(":") && raw.toLowerCase() !== "localhost")) {
    return { kind: "search", q: raw, verdict: "ok", reasons: [] };
  }

  // Attempt URL parse
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { kind: "search", q: raw, verdict: "ok", reasons: [] };
  }

  const host = u.hostname.toLowerCase();

  // If host has no dot, is not a private IP, and is not IPv6 bracketed, treat as search
  if (!host.includes(".") && !isPrivateHost(host) && !/^\[/.test(u.host)) {
    return { kind: "search", q: raw, verdict: "ok", reasons: [] };
  }

  const base = { kind: "url", url: u.href, host, path: u.pathname, reasons: [] };

  // 1. Embedded credentials check
  if (u.username || u.password) {
    return {
      ...base,
      verdict: "unsafe",
      reasons: [
        {
          icon: "alert",
          title: "Hides where it really goes",
          sub: "The address contains embedded user credentials before the site name.",
        },
      ],
    };
  }

  // 2. SSRF / Private-network host block
  if (isPrivateHost(host)) {
    return {
      ...base,
      verdict: "blocked",
      reasons: [
        {
          icon: "lock",
          title: "Private-network address",
          sub: "SmartView blocks local and private IP addresses so web pages cannot access devices on your internal network.",
        },
      ],
    };
  }

  // 3. Phishing and lookalike domain detection
  if (LOOKALIKE.test(host) && !HOWDI_OK.test(host)) {
    return {
      ...base,
      verdict: "unsafe",
      reasons: [
        {
          icon: "copy",
          title: "Looks like HOWDI or a payment app",
          sub: "The name copies HPay or a payment brand but is not an authorized HOWDI domain.",
        },
        {
          icon: "lock",
          title: "Asks for PIN?",
          sub: "HOWDI never asks for your HPay PIN or bank credentials.",
        },
      ],
    };
  }

  // 4. Unencrypted HTTP transport warning
  if (u.protocol === "http:") {
    return {
      ...base,
      verdict: "unsafe",
      reasons: [
        {
          icon: "lock",
          title: "Not encrypted",
          sub: "This address uses unencrypted HTTP, so information you send or receive may be intercepted.",
        },
      ],
    };
  }

  // 5. Binary file download detection
  if (DOWNLOAD_EXT.test(u.pathname)) {
    return {
      ...base,
      verdict: "unsupported",
      reasons: [
        {
          icon: "download",
          title: "Downloads",
          sub: "SmartView does not execute or download binary packages inside HOWDI. Open in your default browser instead.",
        },
      ],
    };
  }

  return { ...base, verdict: "ok" };
}

export const titleOf = (c) => (c?.host ? c.host.replace(/^www\./, "") : String(c?.q || "New tab"));

export const addHistory = (st, c, now = Date.now()) => {
  if (!st.saveHistory || c.kind !== "url") return st;
  return {
    ...st,
    history: [
      { url: c.url, title: titleOf(c), at: now },
      ...st.history.filter((h) => h.url !== c.url),
    ].slice(0, 100),
  };
};

export const openTab = (st, c, priv = false, id = String(Date.now())) => ({
  ...st,
  tabs: [
    ...st.tabs,
    { id, url: c?.url || "", title: titleOf(c) || (priv ? "Private tab" : "New tab"), priv },
  ].slice(0, 20),
});

export const closeTab = (st, id) => ({
  ...st,
  tabs: st.tabs.filter((t) => t.id !== id),
});

export const purgePrivateTabs = (st) => ({
  ...st,
  tabs: st.tabs.filter((t) => !t.priv),
});

export const saveLink = (st, name, link) => ({
  ...st,
  collections: st.collections.map((c) =>
    c.name === name && !c.links.some((l) => l.url === link.url)
      ? { ...c, links: [link, ...c.links] }
      : c
  ),
});

export const newCollection = (st, name) => {
  const n = String(name || "").trim().slice(0, 40);
  return n && !st.collections.some((c) => c.name === n)
    ? { ...st, collections: [...st.collections, { name: n, links: [] }] }
    : st;
};

export const sanitise = (v) => {
  const e = EMPTY();
  if (!v || typeof v !== "object") return e;
  const a = (x) => (Array.isArray(x) ? x : []);
  const cols = a(v.collections)
    .filter((c) => c && c.name)
    .map((c) => ({ name: String(c.name), links: a(c.links).filter((l) => l && l.url) }));
  return {
    ...e,
    saveHistory: v.saveHistory !== false,
    clearOnExit: v.clearOnExit === true,
    tabs: a(v.tabs).filter((t) => t && typeof t.url === "string"),
    history: a(v.history).filter((h) => h && typeof h.url === "string"),
    collections: cols.length ? cols : e.collections,
  };
};

/** HTML Sanitization for Reader View and Article Previews */
export function sanitizeHtml(html = "") {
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

/** Estimated Reading Time in minutes */
export function estimateReadTime(text = "") {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** Format Citation for Spark Grounding and Research Exports */
export function formatCitation(url = "", title = "", domain = "") {
  const d = domain || (url ? new URL(url).hostname.replace(/^www\./, "") : "Web");
  const t = title || d;
  return `[${t}](${url}) — Source: ${d}`;
}

/** Domain category helper for Source Lens */
export function classifyDomainType(host = "") {
  const h = String(host || "").toLowerCase();
  if (/\.gov(\.|\/|$)|nic\.in$/i.test(h)) return { kind: "gov", label: "Official Government Portal" };
  if (/\.edu(\.|\/|$)|ac\.in$/i.test(h)) return { kind: "edu", label: "Academic / University" };
  if (/(thehindu|bbc|reuters|ndtv|indianexpress|livemint|timesofindia)/i.test(h)) return { kind: "news", label: "News & Media" };
  if (/(wikipedia\.org|britannica\.com)/i.test(h)) return { kind: "ref", label: "Reference & Encyclopedia" };
  return { kind: "web", label: "General Website" };
}
