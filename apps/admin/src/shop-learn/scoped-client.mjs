// Credential-free adapter. The shared transport owner supplies an authoritative,
// synchronous boundary getter; epoch values are never credentials or user IDs.
export function scopedAdminClient({ call, boundary }) {
  let origin = null;
  try { origin = boundary(); } catch { /* unavailable authority remains closed */ }
  let mounted = true;
  const current = () => {
    try { return mounted && origin != null && boundary() === origin; } catch { return false; }
  };
  const stale = () => ({ ok: false, status: 0, kind: 'expired', code: 'STALE_ADMIN_SESSION', message: 'This staff session changed. Reopen the screen.' });
  return {
    current,
    dispose() { mounted = false; },
    async call(path, options) {
      if (!current()) return stale(); // Immediately before transport reads LIVE credentials.
      try { const result = await call(path, options); return current() ? result : stale(); }
      catch { return current() ? {ok:false,status:0,kind:'unavailable',message:'The server could not be reached.'} : stale(); }
    }
  };
}
