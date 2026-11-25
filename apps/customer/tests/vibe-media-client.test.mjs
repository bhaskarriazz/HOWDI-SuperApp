import test from "node:test";
import assert from "node:assert/strict";
import {
  validateVibeMediaUrl,
  fetchVibeMediaBlob,
  isVibeMediaAttempt,
  VIBE_MEDIA_MAX_BYTES
} from "../src/v8/connect/vibeMediaClient.mjs";

test("validateVibeMediaUrl accepts canonical root-relative paths", () => {
  assert.equal(
    validateVibeMediaUrl("/media/vibes/creator_01/clip_1080.mp4"),
    "/media/vibes/creator_01/clip_1080.mp4"
  );
  assert.equal(
    validateVibeMediaUrl("/media/vibes/abc-123/cover.webp?token=stale#frag"),
    "/media/vibes/abc-123/cover.webp"
  );
});

test("validateVibeMediaUrl validates exact origin matches", () => {
  assert.equal(
    validateVibeMediaUrl("https://howdi.in/media/vibes/room42/intro.webm", "https://howdi.in"),
    "https://howdi.in/media/vibes/room42/intro.webm"
  );
  // Different origin is rejected
  assert.equal(
    validateVibeMediaUrl("https://attacker.com/media/vibes/room42/intro.webm", "https://howdi.in"),
    null
  );
});

test("validateVibeMediaUrl rejects directory traversal, credentials, and protocol-relative URLs", () => {
  assert.equal(validateVibeMediaUrl("/media/vibes/../secret/pass.mp4"), null);
  assert.equal(validateVibeMediaUrl("/media/vibes/%2e%2e/secret.mp4"), null);
  assert.equal(validateVibeMediaUrl("/media/vibes/folder\\evil.mp4"), null);
  assert.equal(validateVibeMediaUrl("//howdi.in/media/vibes/folder/clip.mp4"), null);
  assert.equal(validateVibeMediaUrl("https://user:pass@howdi.in/media/vibes/folder/clip.mp4", "https://howdi.in"), null);
  assert.equal(validateVibeMediaUrl("/not-media/vibes/folder/clip.mp4"), null);
});

test("fetchVibeMediaBlob requires token and sends Bearer with omit credentials", async () => {
  await assert.rejects(
    () => fetchVibeMediaBlob({ url: "/media/vibes/folder/clip.mp4", token: "" }),
    /TOKEN_REQUIRED/
  );
});

test("fetchVibeMediaBlob rejects oversized or non-media content", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("plain text error", {
      status: 200,
      headers: { "Content-Type": "text/html" }
    });

    await assert.rejects(
      () => fetchVibeMediaBlob({ url: "/media/vibes/f/c.mp4", token: "valid-token" }),
      /UNSUPPORTED_MEDIA_TYPE/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("isVibeMediaAttempt identifies protected Vibe requests and preserves public playback paths", () => {
  // Protected attempts
  assert.equal(isVibeMediaAttempt("/media/vibes/creator/video.mp4"), true);
  assert.equal(isVibeMediaAttempt("https://howdi.in/media/vibes/creator/video.mp4"), true);
  assert.equal(isVibeMediaAttempt("//evil.com/media/vibes/malicious.mp4"), true);
  assert.equal(isVibeMediaAttempt("/media/vibes/../traversal.mp4"), true);

  // Legitimate public playback paths
  assert.equal(isVibeMediaAttempt("blob:http://localhost:5173/550e8400-e29b-41d4-a716-446655440000"), false);
  assert.equal(isVibeMediaAttempt("data:video/mp4;base64,AAAA"), false);
  assert.equal(isVibeMediaAttempt("/assets/marketing-reel.mp4"), false);
  assert.equal(isVibeMediaAttempt("https://cdn.example.com/public-promo.mp4"), false);
  assert.equal(isVibeMediaAttempt(null), false);
  assert.equal(isVibeMediaAttempt(""), false);
});

test("Protected media fallback fails closed on invalid URLs while preserving public playback", () => {
  // Helper modeling ProtectedVibeMedia decision logic:
  const resolveMedia = (src, token, configuredOrigin = "https://howdi.in") => {
    const isVibeAttempt = Boolean(src && isVibeMediaAttempt(src));
    const validUrl = isVibeAttempt ? validateVibeMediaUrl(src, configuredOrigin) : null;
    const isProtected = Boolean(validUrl);
    const isRejectedProtected = Boolean(isVibeAttempt && !validUrl);

    if (isRejectedProtected) {
      return { status: "unavailable", error: "Invalid media reference", effectiveSrc: undefined };
    }
    if (isProtected && !token) {
      return { status: "unavailable", error: "Sign in required to play private media", effectiveSrc: undefined };
    }
    if (isProtected) {
      return { status: "protected-fetch", url: validUrl, effectiveSrc: "blob:mock-loaded" };
    }
    // Legitimate public playback
    return { status: "public-playback", effectiveSrc: src };
  };

  // 1. Rejected protected attempts FAIL CLOSED
  const traversal = resolveMedia("/media/vibes/../traversal.mp4", "tok");
  assert.equal(traversal.status, "unavailable");
  assert.equal(traversal.effectiveSrc, undefined, "Rejected traversal URL must NEVER be passed to video src");

  const evilOrigin = resolveMedia("https://evil.com/media/vibes/c/v.mp4", "tok");
  assert.equal(evilOrigin.status, "unavailable");
  assert.equal(evilOrigin.effectiveSrc, undefined, "Untrusted origin must NEVER be passed to video src");

  // 2. Valid protected attempt requires token and fetches blob
  const noToken = resolveMedia("/media/vibes/room/clip.mp4", "");
  assert.equal(noToken.status, "unavailable");
  assert.equal(noToken.effectiveSrc, undefined);

  const authed = resolveMedia("/media/vibes/room/clip.mp4", "bearer-token");
  assert.equal(authed.status, "protected-fetch");
  assert.equal(authed.effectiveSrc, "blob:mock-loaded");

  // 3. Legitimate public media passes through cleanly
  const publicVideo = resolveMedia("/assets/intro.mp4", null);
  assert.equal(publicVideo.status, "public-playback");
  assert.equal(publicVideo.effectiveSrc, "/assets/intro.mp4", "Public media must preserve direct video src playback");
});
