// XA01 account sync mapping: only fields the account API has are sent; nothing else leaves the device.
import test from "node:test";
import assert from "node:assert/strict";
import { fromAccount, toAccount, SYNCED } from "../src/v8/zen/home/notifSync.mjs";

test("toAccount sends only account-level fields", () => {
  assert.deepEqual(toAccount({ messages: false }), { messages_enabled: false });
  assert.equal(toAccount({ mentions: false, followers: true, likes: false, rides: true }), null, "device-only choices are never sent");
  assert.deepEqual(toAccount({ quiet: true, quietFrom: "22:30", quietTo: "06:45" }), { quiet_hours_enabled: true, quiet_hours_start: "22:30", quiet_hours_end: "06:45" });
  assert.deepEqual(toAccount({ quietFrom: "25:99ab" }), null, "malformed time is not sent");
  assert.deepEqual(toAccount({ messages: "no", push: 1 }), null, "non-boolean toggles are not sent");
});
test("fromAccount maps booleans and trims times, ignoring junk", () => {
  assert.deepEqual(fromAccount({ push_enabled: true, messages_enabled: false, orders_enabled: true, offers_enabled: false, email_enabled: true, quiet_hours_enabled: true, quiet_hours_start: "22:00:00", quiet_hours_end: "07:00:00", sms_enabled: true, wallet_enabled: false }),
    { push: true, messages: false, orders: true, offers: false, email: true, quiet: true, quietFrom: "22:00", quietTo: "07:00" });
  assert.deepEqual(fromAccount(null), {}); assert.deepEqual(fromAccount({ messages_enabled: "x" }), {});
});
test("no identifiers or unrelated keys round-trip", () => {
  const out = fromAccount({ user_id: 5, push_enabled: false, evil: 1 });
  assert.deepEqual(Object.keys(out), ["push"]);
  assert.ok(SYNCED.every((k) => !/id$/i.test(k)));
});
