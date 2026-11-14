export function readHpayPreview(api) {
  return Promise.resolve().then(() => api("/api/hpay/me", { method: "GET" }));
}
