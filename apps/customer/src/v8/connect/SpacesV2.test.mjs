import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const vite = await createServer({ root: fileURLToPath(new URL("../../..", import.meta.url)), server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => vite.close());
const { loadSpaceRows, loadCommunityRows, spaceFailureKind } = await vite.ssrLoadModule("/src/v8/connect/SpacesV2.jsx");

const response = (bootstrap, social) => (path) => Promise.resolve(path.endsWith("bootstrap") ? bootstrap : social);
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

test("genuine empty Spaces response remains an empty result", async () => {
  assert.deepEqual(await loadSpaceRows(response({ status: "success", communities: [] }, { status: "success", spaces: [] })), []);
});

test("successful Spaces responses retain only non-live communities and social spaces", async () => {
  const rows = await loadSpaceRows(response({ status: "success", communities: [{ id: 1, name: "Makers", community_type: "GROUP" }, { id: 2, community_type: "LIVE" }] }, { status: "success", spaces: [{ id: 3, name: "Readers", space_type: "CHANNEL" }] }));
  assert.deepEqual(rows.map((row) => [row.key, row.name]), [["c1", "Makers"], ["s3", "Readers"]]);
});

test("bootstrap failure is not converted into an empty Spaces result", async () => {
  await assert.rejects(loadSpaceRows((path) => path.endsWith("bootstrap") ? Promise.reject(httpError(500)) : Promise.resolve({ status: "success", spaces: [] })), { status: 500 });
});

test("groups failure, unauthorized and forbidden responses remain failures", async () => {
  for (const status of [401, 403, 503]) {
    await assert.rejects(loadSpaceRows((path) => path.endsWith("bootstrap") ? Promise.resolve({ status: "success", communities: [] }) : Promise.reject(httpError(status))), { status });
  }
});

test("malformed successful list envelopes fail closed", async () => {
  for (const [bootstrap, social] of [[{}, { status: "success", spaces: [] }], [{ status: "success", communities: [] }, {}], [null, { status: "success", spaces: [] }], [{ status: "success", communities: [] }, { status: "success", spaces: null }], [{ status: "error", communities: [] }, { status: "success", spaces: [] }]]) {
    await assert.rejects(loadSpaceRows(response(bootstrap, social)), /aren't available/);
  }
});

test("401, 403 and other failures remain distinct", () => {
  assert.equal(spaceFailureKind(httpError(401)), "auth");
  assert.equal(spaceFailureKind(httpError(403)), "denied");
  assert.equal(spaceFailureKind(httpError(500)), "error");
  assert.equal(spaceFailureKind(new TypeError("offline")), "error");
});

test("community posts and members accept genuine empty and populated responses", async () => {
  const api = (path) => Promise.resolve(path.endsWith("members") ? { status: "success", members: [{ public_username: "maker" }] } : { status: "success", messages: [] });
  assert.deepEqual(await loadCommunityRows(api, 9, "messages"), []);
  assert.deepEqual(await loadCommunityRows(api, 9, "members"), [{ public_username: "maker" }]);
});

test("community member and post request failures never become empty", async () => {
  for (const resource of ["members", "messages"]) {
    await assert.rejects(loadCommunityRows(() => Promise.reject(httpError(403)), 9, resource), { status: 403 });
    await assert.rejects(loadCommunityRows(() => Promise.resolve({ status: "success", [resource]: null }), 9, resource), /aren't available/);
    await assert.rejects(loadCommunityRows(() => Promise.resolve({ status: "error", [resource]: [] }), 9, resource), /aren't available/);
  }
});

test("a failed request can be retried and only a real successful empty response becomes empty", async () => {
  let attempts = 0;
  const api = (path) => {
    if (path.endsWith("bootstrap")) return Promise.resolve({ status: "success", communities: [] });
    attempts += 1;
    return attempts === 1 ? Promise.reject(new TypeError("offline")) : Promise.resolve({ status: "success", spaces: [] });
  };
  await assert.rejects(loadSpaceRows(api), /offline/);
  assert.deepEqual(await loadSpaceRows(api), []);
  assert.equal(attempts, 2);
});
