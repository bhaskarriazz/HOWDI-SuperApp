import assert from "node:assert/strict";
import test from "node:test";
import { publishingFields, preparePublishingRequest, updateManagedPost } from "../src/v8/connect/scheduledPublishing.mjs";

const future = "2035-01-05T09:30";
const scheduled = publishingFields("SCHEDULED", future, 0);

test("composer modes validate local dates and clear stale schedule fields", () => {
  assert.equal(scheduled.scheduled_for, new Date(future).toISOString());
  assert.deepEqual(publishingFields("DRAFT", future), { post_status: "DRAFT", scheduled_for: null });
  assert.deepEqual(publishingFields("PUBLISHED", future), { post_status: "PUBLISHED", scheduled_for: null });
  assert.throws(() => publishingFields("SCHEDULED", ""), /Choose a date/);
  assert.throws(() => publishingFields("SCHEDULED", "2035-02-30T09:30", 0), /valid date/);
  assert.throws(() => publishingFields("SCHEDULED", future, Date.parse(scheduled.scheduled_for)), /future/);
  assert.throws(() => publishingFields("UNKNOWN", future), /Choose how/);
});

test("retry keeps identical schedule payload and idempotency key", async () => {
  const key = "op-test-123456";
  const payload = { content: "Original" };
  const send = preparePublishingRequest(payload, "SCHEDULED", future, key, 0);
  payload.content = "Changed after submit";
  const calls = [];
  const api = async (...args) => {
    calls.push(args);
    if (calls.length === 1) throw new Error("Connection interrupted");
    return { status: "success", operation_id: key, post: scheduled };
  };
  await assert.rejects(send(api), /Connection interrupted/);
  assert.deepEqual(await send(api), scheduled);
  assert.deepEqual(calls[0], calls[1]);
  const [path, request] = calls[1];
  assert.equal(path, "/api/connect/posts");
  assert.equal(request.headers["Idempotency-Key"], key);
  assert.deepEqual(JSON.parse(request.body), { content: "Original", ...scheduled, client_operation_id: key });
});

test("reject ambiguous acknowledgments and immediate collaborator invitation side effects", async () => {
  const send = preparePublishingRequest({}, "DRAFT", "", "operation", 0);
  await assert.rejects(send(async () => ({ status: "success", operation_id: "operation",
    post: { post_status: "PUBLISHED" } })), /could not confirm/);
  assert.throws(() => preparePublishingRequest({ collaborator_username: "example" }, "SCHEDULED",
    future, "operation", 0), /Invitations/);
});

test("owner actions use existing edit and delete contracts and never request rescheduling", async () => {
  const calls = [];
  const post = { id: "12", is_mine: true, post_status: "SCHEDULED" };
  const api = async (...args) => {
    calls.push(args);
    return args[1].method === "DELETE" ? { status: "success", deleted: true } : { status: "success", post };
  };
  await updateManagedPost(api, post, "edit", "Updated");
  await updateManagedPost(api, post, "delete");
  await assert.rejects(updateManagedPost(api, post, "reschedule"), /unavailable/);
  await assert.rejects(updateManagedPost(api, { ...post, is_mine: false }, "delete"), /unavailable/);
  assert.deepEqual(calls, [
    ["/api/connect/posts/12/edit", { method: "PATCH", body: '{"content":"Updated"}' }],
    ["/api/connect/posts/12", { method: "DELETE" }],
  ]);
});
