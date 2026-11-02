// SmartView — pure, on-device logic (no network). Nothing here fetches a page: SmartView has no page-reading backend yet.
export const SV_KEY = "howdi.zen.smartview";
export const EMPTY = () => ({ tabs: [], history: [], collections: [{ name: "Saved links", links: [] }], saveHistory: true, clearOnExit: false });
const PRIV_V4 = [/^10\./, /^127\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./];
const DOWNLOAD_EXT = /\.(apk|exe|msi|dmg|zip|rar|7z|iso)$/i;
const HOWDI_OK = /(^|\.)howdi\.in$/i;
const LOOKALIKE = /(hpay|howdi|upi|paytm|phonepe|gpay)/i;

export function isPrivateHost(h) {
  const host = String(h || "").toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host === "::1" || /^f[cd][0-9a-f]{2}:/.test(host) || PRIV_V4.some((r) => r.test(host));
}
// -> { kind:"empty"|"search"|"url", url?, host?, verdict:"ok"|"blocked"|"unsafe"|"unsupported", reasons:[{icon,title,sub}] }
export function classify(input) {
  const raw = String(input || "").trim().slice(0, 2000);
  if (!raw) return { kind: "empty", verdict: "ok", reasons: [] };
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme && !/^https?$/i.test(scheme[1]) && !/^[^/]*:\d+/.test(raw)) return { kind: "url", url: raw, host: scheme[1].toLowerCase() + ":", verdict: "blocked", reasons: [{ icon: "alert", title: "Not a web page", sub: `"${scheme[1].toLowerCase()}:" links can run code or open apps, so SmartView won't open them` }] };
  if (/\s/.test(raw) || !/[.:]/.test(raw)) return { kind: "search", q: raw, verdict: "ok", reasons: [] };
  let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return { kind: "search", q: raw, verdict: "ok", reasons: [] }; }
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") && !isPrivateHost(host) && !/^\[/.test(u.host)) return { kind: "search", q: raw, verdict: "ok", reasons: [] };
  const base = { kind: "url", url: u.href, host, path: u.pathname, reasons: [] };
  if (u.username || u.password) return { ...base, verdict: "unsafe", reasons: [{ icon: "alert", title: "Hides where it really goes", sub: "The address contains a name and password before the site" }] };
  if (isPrivateHost(host)) return { ...base, verdict: "blocked", reasons: [{ icon: "lock", title: "Private-network address", sub: "SmartView blocks addresses like 192.168.1.1 so pages can't reach devices on your Wi-Fi" }] };
  if (LOOKALIKE.test(host) && !HOWDI_OK.test(host)) return { ...base, verdict: "unsafe", reasons: [{ icon: "copy", title: "Looks like HOWDI or a payment app", sub: "The name copies HPay or a payment brand but isn't a HOWDI address" }, { icon: "lock", title: "Asks for PIN?", sub: "HOWDI never asks for your HPay PIN" }] };
  if (u.protocol === "http:") return { ...base, verdict: "unsafe", reasons: [{ icon: "lock", title: "Not encrypted", sub: "This address uses http, so what you type can be read on the way" }] };
  if (DOWNLOAD_EXT.test(u.pathname)) return { ...base, verdict: "unsupported", reasons: [{ icon: "download", title: "Downloads", sub: "SmartView can't download files yet" }] };
  return { ...base, verdict: "ok" };
}
export const titleOf = (c) => (c.host ? c.host.replace(/^www\./, "") : String(c.q || ""));
export const addHistory = (st, c, now = Date.now()) => (st.saveHistory && c.kind === "url" ? { ...st, history: [{ url: c.url, title: titleOf(c), at: now }, ...st.history.filter((h) => h.url !== c.url)].slice(0, 100) } : st);
export const openTab = (st, c, priv = false, id = String(Date.now())) => ({ ...st, tabs: [...st.tabs, { id, url: c.url || "", title: titleOf(c) || "New tab", priv }].slice(0, 20) });
export const closeTab = (st, id) => ({ ...st, tabs: st.tabs.filter((t) => t.id !== id) });
export const saveLink = (st, name, link) => ({ ...st, collections: st.collections.map((c) => (c.name === name && !c.links.some((l) => l.url === link.url) ? { ...c, links: [link, ...c.links] } : c)) });
export const newCollection = (st, name) => { const n = String(name || "").trim().slice(0, 40); return n && !st.collections.some((c) => c.name === n) ? { ...st, collections: [...st.collections, { name: n, links: [] }] } : st; };
export const sanitise = (v) => {
  const e = EMPTY(); if (!v || typeof v !== "object") return e; const a = (x) => (Array.isArray(x) ? x : []);
  const cols = a(v.collections).filter((c) => c && c.name).map((c) => ({ name: String(c.name), links: a(c.links) }));
  return { ...e, saveHistory: v.saveHistory !== false, clearOnExit: v.clearOnExit === true, tabs: a(v.tabs).filter((t) => t && typeof t.url === "string"), history: a(v.history).filter((h) => h && typeof h.url === "string"), collections: cols.length ? cols : e.collections };
};
