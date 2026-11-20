const CONTENT_CODES = Object.freeze({
  post: { path: "posts", pattern: /^PST-[0-9A-F]{12}$/ },
  article: { path: "articles", pattern: /^ART-[0-9A-F]{12}$/ },
  story: { path: "stories", pattern: /^STY-[0-9A-F]{12}$/ },
  vibe: { path: "vibes", pattern: /^VIBE-\d{6,}$/ },
});

export function contentShareUrl(kind, publicCode, origin) {
  const definition = Object.prototype.hasOwnProperty.call(CONTENT_CODES, kind) ? CONTENT_CODES[kind] : null;
  if (!definition || typeof publicCode !== "string" || !definition.pattern.test(publicCode)) return null;

  try {
    const base = new URL(origin);
    if (base.protocol !== "http:" && base.protocol !== "https:") return null;
    return new URL(`/${definition.path}/${encodeURIComponent(publicCode)}`, base.origin).toString();
  } catch {
    return null;
  }
}
