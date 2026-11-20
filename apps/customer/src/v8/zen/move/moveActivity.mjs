const RIDE_ACTIVE_PATH = "/api/v8/rides/active";
const SYNTHETIC_ACTIVE_PATH = "/api/v8/move/requests/active";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const validCode = (value) => typeof value === "string" && /^[A-Z0-9-]{10,80}$/.test(value);

function normalizeSummary(payload, kind) {
  if (!isObject(payload) || !Number.isSafeInteger(payload.count) || payload.count < 0 ||
      !Array.isArray(payload.items) || payload.items.length > 100 || payload.count < payload.items.length ||
      typeof payload.truncated !== "boolean" || payload.truncated !== (payload.count > payload.items.length)) {
    throw new Error("Move active summary returned an invalid response.");
  }

  const isRide = kind === "ride";
  const detailPrefix = isRide ? "/api/v8/rides/" : "/api/v8/move/requests/";
  const expectedKind = isRide ? "ride" : "synthetic_request";
  const allowedSides = isRide ? ["customer", "driver"] : ["customer", "provider"];
  const allowedStates = isRide
    ? ["requested", "accepted", "in_trip"]
    : ["requested", "assigned", "in_transit"];
  const allowedCategories = ["ride", "parcel", "goods", "crops", "machinery"];

  const items = payload.items.map((item) => {
    if (!isObject(item) || !validCode(item.code) || item.kind !== expectedKind ||
        !allowedSides.includes(item.side) || !allowedStates.includes(item.state) ||
        item.detail_path !== `${detailPrefix}${item.code}` ||
        item.preview !== true || item.live_dispatch !== false || item.financial_operations !== false ||
        item.synthetic_preview !== !isRide ||
        (isRide ? typeof item.vehicle_class !== "string" : !allowedCategories.includes(item.category))) {
      throw new Error("Move active summary returned an invalid item.");
    }

    return {
      code: item.code,
      kind: expectedKind,
      side: item.side,
      state: item.state,
      detail_path: item.detail_path,
      ...(typeof item.destination === "string" ? { destination: item.destination } : {}),
      ...(isRide && typeof item.vehicle_class === "string" ? { vehicle_class: item.vehicle_class } : {}),
      ...(!isRide && typeof item.category === "string" ? { category: item.category } : {}),
      ...(!isRide && typeof item.scheduled_at === "string" ? { scheduled_at: item.scheduled_at } : {}),
    };
  });

  return { status: "ready", count: payload.count, items, truncated: payload.truncated };
}

async function loadSource(ctx, path, kind) {
  try {
    return normalizeSummary(await ctx.api(path), kind);
  } catch (error) {
    return {
      status: "error",
      error: error?.message || "Move activity could not be loaded.",
      count: null,
      items: [],
      truncated: false,
    };
  }
}

export async function fetchMoveActivity(ctx, isCurrent = () => true) {
  if (!ctx?.user || typeof ctx.api !== "function") {
    return { status: "signed_out", rides: null, syntheticRequests: null };
  }

  const [rides, syntheticRequests] = await Promise.all([
    loadSource(ctx, RIDE_ACTIVE_PATH, "ride"),
    loadSource(ctx, SYNTHETIC_ACTIVE_PATH, "synthetic_request"),
  ]);
  if (!isCurrent()) return { status: "stale", rides: null, syntheticRequests: null };

  const readyCount = Number(rides.status === "ready") + Number(syntheticRequests.status === "ready");
  return {
    status: readyCount === 2 ? "ready" : readyCount === 1 ? "partial" : "error",
    rides,
    syntheticRequests,
  };
}

export function moveActivityDetailPath(item, kind) {
  if (!isObject(item) || !validCode(item.code)) return null;
  const expected = kind === "ride"
    ? `/api/v8/rides/${item.code}`
    : kind === "synthetic_request"
      ? `/api/v8/move/requests/${item.code}`
      : null;
  return expected && item.detail_path === expected ? expected : null;
}

export function moveActivityDestination(item) {
  const detailPath = moveActivityDetailPath(item, item?.kind);
  if (!detailPath) return null;
  const screen = item.kind === "synthetic_request"
    ? "TRACK01"
    : item.side === "driver"
      ? "M11"
      : item.state === "in_trip" ? "M04" : "M03";
  return {
    area: "move",
    screen,
    params: {
      code: item.code,
      detailPath,
      activityItem: {
        code: item.code,
        kind: item.kind,
        side: item.side,
        state: item.state,
        detail_path: detailPath,
      },
      ...(item.kind === "synthetic_request" ? { provider: item.side === "provider" } : {}),
    },
  };
}

function currentContext(ctx) {
  if (!ctx?.user || !ctx.sessionBoundary || typeof ctx.isCurrentBoundary !== "function" ||
      typeof ctx.isLiveInstance !== "function") return false;
  try {
    return ctx.isCurrentBoundary(ctx.sessionBoundary) === true && ctx.isLiveInstance() === true;
  } catch {
    return false;
  }
}

// Dock-facing contract: callers supply the current authenticated Move context; no user IDs or addresses leave this module.
export async function getMoveActivitySnapshot(ctx) {
  if (!currentContext(ctx)) {
    return { status: "unavailable", rides: null, syntheticRequests: null, totalCount: null };
  }
  const activity = await fetchMoveActivity(ctx, () => currentContext(ctx));
  if (activity.status === "stale") {
    return { status: "stale", rides: null, syntheticRequests: null, totalCount: null };
  }

  const compact = (source) => ({
    status: source.status,
    count: source.count,
    items: source.items.map(({ code, kind, side, state, detail_path }) => ({ code, kind, side, state, detail_path })),
    truncated: source.truncated,
  });
  const rides = compact(activity.rides);
  const syntheticRequests = compact(activity.syntheticRequests);
  return {
    status: activity.status,
    rides,
    syntheticRequests,
    totalCount: activity.status === "ready" ? rides.count + syntheticRequests.count : null,
  };
}

export async function fetchMoveActivityDetail(ctx, item, kind) {
  const path = moveActivityDetailPath(item, kind);
  if (!path) return { status: "error", error: "Move activity detail is invalid." };
  if (!currentContext(ctx)) return { status: "stale" };
  try {
    const detail = await ctx.api(path);
    if (!currentContext(ctx)) return { status: "stale" };
    const record = kind === "ride" ? detail?.ride : detail?.request;
    if (record?.code !== item.code) return { status: "error", error: "Move activity detail is no longer available." };
    return { status: "ready", detail: record };
  } catch (error) {
    if (!currentContext(ctx)) return { status: "stale" };
    return { status: "error", error: error?.message || "Move activity detail could not be loaded." };
  }
}

export async function shareMoveStatus({ title, text, share, writeText }) {
  if (typeof share === "function") {
    await share({ title, text });
    return "shared";
  }
  if (typeof writeText === "function") {
    await writeText(text);
    return "copied";
  }
  return "unavailable";
}

export function emergencyCallHref(number) {
  const digits = String(number ?? "").trim();
  return /^\d{2,5}$/.test(digits) ? `tel:${digits}` : null;
}
