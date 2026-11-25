import assert from "node:assert/strict";
import test from "node:test";
import { filterByPostDate, loadPrivateSocialActivity } from "../src/v8/connect/privateSocialActivity.mjs";

const record = { id: 91, user_id: 100, public_key: "PST-000000000001", post_status: "PUBLISHED",
  post_type: "POST", content: "One   line", created_at: new Date(2026, 10, 25, 12).toISOString() };

test("uses the authenticated own-profile endpoint and renders only safe original routes", async () => {
  const controller = new AbortController();
  const api = async (path, options) => {
    assert.equal(path, "/api/connect/profile-content");
    assert.deepEqual(options, { method: "GET", signal: controller.signal });
    return { status: "success", posts: [
      record, record, { ...record, public_key: "PST-000000000002", post_status: "DRAFT" },
      { ...record, public_key: "91" }, { ...record, public_key: "ART-000000000009" },
    ], saved: [{ ...record, post_type: "ARTICLE", public_key: "ART-000000000003", article_title: "Saved article" }] };
  };
  const data = await loadPrivateSocialActivity(api, controller.signal);
  assert.deepEqual(data.posts, [{
    publicKey: record.public_key, kind: "post", route: "/posts/PST-000000000001",
    title: "One line", createdAt: Date.parse(record.created_at),
  }]);
  assert.equal(data.saved[0].route, "/articles/ART-000000000003");
  assert.equal(data.saved[0].title, "Saved article");
});

test("filters by local post creation date without inventing missing timestamps", () => {
  const value = { createdAt: Date.parse(record.created_at) };
  const items = [value, { createdAt: null }];
  assert.equal(filterByPostDate(items, ""), items);
  assert.deepEqual(filterByPostDate(items, "2026-11-25"), [value]);
  assert.deepEqual(filterByPostDate(items, "2026-11-24"), []);
});

test("distinguishes incomplete or denied requests from true empty lists", async () => {
  await assert.rejects(loadPrivateSocialActivity(async () => ({ status: "success", posts: [] })), /did not return/);
  const authError = Object.assign(new Error("Login required"), { status: 401 });
  await assert.rejects(loadPrivateSocialActivity(async () => { throw authError; }), authError);
  assert.deepEqual(await loadPrivateSocialActivity(async () => ({ status: "success", posts: [], saved: [] })),
    { posts: [], saved: [] });
});

test("only published records appear even when the server returns overdue scheduled saves", async () => {
  const data = await loadPrivateSocialActivity(async () => ({ status: "success", posts: [], saved: [
    record,
    { ...record, public_key: "PST-000000000002", post_status: "SCHEDULED", scheduled_for: "2020-01-01T00:00:00Z" },
    { ...record, public_key: "ART-000000000003", post_type: "ARTICLE", post_status: "SCHEDULED" },
    { ...record, public_key: "PST-000000000004", post_status: "DELETED" },
  ] }));
  assert.deepEqual(data.saved.map(({ publicKey }) => publicKey), [record.public_key]);
});
