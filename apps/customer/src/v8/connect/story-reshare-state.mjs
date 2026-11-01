// Q-005 Story Reshare State & Validation Logic
// Grounded strictly in the reconstructed Q-005-R3-REBUILD-R3 contract
// Enforces request validation precedence, deterministic SHA-256 canonical fingerprints,
// dynamic audience intersection, earlier-of-two expiry, and nested reshare prevention.

import crypto from "node:crypto";

export const ALLOWED_AUDIENCES = Object.freeze(["Everyone", "Friends", "Close friends", "Only me"]);

export const RESHARE_CODES = Object.freeze({
  UNAUTHORIZED: "UNAUTHORIZED",
  MENTIONS_NOT_ALLOWED: "MENTIONS_NOT_ALLOWED_ON_RESHARE",
  UNKNOWN_FIELD: "UNKNOWN_FIELD",
  INVALID_AUDIENCE: "INVALID_AUDIENCE",
  INVALID_CLIENT_KEY: "INVALID_CLIENT_KEY",
  NESTED_RESHARE_NOT_ALLOWED: "NESTED_RESHARE_NOT_ALLOWED",
  STORY_NOT_FOUND: "STORY_NOT_FOUND",
  IDEMPOTENCY_COLLISION: "IDEMPOTENCY_KEY_COLLISION",
});

/**
 * Computes canonical payload digest (audience only)
 * Fixed UTF-8 whitespace-free format: {"audience":"<value>"}
 * Matches the 4 exact test vectors:
 * - Everyone:      02fbfdf80b0e0e8502b33bfbf5c2b82b04379ba96ecb2023705d62914bb5e74a
 * - Friends:       626b6af1ae13f5dd102878a82165c8593f28ac1721312d59255d2e074a8e3e94
 * - Close friends: 5fb6217142a50833a64844102fbba359996b4faa7003f30285c80f846ff931a2
 * - Only me:       590f718d276712fc2049abda21d5a5a47ceb809b8f91685eb1bd176dd2a35200
 */
export function computeCanonicalFingerprint(audience) {
  const payload = JSON.stringify({ audience });
  return crypto.createHash("sha256").update(Buffer.from(payload, "utf8")).digest("hex");
}

/**
 * Enforces the 5 ordered failure categories per R3-R2 / R3-R3 contract:
 * Priority 1: No authenticated current session -> 401
 * Priority 2: Presence of mentions (including null / []) -> 400 MENTIONS_NOT_ALLOWED_ON_RESHARE
 * Priority 3: Any unknown field -> 400 UNKNOWN_FIELD
 * Priority 4: audience absent or not one of 4 allowed values -> 400 INVALID_AUDIENCE
 * Priority 5: client_key absent or invalid -> 400 INVALID_CLIENT_KEY
 * 
 * Must execute before any Story, copy, or idempotency table reads.
 */
export function validateResharePayload(session, body) {
  // Priority 1: Authentication
  if (!session || (!session.id && !session.user_id && !session.userId)) {
    return {
      ok: false,
      status: 401,
      error: "Please sign in to add this to your story",
      code: RESHARE_CODES.UNAUTHORIZED,
    };
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid request body format",
      code: RESHARE_CODES.UNKNOWN_FIELD,
    };
  }

  // Priority 2: Presence of mentions key (even if null or empty)
  if (Object.prototype.hasOwnProperty.call(body, "mentions")) {
    return {
      ok: false,
      status: 400,
      error: "Mentions are not allowed when resharing a story",
      code: RESHARE_CODES.MENTIONS_NOT_ALLOWED,
    };
  }

  // Priority 3: Any unknown property
  const allowedKeys = new Set(["audience", "client_key"]);
  for (const key of Object.keys(body)) {
    if (!allowedKeys.has(key)) {
      return {
        ok: false,
        status: 400,
        error: `Unknown field: ${key}`,
        code: RESHARE_CODES.UNKNOWN_FIELD,
      };
    }
  }

  // Priority 4: Audience validation
  if (!body.audience || typeof body.audience !== "string" || !ALLOWED_AUDIENCES.includes(body.audience)) {
    return {
      ok: false,
      status: 400,
      error: "Choose a valid audience: Everyone, Friends, Close friends, or Only me",
      code: RESHARE_CODES.INVALID_AUDIENCE,
    };
  }

  // Priority 5: client_key validation
  if (!body.client_key || typeof body.client_key !== "string" || !body.client_key.trim() || body.client_key.length > 128) {
    return {
      ok: false,
      status: 400,
      error: "Valid client_key is required for idempotent reshare",
      code: RESHARE_CODES.INVALID_CLIENT_KEY,
    };
  }

  const fingerprint = computeCanonicalFingerprint(body.audience);
  return {
    ok: true,
    audience: body.audience,
    client_key: body.client_key.trim(),
    fingerprint,
  };
}

