import { parseGlobalSearchDirectRoute } from "../../../globalSearchK5B.js";

const MARK_ALL = [
  { sources: ["general", "orders"], path: "/api/notifications/read-all", method: "POST", body: {} },
  { sources: ["works"], path: "/api/works/customer/notifications/read-all", method: "PATCH" },
  { sources: ["connect"], path: "/api/connect/notifications/read-all", method: "PATCH" },
  { sources: ["v8works"], path: "/api/v8/works/notifications/read", method: "POST", body: { all: true } },
];

const MARK_ONE = {
  general: (item) => ({ path: `/api/notifications/${encodeURIComponent(item.sourceId)}/read`, method: "POST", body: {} }),
  works: (item) => ({ path: `/api/works/customer/notifications/${encodeURIComponent(item.sourceId)}/read`, method: "PATCH" }),
  connect: (item) => ({ path: `/api/connect/notifications/${encodeURIComponent(item.sourceId)}/read`, method: "PATCH" }),
  v8works: (item) => ({ path: "/api/v8/works/notifications/read", method: "POST", body: { booking: item.sourceId } }),
};

async function request(api, operation) {
  const { path, ...options } = operation;
  const result = await api(path, options);
  if (result?.status === "error") throw new Error("The notification service rejected the update.");
}

function safeRoute(value) {
  return parseGlobalSearchDirectRoute(value)?.route || null;
}

export function homeNotificationRoutes({ general = [], orders = [], connect = [] } = {}) {
  const routes = new Map();
  const add = (source, item, ...values) => {
    if (item?.id == null) return;
    const route = values.map(safeRoute).find(Boolean);
    if (route) routes.set(`${source}:${item.id}`, route);
  };
  general.forEach((item) => add("general", item, item.action_path));
  orders.forEach((item) => add("orders", item, item.action_url, item.action_target));
  connect.forEach((item) => {
    const target = item?.target && typeof item.target === "object" ? item.target : null;
    const profileRoute = target?.kind === "PROFILE" ? `/@${target.username || target.public_username || ""}` : null;
    add("connect", item, target?.route, profileRoute);
  });
  return routes;
}

export async function markHomeNotificationRead(api, item) {
  const operation = item && MARK_ONE[item.source]?.(item);
  if (!operation) return false;
  await request(api, operation);
  return true;
}

export async function markAllHomeNotificationsRead(api, items) {
  const pending = new Set(items.filter((item) => item.unread).map((item) => item.source));
  const operations = MARK_ALL.filter((operation) => operation.sources.some((source) => pending.has(source)));
  const results = await Promise.allSettled(operations.map((operation) => request(api, operation)));
  const readSources = new Set();
  const failedSources = new Set();
  results.forEach((result, index) => {
    const sources = operations[index].sources.filter((source) => pending.has(source));
    const target = result.status === "fulfilled" ? readSources : failedSources;
    sources.forEach((source) => target.add(source));
  });
  return { readSources, failedSources };
}
