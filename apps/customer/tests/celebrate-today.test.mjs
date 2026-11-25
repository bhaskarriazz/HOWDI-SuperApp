import assert from "node:assert/strict";
import test from "node:test";
import { loadOccasions, newOccasion, occasionWrite, prepareOccasionSave } from "../src/v8/connect/celebrateToday.mjs";

const ref = "oc_1234567890123456789012";
const birthday = { ...newOccasion(), month: "2", day: "29", time_zone: "UTC" };

test("birthdays are private, annual month and day only, with dispatch disabled", () => {
  const fields = occasionWrite(birthday);
  assert.equal(fields.audience, "only_me");
  assert.equal(fields.share_consent, false);
  assert.equal(fields.wishes_enabled, false);
  assert.equal(fields.reminders_enabled, false);
  assert.equal(Object.hasOwn(fields, "year"), false);
  assert.throws(() => occasionWrite({ ...birthday, year: "2000" }), /month and day/);
  assert.throws(() => occasionWrite({ ...birthday, recurrence: "once", year: "2000" }), /repeat annually/);
});

test("all supported types use valid dates, timezone, recurrence and approved sharing", () => {
  for (const type of ["anniversary", "graduation", "certification", "milestone"]) {
    const props = { ...birthday, type, recurrence: "once", year: "2024" };
    assert.equal(occasionWrite(props).year, 2024);
    assert.throws(() => occasionWrite({ ...props, year: "2025" }), /calendar date/);
    assert.throws(() => occasionWrite({ ...props, time_zone: "Local" }), /IANA/);
  }
  for (const audience of ["mutual", "close_friends", "followers", "following", "public"]) {
    const form = { ...birthday, audience };
    assert.throws(() => occasionWrite(form, { sharingReady: true }), /Confirm/);
    assert.throws(() => occasionWrite({ ...form, share_consent: true }), /unavailable/);
    assert.equal(occasionWrite({ ...form, share_consent: true }, { sharingReady: true }).audience, audience);
  }
  assert.throws(() => occasionWrite({ ...birthday, type: "milestone", label: "Private text", audience: "public",
    share_consent: true }, { sharingReady: true }), /private occasion/);
});

test("confirmed writes use the reserved owner contract and stable retries", async () => {
  const fields = occasionWrite(birthday);
  const send = prepareOccasionSave({ fields, operationKey: "opaque-operation" });
  const requests = [];
  const request = async (path, options) => {
    requests.push([path, options]);
    if (requests.length === 1) throw new Error("Connection interrupted");
    return new Response(JSON.stringify({ occasion: { ...fields, year: null, ref } }), {
      status: 201, headers: { etag: '"v1"' },
    });
  };
  await assert.rejects(send(request), /Connection interrupted/);
  assert.equal((await send(request)).version, '"v1"');
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(requests[0][0], "/api/v8/me/important-dates");
  assert.equal(requests[0][1].headers["Idempotency-Key"], "opaque-operation");
  assert.throws(() => prepareOccasionSave({ fields, ref, operationKey: "opaque-operation" }), /Reload/);
  const edit = prepareOccasionSave({ fields, ref, version: '"v1"', operationKey: "operation-2" });
  await assert.rejects(edit(async (path, options) => {
    assert.equal(path, `/api/v8/me/important-dates/${ref}`);
    assert.equal(options.method, "PUT");
    assert.equal(options.headers["If-Match"], '"v1"');
    return new Response(JSON.stringify({ occasion: { ...fields, day: 28, ref } }), { status: 200 });
  }), /did not confirm/);
});

test("loads only valid owner records and preserves authorization failure", async () => {
  const signal = new AbortController().signal;
  const fields = occasionWrite(birthday);
  const items = await loadOccasions(async (path, options) => {
    assert.equal(path, "/api/v8/me/important-dates");
    assert.deepEqual(options, { method: "GET", cache: "no-store", signal });
    return Response.json({ items: [{ ...fields, ref, owner_user_id: "42" }] });
  }, signal);
  assert.equal(Object.hasOwn(items[0], "owner_user_id"), false);
  await assert.rejects(loadOccasions(async () => new Response(null, { status: 401 })), { status: 401 });
  await assert.rejects(loadOccasions(async () => Response.json({ items: [{ ...fields, ref, year: 2000 }] })), /valid occasion list/);
});
