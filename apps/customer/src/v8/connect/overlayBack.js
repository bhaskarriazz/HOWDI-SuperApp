// Back + Escape for full-screen Connect overlays (Story viewer, composer, Join the Vibe hub/create, muted sheet). ONE stack, ONE handler:
//  • App.appBack() (browser / Android / edge-swipe Back) calls runOverlayBack() FIRST, so Back closes the top overlay instead of leaving Connect/HOWDI.
//  • Escape runs the same top-of-stack handler (a report sheet that is open keeps Escape to itself).
// In-app ✕/‹ buttons close through their own handlers and never touch history (no double navigation).
const stack = [];
let escInstalled = false;
function installEsc() {
  if (escInstalled || typeof window === "undefined") return; escInstalled = true;
  window.addEventListener("keydown", (e) => { if (e.key !== "Escape" || e.defaultPrevented || !stack.length) return; if (document.querySelector(".rp2-bg")) return; runOverlayBack(); });
}
export function pushOverlayBack(fn) { installEsc(); const rec = { fn }; stack.push(rec); return () => { const i = stack.lastIndexOf(rec); if (i >= 0) stack.splice(i, 1); }; }
export function runOverlayBack() { const rec = stack[stack.length - 1]; if (!rec) return false; try { rec.fn(); } catch { /* ignore */ } return true; }
export const overlayDepth = () => stack.length;
