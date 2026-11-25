"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { Readable } = require("node:stream");
const {
  parseByteRange, parseMediaPath, canReadVibeMedia, createVibeMediaHandler, opaqueFolderForUser,
} = require("../vibe-media-security.cjs");

const SECRET = "test-only-vibe-folder-secret";
const OWNER_FOLDER = opaqueFolderForUser("1001", SECRET, { production: true });
const active = (overrides = {}) => ({
  creator_user_id: "1001", creator_active: true, status: "published", visibility: "public",
  deleted_at: null, processing_status: "ready", is_follower: false, vibe_blocked: false, connect_blocked: false,
  moderation_clear: true, age_restricted: false, publication_live: true,
  ...overrides,
});
const closeServer = (server) => new Promise((resolve) => {
  server.close(resolve);
  server.closeAllConnections?.();
});

test("media path parser accepts a single safe file and rejects traversal or extra segments", () => {
  assert.deepEqual(parseMediaPath(`/media/vibes/${OWNER_FOLDER}/a_1-test.mp4`), {
    folder: OWNER_FOLDER, file: "a_1-test.mp4", suffix: `/media/vibes/${OWNER_FOLDER}/a_1-test.mp4`,
  });
  for (const candidate of ["/media/vibes/1001/../secret", "/media/vibes/1001%2Fother/a.mp4", "/media/vibes/1001/a/b", "/media/vibes/%2e%2e/a.mp4"]) {
    assert.equal(parseMediaPath(candidate), null, candidate);
  }
});

test("single byte ranges cover closed, open-ended and suffix forms; malformed and multiple ranges fail closed", () => {
  assert.deepEqual(parseByteRange(null, 10), { kind: "full" });
  assert.deepEqual(parseByteRange("bytes=2-5", 10), { kind: "range", start: 2, end: 5 });
  assert.deepEqual(parseByteRange("bytes=8-", 10), { kind: "range", start: 8, end: 9 });
  assert.deepEqual(parseByteRange("bytes=-3", 10), { kind: "range", start: 7, end: 9 });
  assert.deepEqual(parseByteRange("bytes=5-99", 10), { kind: "range", start: 5, end: 9 });
  for (const candidate of ["bytes=10-", "bytes=5-2", "bytes=-0", "bytes=1-2,4-5", "items=1-2", "bytes=--"]) {
    assert.deepEqual(parseByteRange(candidate, 10), { kind: "invalid" }, candidate);
  }
});

