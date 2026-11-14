export const HOME_SECTIONS = ["forYou", "worksRecommendations", "learnRecommendations", "continueYourJourney", "recommendedCreators", "trendingArticles"];

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function normalizeSection(section) {
  if (!isRecord(section) || typeof section.state !== "string") return { state: "error", items: [] };
  if (section.state === "error" || section.state === "hidden" || section.state === "deferred") return { ...section, items: [], item: null };
  if (section.state === "empty") return { ...section, items: Array.isArray(section.items) ? section.items : [] };
  if (section.state === "ready" && (Array.isArray(section.items) || "item" in section)) {
    return { ...section, items: Array.isArray(section.items) ? section.items : [] };
  }
  return { state: "error", items: [] };
}

export function normalizeHomeSections(payload, keys = HOME_SECTIONS) {
  if (!isRecord(payload) || payload.status !== "success" || !isRecord(payload.sections)) {
    throw new Error("Home feed response was empty or invalid.");
  }
  return Object.fromEntries(keys.map((key) => [key, normalizeSection(payload.sections[key])]));
}

export async function readHomeSections(api, keys = HOME_SECTIONS, options = {}) {
  const payload = await api(`/api/connect/home?sections=${keys.join(",")}`, options);
  return normalizeHomeSections(payload, keys);
}

export async function fetchHomeSections({ apiBase = "", keys = HOME_SECTIONS, headers = {}, signal, fetchImpl = fetch }) {
  const base = String(apiBase || "").replace(/\/+$/, "");
  const response = await fetchImpl(`${base}/api/connect/home?sections=${keys.join(",")}`, {
    signal,
    headers: { Accept: "application/json", ...headers },
    cache: "no-store",
  });
  let payload = null;
  try { payload = await response.json(); } catch { /* Invalid and empty bodies are reported below. */ }
  if (!response.ok) {
    const error = new Error(payload?.message || `Home feed request failed (HTTP ${response.status}).`);
    error.status = response.status;
    error.code = payload?.code;
    throw error;
  }
  return normalizeHomeSections(payload, keys);
}
