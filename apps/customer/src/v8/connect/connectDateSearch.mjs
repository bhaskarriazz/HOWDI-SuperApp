import { normalizeGlobalSearchQuery, parseGlobalSearchDirectRoute } from "../../globalSearchK5B.js";

const families = { posts: "post", articles: "article", vibes: "vibe" };
const presets = ["yesterday", "last7", "last30", "custom"];
const DAY = 86400000;

function calendarDate(value) {
  if (!/^(19\d\d|[2-9]\d{3})-\d\d-\d\d$/.test(value ?? "")) return NaN;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date : NaN;
}

export function dateSearchPath({ type, date, from, to, creator, query, timeZone }) {
  if (!Object.hasOwn(families, type)) throw new Error("Choose Posts, Articles or Vibes.");
  const handle = (creator ?? "").trim().replace(/^@/, "").toLowerCase();
  if (creator?.trim() && (!/^[a-z0-9._]{3,30}$/.test(handle) || /^\d+$/.test(handle.replace(/[._]/g, "")))) {
    throw new Error("Enter an exact public creator handle.");
  }
  if (!date && !handle) throw new Error("Choose a date range or enter a creator handle.");
  if (date && !presets.includes(date)) throw new Error("Choose a valid date range.");
  const q = normalizeGlobalSearchQuery(query);
  if (q && (q.length < 2 || q.length > 80)) throw new Error("Enter 2 to 80 search characters.");
  const params = new URLSearchParams({ type, limit: "20", time_zone: timeZone || "UTC" });
  if (date) params.set("date", date);
  if (date === "custom") {
    const a = calendarDate(from), b = calendarDate(to);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a || b - a >= 366 * DAY) {
      throw new Error("Choose a valid start and end date covering at most 366 days.");
    }
    params.set("from", from);
    params.set("to", to);
  }
  if (handle) params.set("creator", `@${handle}`);
  if (q) params.set("q", q);
  return `/api/search?${params}`;
}

export async function readDateSearchPage(api, path, cursor, signal) {
  const request = cursor ? `${path}&${new URLSearchParams({ cursor })}` : path;
  const response = await api(request, { method: "GET", cache: "no-store", signal });
  if (response?.status === "error") throw Object.assign(new Error("Date search failed."), { code: response.code });
  const type = new URLSearchParams(path.split("?")[1]).get("type");
  const basis = type === "vibes" ? "published_at" : "created_at";
  const next = response?.next_cursor;
  const validCursor = typeof next === "string" && next.length > 0 && next !== cursor;
  if (response?.status !== "success" || response.type !== type || response.timestamp_basis !== basis
      || !Array.isArray(response.results) || typeof response.has_more !== "boolean"
      || (response.has_more ? !validCursor : next !== null)) {
    throw Object.assign(new Error("Date search response unavailable."), { code: "DATE_SEARCH_UNAVAILABLE" });
  }
  const routes = new Set();
  const rows = response.results.flatMap((item) => {
    if (!item || item.type !== families[type]) return [];
    const target = parseGlobalSearchDirectRoute(item.route);
    if (!target || target.kind !== item.type || target.key !== item.public_key || !Number.isFinite(Date.parse(item.date_at))) return [];
    if (routes.has(target.route)) return [];
    routes.add(target.route);
    const title = [item.title, item.text_excerpt, item.caption].find((value) => typeof value === "string" && value.trim());
    return [{
      route: target.route, kind: target.kind, publicKey: target.key, dateAt: item.date_at,
      title: title || (type === "vibes" ? "Vibe" : type === "articles" ? "Article" : "Post"),
      creator: typeof item.public_username === "string" && /^[a-z0-9._]{3,30}$/.test(item.public_username) ? item.public_username : "",
    }];
  });
  return { rows, nextCursor: next, basis };
}
