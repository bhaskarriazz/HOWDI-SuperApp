// Theme persistence is scoped to an immutable server account ID and the host's
// live session fence. Public handles and guest fallbacks are never storage owners.
export function resolveThemeAccountRef(userId, scope) {
  if (userId == null || String(userId).trim() === "") return null;
  if (scope?.phase !== "signed_in" || scope?.accountId == null || String(scope.accountId) !== String(userId)) return null;
  try {
    if (typeof scope.isCurrent !== "function" || scope.isCurrent() !== true) return null;
  } catch {
    return null;
  }
  return `account-${String(userId)}`;
}

export function themeSessionIsCurrent(accountRef, userId, scope) {
  return Boolean(accountRef && resolveThemeAccountRef(userId, scope) === accountRef);
}
