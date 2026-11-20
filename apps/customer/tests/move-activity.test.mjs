import test from "node:test";
import assert from "node:assert/strict";
import {
  emergencyCallHref,
  fetchMoveActivity,
  fetchMoveActivityDetail,
  getMoveActivitySnapshot,
  moveActivityDestination,
  moveActivityDetailPath,
  shareMoveStatus,
} from "../src/v8/zen/move/moveActivity.mjs";

const ride = {
  code: "HR-0123456789ABCDEF",
  kind: "ride",
  side: "customer",
  state: "in_trip",
  vehicle_class: "Auto",
  destination: "Private destination",
  detail_path: "/api/v8/rides/HR-0123456789ABCDEF",
  preview: true,
  synthetic_preview: false,
  live_dispatch: false,
  financial_operations: false,
};
const request = {
  code: "MVR-0123456789ABCDEF01234567",
  kind: "synthetic_request",
  side: "provider",
  state: "requested",
  category: "parcel",
  detail_path: "/api/v8/move/requests/MVR-0123456789ABCDEF01234567",
  preview: true,
  synthetic_preview: true,
  live_dispatch: false,
  financial_operations: false,
};
const summary = (item) => ({ count: 1, items: [item], truncated: false });

function makeContext(responses) {
  const calls = [];
  let current = true;
  return {
    ctx: {
      user: { id: "internal-user-id" },
      sessionBoundary: "session-a",
      isCurrentBoundary: (boundary) => current && boundary === "session-a",
      isLiveInstance: () => current,
      api: async (path) => {
        calls.push(path);
        const result = responses[path];
        if (result instanceof Error) throw result;
        return typeof result === "function" ? result() : result;
      },
    },
    calls,
    setCurrent(value) { current = value; },
  };
}

test("active summary reads use authenticated routes and return compact account-scoped dock data", async () => {
  const { ctx, calls } = makeContext({
    "/api/v8/rides/active": summary(ride),
    "/api/v8/move/requests/active": summary(request),
  });

  const snapshot = await getMoveActivitySnapshot(ctx);
  assert.deepEqual(calls.sort(), ["/api/v8/move/requests/active", "/api/v8/rides/active"]);
  assert.equal(snapshot.status, "ready");
  assert.equal(snapshot.totalCount, 2);
  assert.deepEqual(snapshot.rides.items[0], {
    code: ride.code,
    kind: "ride",
    side: "customer",
    state: "in_trip",
    detail_path: ride.detail_path,
  });
  assert.deepEqual(snapshot.syntheticRequests.items[0], {
    code: request.code,
    kind: "synthetic_request",
    side: "provider",
    state: "requested",
    detail_path: request.detail_path,
  });
  assert.doesNotMatch(JSON.stringify(snapshot), /internal-user-id|Private destination/);
});

test("one unavailable active source is reported without erasing the other source", async () => {
  const { ctx } = makeContext({
    "/api/v8/rides/active": summary(ride),
    "/api/v8/move/requests/active": Object.assign(new Error("preview workflow unavailable"), { status: 404 }),
  });

  const activity = await fetchMoveActivity(ctx);
  assert.equal(activity.status, "partial");
  assert.equal(activity.rides.count, 1);
  assert.equal(activity.syntheticRequests.status, "error");
  assert.match(activity.syntheticRequests.error, /preview workflow unavailable/);
});

test("summary items resume only through their matching first-party detail path", () => {
  assert.equal(moveActivityDetailPath(ride, "ride"), ride.detail_path);
  assert.equal(moveActivityDetailPath(request, "synthetic_request"), request.detail_path);
  assert.equal(moveActivityDetailPath({ ...ride, detail_path: "https://example.test/steal" }, "ride"), null);
  assert.deepEqual(moveActivityDestination(ride), {
    area: "move",
    screen: "M04",
    params: {
      code: ride.code,
      detailPath: ride.detail_path,
      activityItem: {
        code: ride.code,
        kind: "ride",
        side: "customer",
        state: "in_trip",
        detail_path: ride.detail_path,
      },
    },
  });
  assert.equal(moveActivityDestination(request).screen, "TRACK01");
  assert.equal(moveActivityDestination(request).params.provider, true);
});

test("detail fetch validates the summary path and fences a session switch", async () => {
  const { ctx, calls, setCurrent } = makeContext({
    [ride.detail_path]: { ride: { code: ride.code, state: "in_trip" } },
  });
  assert.deepEqual(await fetchMoveActivityDetail(ctx, ride, "ride"), {
    status: "ready",
    detail: { code: ride.code, state: "in_trip" },
  });
  assert.deepEqual(calls, [ride.detail_path]);

  let resolveDetail;
  ctx.api = () => new Promise((resolve) => { resolveDetail = resolve; });
  const pending = fetchMoveActivityDetail(ctx, ride, "ride");
  setCurrent(false);
  resolveDetail({ ride: { code: ride.code, state: "in_trip" } });
  assert.deepEqual(await pending, { status: "stale" });
});

test("active response validation fails closed on malformed or unsafe summary data", async () => {
  const invalid = { ...ride, detail_path: "https://example.test/" };
  const { ctx } = makeContext({
    "/api/v8/rides/active": summary(invalid),
    "/api/v8/move/requests/active": { count: 1, items: [], truncated: false },
  });
  const activity = await fetchMoveActivity(ctx);
  assert.equal(activity.status, "error");
  assert.equal(activity.rides.status, "error");
  assert.equal(activity.syntheticRequests.status, "error");
});

test("status sharing prefers the share sheet, falls back to clipboard, and emergency numbers stay explicit", async () => {
  let shared;
  assert.equal(await shareMoveStatus({
    title: "Ride",
    text: "Status only",
    share: async (payload) => { shared = payload; },
    writeText: async () => assert.fail("share sheet should be preferred"),
  }), "shared");
  assert.deepEqual(shared, { title: "Ride", text: "Status only" });

  let copied;
  assert.equal(await shareMoveStatus({ title: "Ride", text: "Status only", writeText: async (text) => { copied = text; } }), "copied");
  assert.equal(copied, "Status only");
  assert.equal(await shareMoveStatus({ title: "Ride", text: "Status only" }), "unavailable");
  assert.equal(emergencyCallHref("112"), "tel:112");
  assert.equal(emergencyCallHref("108"), "tel:108");
  assert.equal(emergencyCallHref("1-1x2"), null);
});
