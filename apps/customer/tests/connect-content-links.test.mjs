import test from "node:test";
import assert from "node:assert/strict";
import { contentShareUrl } from "../src/v8/connect/contentLinks.mjs";

test("builds canonical public content links", () => {
  const origin = "https://howdi.example/some/path";
  assert.equal(contentShareUrl("post", "PST-0123456789AB", origin), "https://howdi.example/posts/PST-0123456789AB");
  assert.equal(contentShareUrl("article", "ART-0123456789AB", origin), "https://howdi.example/articles/ART-0123456789AB");
  assert.equal(contentShareUrl("story", "STY-0123456789AB", origin), "https://howdi.example/stories/STY-0123456789AB");
  assert.equal(contentShareUrl("vibe", "VIBE-000001", origin), "https://howdi.example/vibes/VIBE-000001");
});

test("does not construct public links from internal IDs or invalid origins", () => {
  assert.equal(contentShareUrl("vibe", "123", "https://howdi.example"), null);
  assert.equal(contentShareUrl("post", "123", "https://howdi.example"), null);
  assert.equal(contentShareUrl("story", "STY-0123456789ab", "https://howdi.example"), null);
  assert.equal(contentShareUrl("vibe", "VIBE-000001", "javascript:alert(1)"), null);
  assert.equal(contentShareUrl("unknown", "VIBE-000001", "https://howdi.example"), null);
  assert.equal(contentShareUrl("__proto__", "VIBE-000001", "https://howdi.example"), null);
});