test("audience policy permits public media, gates followers/private, and denies blocked/deleted/unavailable records", () => {
  assert.equal(canReadVibeMedia({ rows: [active()], viewerId: null, folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), true);
  assert.equal(canReadVibeMedia({ rows: [active({ visibility: "followers", is_follower: true })], viewerId: "2002", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), true);
  assert.equal(canReadVibeMedia({ rows: [active({ visibility: "followers" })], viewerId: "2002", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ visibility: "private" })], viewerId: "2002", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ visibility: "private" })], viewerId: "1001", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), true);
  assert.equal(canReadVibeMedia({ rows: [active({ vibe_blocked: true })], viewerId: "2002", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ connect_blocked: true })], viewerId: "2002", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ deleted_at: new Date() })], viewerId: "1001", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ status: "expired" })], viewerId: null, folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ creator_active: false })], viewerId: null, folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [active({ processing_status: "processing" })], viewerId: null, folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  for (const state of [
    { moderation_clear: false }, { age_restricted: true }, { publication_live: false }, { processing_status: null },
  ]) {
    assert.equal(canReadVibeMedia({ rows: [active(state)], viewerId: "1001", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false);
  }
  assert.equal(canReadVibeMedia({
    rows: [active(), active({ visibility: "private" })], viewerId: null, folder: OWNER_FOLDER, mediaFolderSecret: SECRET,
  }), false, "reusing an object cannot make its private binding public");
  assert.equal(canReadVibeMedia({ rows: [active()], viewerId: null, folder: "1002", mediaFolderSecret: SECRET }), false);
  assert.equal(canReadVibeMedia({ rows: [], viewerId: "1001", folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false, "a missing binding cannot distinguish a pending upload from a removed asset");
  assert.equal(canReadVibeMedia({ rows: [], viewerId: null, folder: OWNER_FOLDER, mediaFolderSecret: SECRET }), false, "unlinked upload is never public");
  assert.equal(canReadVibeMedia({ rows: [], viewerId: "a/b", folder: "a_b", mediaFolderSecret: SECRET }), false, "legacy sanitized folder collisions cannot authorize an unlinked upload");
  assert.equal(opaqueFolderForUser("1001", SECRET, { production: true }), OWNER_FOLDER);
  assert.notEqual(OWNER_FOLDER, "1001", "new media paths do not expose internal account IDs");
  assert.throws(() => opaqueFolderForUser("1001", "", { production: true }), /HOWDI_CONNECT_REF_SECRET/);
  assert.equal(canReadVibeMedia({ rows: [active()], viewerId: null, folder: "1001", mediaFolderSecret: SECRET }), true, "legacy public path remains audience-gated for compatibility");
});

test("HTTP media handler enforces session/audience and implements GET, HEAD, 200, 206 and 416", async (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "howdi-vibe-media-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(rootDir, OWNER_FOLDER));
  fs.writeFileSync(path.join(rootDir, OWNER_FOLDER, "clip.mp4"), Buffer.from("0123456789"));

  let row = active({ visibility: "private" });
  let viewer = { id: "1001" };
  const sessions = { "Bearer owner": viewer, "Bearer follower": { id: "2002" }, "Bearer stranger": { id: "3003" } };
  const handler = createVibeMediaHandler({
    rootDir,
    mediaFolderSecret: SECRET,
    allowedOrigins: ["http://localhost:5173", "https://beta.howdi.in"],
    getViewer: async (req) => sessions[req.headers.authorization] || null,
    findAccessRows: async (suffix, viewerId) => {
      assert.equal(suffix, `/media/vibes/${OWNER_FOLDER}/clip.mp4`);
      if (row === null) return [];
      return [{ ...row, is_follower: row.is_follower && viewerId != null }];
    },
  });
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://local.test").pathname;
    await handler(req, res, pathname);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => closeServer(server));
  const base = `http://127.0.0.1:${server.address().port}/media/vibes/${OWNER_FOLDER}/clip.mp4`;

  const head = await fetch(base, { method: "HEAD", headers: { Authorization: "Bearer owner" } });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), "10");
  assert.equal(await head.text(), "");
  assert.equal(head.headers.get("cache-control"), "private, no-store");
  assert.equal(head.headers.get("access-control-allow-origin"), null);

  const full = await fetch(base, { headers: { Authorization: "Bearer owner" } });
  assert.equal(full.status, 200);
  assert.equal(await full.text(), "0123456789");

  const partial = await fetch(base, { headers: { Authorization: "Bearer owner", Range: "bytes=2-5" } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("content-range"), "bytes 2-5/10");
  assert.equal(await partial.text(), "2345");
  const ranges = await Promise.all(["bytes=0-1", "bytes=-2"].map(async (Range) => {
    const result = await fetch(base, { headers: { Authorization: "Bearer owner", Range } });
    assert.equal(result.status, 206);
    return result.text();
  }));
  assert.deepEqual(ranges, ["01", "89"]);

  const unsatisfied = await fetch(base, { headers: { Authorization: "Bearer owner", Range: "bytes=10-" } });
  assert.equal(unsatisfied.status, 416);
  assert.equal(unsatisfied.headers.get("content-range"), "bytes */10");

  row = null;
  const revoked = await fetch(base, { headers: { Authorization: "Bearer revoked" } });
  assert.equal(revoked.status, 404, "revoked session cannot preview an unlinked upload");
  assert.equal(await revoked.text().then((x) => JSON.parse(x).code), "MEDIA_NOT_FOUND");

  row = active({ visibility: "followers" });
  viewer = { id: "2002" };
  const followerDenied = await fetch(base, { headers: { Authorization: "Bearer follower" } });
  assert.equal(followerDenied.status, 404, "non-follower cannot receive private bytes");
  row = active({ visibility: "followers", is_follower: true });
  const followerAllowed = await fetch(base, { headers: { Authorization: "Bearer follower" } });
  assert.equal(followerAllowed.status, 200);
  const allowedOrigin = await fetch(base, { headers: { Authorization: "Bearer follower", Origin: "https://beta.howdi.in" } });
  assert.equal(allowedOrigin.headers.get("access-control-allow-origin"), "https://beta.howdi.in");
  assert.notEqual(allowedOrigin.headers.get("access-control-allow-origin"), "*");
  const unapprovedOrigin = await fetch(base, { headers: { Authorization: "Bearer follower", Origin: "https://attacker.invalid" } });
  assert.equal(unapprovedOrigin.headers.get("access-control-allow-origin"), null);

  row = active({ visibility: "private" });
  const anonymousPrivate = await fetch(base);
  assert.equal(anonymousPrivate.status, 404, "no session cannot access private bytes");
  const wrongAccount = await fetch(base, { headers: { Authorization: "Bearer stranger" } });
  assert.equal(wrongAccount.status, 404, "another account cannot access private bytes");
  const anonymousHead = await fetch(base, { method: "HEAD" });
  assert.equal(anonymousHead.status, 404);
  assert.equal(await anonymousHead.text(), "", "HEAD error responses contain no body");

  row = active({ status: "draft", publication_live: false });
  const draftOwner = await fetch(base, { headers: { Authorization: "Bearer owner" } });
  assert.equal(draftOwner.status, 200);
  await draftOwner.arrayBuffer();

  row = active({ visibility: "public" });
  const publicAnonymous = await fetch(base);
  assert.equal(publicAnonymous.status, 200, "public Vibes remain anonymously playable");
  const invalidSession = await fetch(base, { headers: { Authorization: "Bearer revoked", Range: "bytes=0-1" } });
  assert.equal(invalidSession.status, 404, "an explicitly rejected session cannot downgrade to guest");

  const method = await fetch(base, { method: "POST" });
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("allow"), "GET, HEAD");

  const preflight = await fetch(base, {
    method: "OPTIONS",
    headers: {
      Origin: "https://beta.howdi.in",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization,range",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://beta.howdi.in");
  assert.equal(preflight.headers.get("access-control-allow-headers"), "Authorization, Range");
  const hostilePreflight = await fetch(base, {
    method: "OPTIONS",
    headers: {
      Origin: "https://attacker.invalid",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization",
    },
  });
  assert.equal(hostilePreflight.status, 403);
  assert.equal(hostilePreflight.headers.get("access-control-allow-origin"), null);
});

test("closing the media response destroys its source stream", { timeout: 8000 }, async (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "howdi-vibe-abort-"));
  fs.mkdirSync(path.join(rootDir, OWNER_FOLDER));
  fs.writeFileSync(path.join(rootDir, OWNER_FOLDER, "clip.mp4"), "0123456789");
  const stream = new Readable({ read() {} });
  const closed = new Promise((resolve) => stream.once("close", resolve));
  const handle = createVibeMediaHandler({
    rootDir, mediaFolderSecret: SECRET, getViewer: async () => ({ id: "1001" }),
    findAccessRows: async () => [active({ visibility: "private" })],
    fsImpl: { ...fs, createReadStream: () => stream },
  });
  const server = http.createServer((request, response) => {
    handle(request, response, `/media/vibes/${OWNER_FOLDER}/clip.mp4`);
  });
  t.after(async () => {
    await closeServer(server);
    fs.rmSync(rootDir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const request = http.get({
    hostname: "127.0.0.1", port: server.address().port, headers: { Authorization: "Bearer owner" },
  }, (response) => response.once("data", () => response.destroy()));
  request.on("error", () => {});
  stream.push("0");
  await closed;
  assert.equal(stream.destroyed, true);
});

test("authorization lookup failure is fail closed and returns no media bytes", async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "howdi-vibe-media-fail-"));
  try {
    fs.mkdirSync(path.join(rootDir, OWNER_FOLDER));
    fs.writeFileSync(path.join(rootDir, OWNER_FOLDER, "clip.mp4"), "secret");
    let lookupAttempted = false;
    const handler = createVibeMediaHandler({
      rootDir, mediaFolderSecret: SECRET,
      getViewer: async () => { throw new Error("session lookup offline"); },
      findAccessRows: async () => { lookupAttempted = true; throw new Error("db offline"); },
    });
    const response = await new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => { await handler(req, res, `/media/vibes/${OWNER_FOLDER}/clip.mp4`); });
      server.listen(0, "127.0.0.1", async () => {
        try {
          const url = `http://127.0.0.1:${server.address().port}/media/vibes/${OWNER_FOLDER}/clip.mp4`;
          const sessionResult = await fetch(url, { headers: { Authorization: "Bearer owner" } });
          assert.equal(sessionResult.status, 503);
          assert.equal(lookupAttempted, false);
          await sessionResult.text();
          const result = await fetch(url);
          assert.equal(lookupAttempted, true);
          resolve({ status: result.status, body: await result.text() });
        } catch (error) { reject(error); }
        finally { await closeServer(server); }
      });
    });
    assert.equal(response.status, 503);
    assert.equal(JSON.parse(response.body).code, "MEDIA_AUTHORIZATION_UNAVAILABLE");
  } finally { fs.rmSync(rootDir, { recursive: true, force: true }); }
});
