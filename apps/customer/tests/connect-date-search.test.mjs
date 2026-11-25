import assert from "node:assert/strict";
import test from "node:test";
import { dateSearchPath, readDateSearchPage } from "../src/v8/connect/connectDateSearch.mjs";

test("builds documented presets and exact creator-only requests, keeping the zone", () => {
  for (const [type, date] of [["posts", "yesterday"], ["articles", "last7"], ["vibes", "last30"]]) {
    assert.equal(dateSearchPath({ type, date, timeZone: "Asia/Kolkata" }),
      `/api/search?type=${type}&limit=20&time_zone=Asia%2FKolkata&date=${date}`);
  }
  assert.equal(dateSearchPath({ type: "posts", creator: " @Example.Org ", query: "  train   routes " }),
    "/api/search?type=posts&limit=20&time_zone=UTC&creator=%40example.org&q=train+routes");
  assert.throws(() => dateSearchPath({ type: "posts", creator: "@1.23" }), /creator/);
  assert.throws(() => dateSearchPath({ type: "posts" }), /date range/);
});

test("validates inclusive calendar-day bounds including leap dates and the 366-day cap", () => {
  const custom = { type: "vibes", date: "custom", from: "2024-01-01", to: "2024-12-31" };
  assert.match(dateSearchPath(custom), /date=custom&from=2024-01-01&to=2024-12-31$/);
  for (const to of ["2023-12-31", "2024-02-30", "2025-01-01"]) assert.throws(() => dateSearchPath({ ...custom, to }), /valid start/);
  assert.throws(() => dateSearchPath({ type: "stories", date: "last7" }), /Posts/);
});

test("uses opaque cursors on the same request and validates returned public targets", async () => {
  const path = dateSearchPath({ type: "vibes", date: "last7" });
  const signal = new AbortController().signal;
  const item = { type: "vibe", public_key: "VIBE-123456", route: "/vibes/VIBE-123456",
    caption: "A walk", date_at: "2026-11-25T08:15:00.000000Z", public_username: "example" };
  const next = "opaque-next";
  const page = await readDateSearchPage(async (url, options) => {
    assert.equal(url, `${path}&cursor=before%2B%2F`);
    assert.deepEqual(options, { method: "GET", cache: "no-store", signal });
    return { status: "success", type: "vibes", timestamp_basis: "published_at", has_more: true, next_cursor: next,
      results: [item, item, { ...item, route: "/posts/PST-000000000001" }, { ...item, public_key: "12" }] };
  }, path, "before+/", signal);
  assert.equal(page.nextCursor, next);
  assert.equal(page.basis, "published_at");
  assert.deepEqual(page.rows, [{ route: item.route, kind: "vibe", publicKey: item.public_key,
    title: item.caption, dateAt: item.date_at, creator: "example" }]);
});

test("rejects legacy success responses and retains server error codes", async () => {
  const path = dateSearchPath({ type: "posts", date: "last7" });
  await assert.rejects(readDateSearchPage(async () => ({ status: "success", type: "posts", results: [] }), path),
    { code: "DATE_SEARCH_UNAVAILABLE" });
  await assert.rejects(readDateSearchPage(async () => ({ status: "error", code: "INVALID_DATE_CURSOR" }), path),
    { code: "INVALID_DATE_CURSOR" });
  const page = await readDateSearchPage(async () => ({ status: "success", type: "posts", results: [],
    timestamp_basis: "created_at", has_more: true, next_cursor: "next" }), path);
  assert.deepEqual(page, { rows: [], nextCursor: "next", basis: "created_at" });
});
