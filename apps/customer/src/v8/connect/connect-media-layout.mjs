const MAX_DIMENSION = 32768;

/** Validate intrinsic media dimensions before using them to size feed content. */
export function mediaAspectRatio(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0 || w > MAX_DIMENSION || h > MAX_DIMENSION) return null;
  const ratio = w / h;
  if (!Number.isFinite(ratio) || ratio < 0.05 || ratio > 20) return null;
  return Math.round(ratio * 10000) / 10000;
}

/** Prefer validated API metadata, then measure the loaded browser media. */
export function mediaAspectRatioFromPost(post) {
  const metadata = post?.media_metadata || post?.media_dimensions || {};
  return mediaAspectRatio(
    post?.media_width ?? post?.mediaWidth ?? metadata.width,
    post?.media_height ?? post?.mediaHeight ?? metadata.height,
  );
}
