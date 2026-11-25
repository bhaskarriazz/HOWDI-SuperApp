/**
 * Resolves the authoritative customer API base URL.
 * Prioritizes VITE_API_BASE_URL when configured.
 * In browser contexts, safely defaults to window.location.origin for HTTPS,
 * *.howdi.in, and all remote preview/tunnel hostnames to avoid mixed-content blocking.
 * Defaults to http://localhost:5000 only in local HTTP dev environments.
 */
export function resolveCustomerApiBase() {
  const envVal = typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL;
  if (typeof envVal === "string" && envVal.trim() !== "") {
    return envVal.trim().replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    const h = window.location.hostname || "";
    const p = window.location.port || "";
    if (window.location.protocol === "https:" || h.includes("howdi.in") || p === "5050" || (h && h !== "localhost" && h !== "127.0.0.1")) {
      return window.location.origin;
    }
  }
  return "http://localhost:5000";
}
