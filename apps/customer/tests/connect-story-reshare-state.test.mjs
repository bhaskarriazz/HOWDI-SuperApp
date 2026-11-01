// Test suite for Q-005 Story Reshare State & Invariants
// Verifies SHA-256 test vectors, validation precedence, audience intersection, expiry, and nested guard

import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_AUDIENCES,
  RESHARE_CODES,
  computeCanonicalFingerprint,
  validateResharePayload,
  checkNestedReshare,
  evaluateAudienceIntersection,
  calculateReshareExpiry,
} from "../src/v8/connect/story-reshare-state.mjs";

test("Canonical Fingerprint: exact match with four deterministic R3-R2 / R3-R3 vectors", () => {
  const expectedVectors = {
    "Everyone": "02fbfdf80b0e0e8502b33bfbf5c2b82b04379ba96ecb2023705d62914bb5e74a",
    "Friends": "626b6af1ae13f5dd102878a82165c8593f28ac1721312d59255d2e074a8e3e94",
    "Close friends": "5fb6217142a50833a64844102fbba359996b4faa7003f30285c80f846ff931a2",
    "Only me": "590f718d276712fc2049abda21d5a5a47ceb809b8f91685eb1bd176dd2a35200",
  };

  for (const [audience, expectedHash] of Object.entries(expectedVectors)) {
    const computed = computeCanonicalFingerprint(audience);
    assert.equal(computed, expectedHash, `Hash mismatch for audience ${audience}`);
  }
});