/**
 * Checks if target story is already a reshare copy (nested reshare guard)
 */
export function checkNestedReshare(story) {
  if (!story) return false;
  if (story.is_reshare === true || story.source_type === "STORY_COPY" || story.origin_key || story.origin_story_id) {
    return true;
  }
  return false;
}

/**
 * Dynamic Audience Intersection:
 * A viewer can only access the reshare if BOTH:
 * 1) Viewer satisfies source story's audience predicate
 * 2) Viewer satisfies resharer's audience predicate
 * AND no blocks exist in either direction.
 */
export function evaluateAudienceIntersection({
  sourceAudience,
  reshareAudience,
  viewerId = null,
  sourceOwnerId,
  resharerId,
  viewerIsFriendOfSource = false,
  viewerIsCloseFriendOfSource = false,
  viewerIsFriendOfResharer = false,
  viewerIsCloseFriendOfResharer = false,
  isBlocked = false,
}) {
  if (isBlocked) return false;

  const vId = viewerId ? String(viewerId) : null;
  const sOwner = sourceOwnerId ? String(sourceOwnerId) : null;
  const rOwner = resharerId ? String(resharerId) : null;

  // 1. Evaluate Source Predicate
  let sourceAllowed = false;
  if (vId && vId === sOwner) {
    sourceAllowed = true;
  } else if (sourceAudience === "Everyone") {
    sourceAllowed = true;
  } else if (sourceAudience === "Friends") {
    sourceAllowed = Boolean(viewerIsFriendOfSource);
  } else if (sourceAudience === "Close friends") {
    sourceAllowed = Boolean(viewerIsCloseFriendOfSource);
  } else if (sourceAudience === "Only me") {
    sourceAllowed = Boolean(vId && vId === sOwner);
  }

  if (!sourceAllowed) return false;

  // 2. Evaluate Resharer Predicate
  let reshareAllowed = false;
  if (vId && vId === rOwner) {
    reshareAllowed = true;
  } else if (reshareAudience === "Everyone") {
    reshareAllowed = true;
  } else if (reshareAudience === "Friends") {
    reshareAllowed = Boolean(viewerIsFriendOfResharer);
  } else if (reshareAudience === "Close friends") {
    reshareAllowed = Boolean(viewerIsCloseFriendOfResharer);
  } else if (reshareAudience === "Only me") {
    reshareAllowed = Boolean(vId && vId === rOwner);
  }

  return sourceAllowed && reshareAllowed;
}

/**
 * Earlier-of-two Expiry Calculation:
 * expires_at = MIN(source.expires_at, reshare.created_at + 24 hours)
 */
export function calculateReshareExpiry(sourceExpiresAt, reshareCreatedAt = new Date()) {
  const sourceExpiryMs = new Date(sourceExpiresAt).getTime();
  const reshareBaseMs = new Date(reshareCreatedAt).getTime();
  const reshareMaxExpiryMs = reshareBaseMs + 24 * 60 * 60 * 1000;
  const effectiveExpiryMs = Math.min(sourceExpiryMs, reshareMaxExpiryMs);
  return new Date(effectiveExpiryMs).toISOString();
}

/**
 * Generates client-side UUID v4 or random key for client_key
 */
export function generateClientKey() {
  return crypto.randomUUID();
}
