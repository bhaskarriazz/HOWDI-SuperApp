const MEDIA_GALLERY_LIMIT = 6;

const isImageSource = (value) => /^(data:image\/|https?:\/\/)/i.test(String(value || ""));
const isVideoSource = (value) => /^data:video\//i.test(String(value || ""));

/**
 * Normalize ordinary Connect post media for the post's existing media slot.
 * Stories and Vibes use their own viewers and are intentionally not handled here.
 */
export function connectPostMediaItems(post) {
  if (!post || typeof post !== "object") return [];

  const items = [];
  const primary = String(post.media_data || "").trim();
  const primaryType = String(post.media_type || "").trim().toLowerCase();
  if (primary && (primaryType.startsWith("video/") || isVideoSource(primary))) {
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
    if (!src || !/^data:image\//i.test(src) || seen.has(src)) continue;
    seen.add(src);
    items.push({ src, type: "image" });
  }

  return items;
}
