'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createVibeMediaSecurity } = require('../vibe-media-security.cjs');

function setupTestEnvironment() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-media-test-'));
  const creatorFolder = 'creator_101';
  const otherFolder = 'creator_202';
  fs.mkdirSync(path.join(tmpDir, creatorFolder), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, otherFolder), { recursive: true });

  const testFile = 'test_video.mp4';
  const testContent = Buffer.from('HOWDI_VIDEO_STREAM_BYTES_0123456789_ABCDEF', 'utf8');
  fs.writeFileSync(path.join(tmpDir, creatorFolder, testFile), testContent);

  const unlinkedFile = 'draft_unlinked.mp4';
  fs.writeFileSync(path.join(tmpDir, creatorFolder, unlinkedFile), testContent);

  return { tmpDir, creatorFolder, otherFolder, testFile, unlinkedFile, testContent };
}

function createHarness({ viewer = null, vibeRow = null, followers = [] } = {}) {
  const env = setupTestEnvironment();

  const pool = {
    async query(sql, args = []) {
      const q = String(sql);
      if (q.includes('FROM vibes v')) {
        return { rows: vibeRow ? [vibeRow] : [] };
      }
      if (q.includes('FROM vibe_follows')) {
        const [cId, fId] = args;
        const match = followers.some(f => String(f.creator) === String(cId) && String(f.follower) === String(fId));
        return { rows: match ? [{ ok: 1 }] : [] };
      }
      return { rows: [] };
    }
  };

  const getVibeViewer = async (req) => {
    if (req.headers?.authorization === 'Bearer token_creator') return { id: 101, full_name: 'Creator User' };
    if (req.headers?.authorization === 'Bearer token_follower') return { id: 102, full_name: 'Follower User' };
    if (req.headers?.authorization === 'Bearer token_stranger') return { id: 103, full_name: 'Stranger User' };
    return viewer;
  };

  const security = createVibeMediaSecurity({
    pool,
    getVibeViewer,
    VIBE_MEDIA_DIR: env.tmpDir,
    sr04: { plausibleToken: (t) => typeof t === 'string' && t.length >= 8 }
  });

  const request = async (pathname, { method = 'GET', headers = {}, url = null } = {}) => {
    const req = {
      method,
      url: url || pathname,
      headers: { ...headers }
    };
    let writtenStatus = null;
    let writtenHeaders = {};
    let writtenBody = '';
    const res = {
      writeHead(status, hdrs) {
        writtenStatus = status;
        writtenHeaders = { ...writtenHeaders, ...hdrs };
      },
      setHeader(k, v) {
        writtenHeaders[k] = v;
      },
      end(chunk) {
        if (chunk) writtenBody += chunk;
      },
      write(chunk) {
        if (chunk) writtenBody += chunk;
      },
      on() { return this; },
      once() { return this; },
      emit() { return true; },
      removeListener() { return this; }
    };

    const handled = await security.serveVibeStudioMedia(req, pathname, res);
    return { handled, status: writtenStatus, headers: writtenHeaders, body: writtenBody };
  };

  return { env, security, request };
}

test('public published Vibe media is accessible to unauthenticated guests with public caching', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v1', creator_user_id: '101', visibility: 'public', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`);
  assert.equal(res.handled, true);
  assert.equal(res.status, 200);
  assert.match(res.headers['Cache-Control'], /public/);
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
});

test('public published Vibe media supports valid byte-range requests (206 Partial Content)', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v1', creator_user_id: '101', visibility: 'public', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { range: 'bytes=0-9' }
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 206);
  assert.equal(res.headers['Content-Range'], `bytes 0-9/${env.testContent.length}`);
  assert.equal(res.headers['Content-Length'], 10);
});

test('invalid byte-range requests return 416 Range Not Satisfiable', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v1', creator_user_id: '101', visibility: 'public', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { range: `bytes=${env.testContent.length + 50}-${env.testContent.length + 100}` }
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 416);
  assert.equal(res.headers['Content-Range'], `bytes */${env.testContent.length}`);
});

