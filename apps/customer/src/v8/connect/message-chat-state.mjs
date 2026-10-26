export function groupListView({ status = "loading", count = 0 } = {}) {
  if (count > 0) return "results";
  if (status === "loading") return "loading";
  if (status === "error") return "error";
  return "empty";
}

export function groupListErrorKind(status) {
  if (status === 401) return "sign-in-required";
  if (status === 403) return "permission-denied";
  return "error";
}

export function groupListErrorText(status, message = "") {
  if (status === 401) return "Sign in to view group chats.";
  if (status === 403) return "Group chats aren’t available for this account.";
  return String(message || "").trim() || "Group chats couldn’t load. Try again.";
}

export function conversationThreadView({ status = "idle", messageCount = 0, pendingCount = 0 } = {}) {
  if (messageCount > 0 || pendingCount > 0) return "messages";
  if (status === "idle" || status === "loading") return "loading";
  if (status === "sign-in-required") return "sign-in-required";
  if (status === "unavailable") return "unavailable";
  if (status === "error") return "error";
  if (status === "ready") return "empty";
  return "loading";
}
