import { safeGlobalSearchRoute } from "../../globalSearchK5B.js";

const PROFILE_CONTENT = "/api/connect/profile-content";

export async function loadPrivateSocialActivity(api, signal) {
  const data = await api(PROFILE_CONTENT, { method: "GET", signal });
  if (data?.status !== "success" || !Array.isArray(data.posts) || !Array.isArray(data.saved)) {
    throw new Error("Connect did not return your posts and saves.");
  }
  return {
    posts: activityRows(data.posts, false),
    saved: activityRows(data.saved, true),
  };
}

function activityRows(items, saved) {
  const seen = new Set();
  return items.flatMap((item) => {
    // Own draft/scheduled records belong in Post Manager. The saved response
    // already applies current audience and blocking rules on the server.
    if (!item || (item.post_status !== "PUBLISHED" && !(saved && item.post_status === "SCHEDULED"))) return [];
    const kind = item.post_type === "ARTICLE" ? "article" : "post";
    const path = kind === "article" ? "articles" : "posts";
    const route = safeGlobalSearchRoute(`/${path}/${item.public_key}`);
    if (!route || seen.has(route)) return [];
    seen.add(route);
    const createdAt = typeof item.created_at === "string" ? Date.parse(item.created_at) : NaN;
    const title = (item.article_title || item.content || "").toString().trim().replace(/\s+/g, " ").slice(0, 120);
    return [{
      publicKey: item.public_key,
      kind,
      route,
      title: title || (kind === "article" ? "Article" : "Post"),
      createdAt: Number.isFinite(createdAt) ? createdAt : null,
    }];
  });
}

export function filterByPostDate(items, day) {
  if (!day) return items;
  return items.filter(({ createdAt }) => {
    if (createdAt == null) return false;
    const date = new Date(createdAt);
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` === day;
  });
}
