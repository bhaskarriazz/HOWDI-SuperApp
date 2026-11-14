// Remove activation material from the browser's address bar/history immediately
// after the Admin hash router has copied it into memory.
export function clearActivationTokenFromAddressBar(locationObject, historyObject) {
  const hash = String(locationObject?.hash || "");
  const match = hash.match(/^#\/?activate\?(.+)$/);
  if (!match) return false;
  const params = new URLSearchParams(match[1]);
  if (!params.has("token")) return false;
  params.delete("token");
  const rest = params.toString();
  const cleanHash = `#/activate${rest ? `?${rest}` : ""}`;
  historyObject.replaceState(historyObject.state, "", `${locationObject.pathname}${locationObject.search}${cleanHash}`);
  return true;
}