test("Validation Precedence: Priority 1 - Unauthenticated request fails closed with 401", () => {
  const result = validateResharePayload(null, {
    audience: "Everyone",
    client_key: "key-123",
    mentions: ["@someone"],
    extra: "bad",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.equal(result.code, RESHARE_CODES.UNAUTHORIZED);
});

test("Validation Precedence: Priority 2 - Mentions presence overrides unknown field, invalid audience, and invalid key", () => {
  const session = { id: 101, username: "alice" };
  // mentions present with all other errors simultaneously
  const result = validateResharePayload(session, {
    mentions: [],
    unknown_prop: "forbidden",
    audience: "invalid_audience",
    client_key: "",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, RESHARE_CODES.MENTIONS_NOT_ALLOWED);
});

test("Validation Precedence: Priority 2 - mentions null still triggers MENTIONS_NOT_ALLOWED_ON_RESHARE", () => {
  const session = { id: 101, username: "alice" };
  const result = validateResharePayload(session, {
    mentions: null,
    audience: "Everyone",
    client_key: "key-123",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, RESHARE_CODES.MENTIONS_NOT_ALLOWED);
});

test("Validation Precedence: Priority 3 - Unknown property overrides invalid audience and invalid key", () => {
  const session = { id: 101, username: "alice" };
  const result = validateResharePayload(session, {
    source_type: "FORGED_TYPE",
    audience: "invalid_audience",
    client_key: "",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, RESHARE_CODES.UNKNOWN_FIELD);
});

test("Validation Precedence: Priority 4 - Invalid audience overrides missing client_key", () => {
  const session = { id: 101, username: "alice" };
  const result = validateResharePayload(session, {
    audience: "SuperPublic",
    client_key: "",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, RESHARE_CODES.INVALID_AUDIENCE);
});

test("Validation Precedence: Priority 5 - Missing or empty client_key fails with INVALID_CLIENT_KEY", () => {
  const session = { id: 101, username: "alice" };
  const result = validateResharePayload(session, {
    audience: "Everyone",
    client_key: "   ",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, RESHARE_CODES.INVALID_CLIENT_KEY);
});

test("Validation Success: Valid body returns ok with computed fingerprint", () => {
  const session = { id: 101, username: "alice" };
  const result = validateResharePayload(session, {
    audience: "Friends",
    client_key: "client-uuid-999",
  });
  assert.equal(result.ok, true);
  assert.equal(result.audience, "Friends");
  assert.equal(result.client_key, "client-uuid-999");
  assert.equal(result.fingerprint, "626b6af1ae13f5dd102878a82165c8593f28ac1721312d59255d2e074a8e3e94");
});

test("Nested Reshare Guard: detects and rejects reshare copies as source", () => {
  assert.equal(checkNestedReshare({ id: 1, content: "Original" }), false);
  assert.equal(checkNestedReshare({ id: 2, is_reshare: true }), true);
  assert.equal(checkNestedReshare({ id: 3, source_type: "STORY_COPY" }), true);
  assert.equal(checkNestedReshare({ id: 4, origin_story_id: 1 }), true);
  assert.equal(checkNestedReshare({ id: 5, origin_key: "origin_hash_1" }), true);
});

test("Dynamic Audience Intersection: evaluates both source and resharer predicates", () => {
  // Scenario 1: Source is Friends, Reshare is Everyone
  // Viewer who is friend of source -> CAN view
  assert.equal(
    evaluateAudienceIntersection({
      sourceAudience: "Friends",
      reshareAudience: "Everyone",
      viewerId: 202,
      sourceOwnerId: 101,
      resharerId: 102,
      viewerIsFriendOfSource: true,
      viewerIsFriendOfResharer: false,
    }),
    true
  );

  // Viewer who is NOT friend of source -> CANNOT view (even though reshare is Everyone)
  assert.equal(
    evaluateAudienceIntersection({
      sourceAudience: "Friends",
      reshareAudience: "Everyone",
      viewerId: 203,
      sourceOwnerId: 101,
      resharerId: 102,
      viewerIsFriendOfSource: false,
      viewerIsFriendOfResharer: true,
    }),
    false
  );

  // Scenario 2: Source is Everyone, Reshare is Friends
  // Viewer who is NOT friend of resharer -> CANNOT view
  assert.equal(
    evaluateAudienceIntersection({
      sourceAudience: "Everyone",
      reshareAudience: "Friends",
      viewerId: 203,
      sourceOwnerId: 101,
      resharerId: 102,
      viewerIsFriendOfSource: false,
      viewerIsFriendOfResharer: false,
    }),
    false
  );

  // Scenario 3: Source Close friends, Reshare Close friends
  // Viewer is close friend of source ONLY -> CANNOT view
  assert.equal(
    evaluateAudienceIntersection({
      sourceAudience: "Close friends",
      reshareAudience: "Close friends",
      viewerId: 204,
      sourceOwnerId: 101,
      resharerId: 102,
      viewerIsCloseFriendOfSource: true,
      viewerIsCloseFriendOfResharer: false,
    }),
    false
  );

  // Viewer is close friend of BOTH -> CAN view
  assert.equal(
    evaluateAudienceIntersection({
      sourceAudience: "Close friends",
      reshareAudience: "Close friends",
      viewerId: 204,
      sourceOwnerId: 101,
      resharerId: 102,
      viewerIsCloseFriendOfSource: true,
      viewerIsCloseFriendOfResharer: true,
    }),
    true
  );

  // Scenario 4: Blocked in either direction -> CANNOT view
  assert.equal(
    evaluateAudienceIntersection({
      sourceAudience: "Everyone",
      reshareAudience: "Everyone",
      viewerId: 205,
      sourceOwnerId: 101,
      resharerId: 102,
      isBlocked: true,
    }),
    false
  );
});

test("Earlier-of-two Expiry: correctly caps at MIN(source.expires_at, reshare.created_at + 24h)", () => {
  const now = new Date("2026-11-01T12:00:00.000Z");
  
  // Case A: Source expires in 4 hours (earlier than +24h)
  const sourceExpEarly = new Date("2026-11-01T16:00:00.000Z").toISOString();
  const expA = calculateReshareExpiry(sourceExpEarly, now);
  assert.equal(expA, sourceExpEarly);

  // Case B: Source expires in 48 hours (later than +24h)
  const sourceExpLate = new Date("2026-11-03T12:00:00.000Z").toISOString();
  const expB = calculateReshareExpiry(sourceExpLate, now);
  const expected24h = new Date("2026-11-02T12:00:00.000Z").toISOString();
  assert.equal(expB, expected24h);
});
