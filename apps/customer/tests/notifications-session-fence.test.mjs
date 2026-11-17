import test from "node:test";
import assert from "node:assert/strict";
import { notificationScope, isCurrentNotificationScope } from "../src/components/howdiNotifications.js";

const userA = { public_username: "account_a" };
const userB = { public_username: "account_b" };

test("X01/XA01 notification response remains current for the originating session", () => {
  const origin = notificationScope({ user: userA, phase: "signed_in", boundary: "session-a", epoch: 4 });
  assert.equal(isCurrentNotificationScope(origin, notificationScope({ user: userA, phase: "signed_in", boundary: "session-a", epoch: 4 })), true);
});

test("X01/XA01 rejects Account A responses after an Account A to B switch", () => {
  const origin = notificationScope({ user: userA, phase: "signed_in", boundary: "session-a", epoch: 4 });
  const live = notificationScope({ user: userB, phase: "signed_in", boundary: "session-b", epoch: 5 });
  assert.equal(isCurrentNotificationScope(origin, live), false);
});

test("X01/XA01 rejects responses after logout", () => {
  const origin = notificationScope({ user: userA, phase: "signed_in", boundary: "session-a", epoch: 4 });
  const loggedOut = notificationScope({ user: null, phase: "signed_out", boundary: null, epoch: 5 });
  assert.equal(isCurrentNotificationScope(origin, loggedOut), false);
});

test("X01/XA01 rejects stale response after same-account reauthentication", () => {
  const origin = notificationScope({ user: userA, phase: "signed_in", boundary: "session-a", epoch: 4 });
  const reauthenticated = notificationScope({ user: userA, phase: "signed_in", boundary: "session-a2", epoch: 5 });
  assert.equal(isCurrentNotificationScope(origin, reauthenticated), false);
});

test("notification scope requires an authenticated boundary", () => {
  const guest = notificationScope({ user: null, phase: "signed_out", boundary: null, epoch: 0 });
  assert.equal(isCurrentNotificationScope(guest, guest), false);
});
