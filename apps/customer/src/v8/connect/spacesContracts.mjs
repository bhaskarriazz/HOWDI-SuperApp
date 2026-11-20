export function accountScopedResult(result, accountKey) {
  return result?.userKey === accountKey ? result : null;
}

export function membershipPath(row, action) {
  if (!row || row.id == null || !["join", "leave"].includes(action)) {
    throw new Error("A valid space and membership action are required.");
  }
  const id = encodeURIComponent(String(row.id));
  if (row.sys === "social") return `/api/connect/groups-channels/${id}/${action}`;
  if (row.sys === "community") return `/api/connect/communities/${id}/join`;
  throw new Error("This space type doesn't support membership changes.");
}