test('private Vibe media rejects unauthenticated guests with 401 and private no-store headers', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v2', creator_user_id: '101', visibility: 'private', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`);
  assert.equal(res.handled, true);
  assert.equal(res.status, 401);
  assert.match(res.headers['Cache-Control'], /private/);
  assert.match(res.headers['Cache-Control'], /no-store/);
  const data = JSON.parse(res.body);
  assert.equal(data.code, 'UNAUTHORIZED');
});

test('private Vibe media byte-range requests cannot bypass authentication (returns 401, not 206)', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v2', creator_user_id: '101', visibility: 'private', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { range: 'bytes=0-10' }
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 401);
  assert.notEqual(res.status, 206);
});

test('private Vibe media rejects authenticated non-creators with 403 Forbidden', async () => {
  const { env, request } = createHarness({
    viewer: { id: 103, full_name: 'Stranger' },
    vibeRow: { id: 'v2', creator_user_id: '101', visibility: 'private', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_stranger' }
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 403);
  const data = JSON.parse(res.body);
  assert.equal(data.code, 'FORBIDDEN');
});

test('private Vibe media permits creator with 200 and private no-cache headers', async () => {
  const { env, request } = createHarness({
    viewer: { id: 101, full_name: 'Creator' },
    vibeRow: { id: 'v2', creator_user_id: '101', visibility: 'private', status: 'published', deleted_at: null }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_creator' }
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 200);
  assert.match(res.headers['Cache-Control'], /private/);
  assert.match(res.headers['Cache-Control'], /must-revalidate/);
});

test('followers-only Vibe media rejects unauthenticated guests and non-followers', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v3', creator_user_id: '101', visibility: 'followers', status: 'published', deleted_at: null },
    followers: [{ creator: '101', follower: '102' }]
  });

  // Guest -> 401
  const guestRes = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`);
  assert.equal(guestRes.status, 401);

  // Stranger -> 403
  const strangerRes = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_stranger' }
  });
  assert.equal(strangerRes.status, 403);
});

test('followers-only Vibe media permits confirmed follower with 200 and supports byte-range', async () => {
  const { env, request } = createHarness({
    viewer: { id: 102, full_name: 'Follower' },
    vibeRow: { id: 'v3', creator_user_id: '101', visibility: 'followers', status: 'published', deleted_at: null },
    followers: [{ creator: '101', follower: '102' }]
  });

  // Full content
  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_follower' }
  });
  assert.equal(res.status, 200);
  assert.match(res.headers['Cache-Control'], /private/);

  // Range request
  const rangeRes = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_follower', range: 'bytes=0-5' }
  });
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers['Content-Range'], `bytes 0-5/${env.testContent.length}`);
});

test('draft Vibe media is restricted exclusively to creator', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: { id: 'v4', creator_user_id: '101', visibility: 'public', status: 'draft', deleted_at: null }
  });

  // Guest -> 401
  const guestRes = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`);
  assert.equal(guestRes.status, 401);

  // Stranger -> 403
  const strangerRes = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_stranger' }
  });
  assert.equal(strangerRes.status, 403);

  // Creator -> 200
  const creatorRes = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_creator' }
  });
  assert.equal(creatorRes.status, 200);
});

test('deleted Vibe media returns 404 Not Found', async () => {
  const { env, request } = createHarness({
    viewer: { id: 101, full_name: 'Creator' },
    vibeRow: { id: 'v5', creator_user_id: '101', visibility: 'public', status: 'published', deleted_at: new Date() }
  });

  const res = await request(`/media/vibes/${env.creatorFolder}/${env.testFile}`, {
    headers: { authorization: 'Bearer token_creator' }
  });
  assert.equal(res.status, 404);
  const data = JSON.parse(res.body);
  assert.equal(data.code, 'NOT_FOUND');
});

test('unlinked draft media is restricted strictly to uploading user folder', async () => {
  const { env, request } = createHarness({
    viewer: null,
    vibeRow: null // unlinked file
  });

  // Guest -> 401
  const guestRes = await request(`/media/vibes/${env.creatorFolder}/${env.unlinkedFile}`);
  assert.equal(guestRes.status, 401);

  // Non-matching user -> 403
  const strangerRes = await request(`/media/vibes/${env.creatorFolder}/${env.unlinkedFile}`, {
    headers: { authorization: 'Bearer token_stranger' }
  });
  assert.equal(strangerRes.status, 403);
});
