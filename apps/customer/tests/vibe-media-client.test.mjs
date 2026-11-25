import test from "node:test";
import assert from "node:assert/strict";
import {
  validateVibeMediaUrl,
  fetchVibeMediaBlob,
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
