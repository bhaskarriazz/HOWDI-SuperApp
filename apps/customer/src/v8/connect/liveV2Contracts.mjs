export function liveStatusLabel(status, connection, isHost, lobby) {
  const current = String(status || "").toUpperCase();
  const transport = String(connection || "").toUpperCase();
  if (current === "ENDED") return "Ended";
  if (current === "LIVE" && ["FAILED", "RECONNECTING", "DISCONNECTED"].includes(transport)) return "Reconnecting";
  if (current === "LIVE") return "Live";
  if (current === "SCHEDULED") return "Scheduled";
  if (isHost && lobby) return "Camera check";
  return "Not started";
}

export function liveShareMessage(result) {
  if (result?.status === "shared") return "Live link shared.";
  if (result?.status === "copied") return "Live link copied.";
  if (result?.status === "cancelled") return "";
  if (result?.status === "failed") return result.message || "Unable to share the Live link.";
  return "We couldn't confirm that the Live link was shared. Nothing was recorded.";
}
