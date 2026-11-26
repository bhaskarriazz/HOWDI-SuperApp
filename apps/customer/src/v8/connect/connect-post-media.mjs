const MEDIA_GALLERY_LIMIT = 6;

const isSafeRasterData = (value) => /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(String(value || ""));
const isSafeVideoData = (value) => /^data:video\/[a-z0-9.+-]+;base64,/i.test(String(value || ""));
const isSafeHttps = (value) => {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
};
const isImageSource = (value) => isSafeRasterData(value) || isSafeHttps(value);

/**
 * Normalize ordinary Connect post media for the post's existing media slot.
 * Stories and Vibes use their own viewers and are intentionally not handled here.
 */
export function connectPostMediaItems(post) {
  if (!post || typeof post !== "object") return [];

  const items = [];
  const primary = String(post.media_data || "").trim();
  const primaryType = String(post.media_type || "").trim().toLowerCase();
  if (primary && (isSafeVideoData(primary) || (primaryType.startsWith("video/") && isSafeHttps(primary)))) {
    items.push({ src: primary, type: "video" });
  } else if (isImageSource(primary)) {
    items.push({ src: primary, type: "image" });
  }

  const maxItems = MEDIA_GALLERY_LIMIT + items.length;
  const seen = new Set(items.map((item) => item.src));
  const gallery = Array.isArray(post.media_gallery) ? post.media_gallery : [];
  for (const candidate of gallery) {
    if (items.length >= maxItems) break;
    const src = typeof candidate === "string" ? candidate.trim() : "";
    if (!src || !isSafeRasterData(src) || seen.has(src)) continue;
    seen.add(src);
    items.push({ src, type: "image" });
  }

  return items;
}
