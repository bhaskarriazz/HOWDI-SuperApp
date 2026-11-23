const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const MEDIA_SECRET = "howdi_test_media_signing_secret_2026";
const TRUSTED_ORIGINS = new Set([
  "https://beta.howdi.in",
  "https://api-preview.howdi.in",
  "http://localhost:5173",
  "http://localhost:5050"
]);

function generateMediaMAC(scope, entityId, userId, exp, secret = MEDIA_SECRET) {
  const payload = `${scope}:${entityId}:${userId}:${exp}`;
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

function verifyMediaMAC(scope, entityId, userId, exp, signature, secret = MEDIA_SECRET) {
  if (!exp || Number(exp) < Date.now()) return { valid: false, reason: "EXPIRED" };
  const expected = generateMediaMAC(scope, entityId, userId, exp, secret);
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }
  return { valid: true };
}

function validateOrigin(origin, referer) {
  if (origin && !TRUSTED_ORIGINS.has(origin)) return false;
  if (referer) {
    try {
      const u = new URL(referer);
      if (!TRUSTED_ORIGINS.has(u.origin)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

test("1. Media MAC token generation and verification succeeds for valid token", () => {
  const exp = Date.now() + 1800 * 1000;
  const mac = generateMediaMAC("vibes", "79", "1042", exp);
  const result = verifyMediaMAC("vibes", "79", "1042", exp, mac);
  assert.equal(result.valid, true);
});

test("2. Media MAC token fails closed when expired", () => {
  const exp = Date.now() - 1000; // 1 second ago
  const mac = generateMediaMAC("vibes", "79", "1042", exp);
  const result = verifyMediaMAC("vibes", "79", "1042", exp, mac);
  assert.equal(result.valid, false);
  assert.equal(result.reason, "EXPIRED");
});

test("3. Media MAC token fails closed when tampered with different user ID", () => {
  const exp = Date.now() + 1800 * 1000;
  const mac = generateMediaMAC("vibes", "79", "1042", exp);
  // Attacker tries to use user 9999
  const result = verifyMediaMAC("vibes", "79", "9999", exp, mac);
  assert.equal(result.valid, false);
  assert.equal(result.reason, "INVALID_SIGNATURE");
});

test("4. Explicit trusted-origin validation permits beta.howdi.in and localhost", () => {
  assert.equal(validateOrigin("https://beta.howdi.in", null), true);
  assert.equal(validateOrigin(null, "https://beta.howdi.in/connect"), true);
  assert.equal(validateOrigin("http://localhost:5173", null), true);
});

test("5. Explicit trusted-origin validation strictly rejects untrusted third parties", () => {
  assert.equal(validateOrigin("https://malicious-scraping-site.com", null), false);
  assert.equal(validateOrigin(null, "https://pirate-streams.net/embed"), false);
  assert.equal(validateOrigin("https://not-howdi.in", null), false);
});

test("6. HTTP 206 Byte-Range calculation supports seek offsets", () => {
  const totalSize = 7088618;
  const rangeHeader = "bytes=1048576-2097151";
  const m = rangeHeader.match(/bytes=(\d*)-(\d*)/);
  assert.ok(m);
  const start = parseInt(m[1], 10);
  const end = parseInt(m[2], 10);
  assert.equal(start, 1048576);
  assert.equal(end, 2097151);
  const chunkLength = end - start + 1;
  assert.equal(chunkLength, 1048576);
  const contentRange = `bytes ${start}-${end}/${totalSize}`;
  assert.equal(contentRange, "bytes 1048576-2097151/7088618");
});
