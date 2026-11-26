export const SPARK_NEWS_REGIONS = Object.freeze([
  ["world", "World", "latest world news"],
  ["india", "India", "latest India news"],
  ["telangana", "Telangana", "latest Telangana news"],
  ["local", "Local", ""],
]);

export function newsQueryFor(region, locality = "") {
  const selected = SPARK_NEWS_REGIONS.find(([key]) => key === region);
  if (!selected) return "";
  return region === "local" ? (locality.trim() ? `latest news ${locality.trim().slice(0, 80)}` : "") : selected[2];
}

export function normalizeCommunityArticles(payload) {
  const section = payload?.sections?.trendingArticles;
  if (payload?.status !== "success" || !section || !["ready", "empty"].includes(section.state) || !Array.isArray(section.items)) {
    throw new Error(section?.state === "error" ? "Community articles are temporarily unavailable." : "The article response was incomplete.");
  }
  return section.items.filter((item) => item?.type === "article"
    && /^ART-[0-9A-F]{12}$/.test(item.public_key || "")
    && item.route === `/articles/${item.public_key}`);
}

export function safeArticleCover(url) {
  if (typeof url !== "string" || url.length > 16384) return "";
  return /^(https?:\/\/[^\s"'<>\\]+|\/(?!\/)[^\s"'<>\\]*|data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+)$/i.test(url) ? url : "";
}
