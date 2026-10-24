// Keyboard focus for full-screen modal dialogs (role="dialog" aria-modal="true").
// - Focus moves into the dialog when it opens (if it is not already inside).
// - Tab / Shift+Tab wrap inside the dialog, so focus never reaches the page behind it.
// - Only the top visible modal handles keys; hidden duplicate copies of a dialog are ignored.
// - When the dialog closes, focus returns to where it was, if that element is still on the page.
import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const isVisible = (el) => {
  if (!el || !el.getClientRects().length) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none";
};
// Tab order only: elements with tabindex="-1" (for example the non-selected options of a radio group) are not Tab stops.
const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && isVisible(el) && !el.closest("[inert]") && el.getAttribute("aria-hidden") !== "true");
const topModal = () => [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].filter(isVisible).pop() || null;

export function useModalFocus() {
  const ref = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    const place = () => {
      const el = ref.current;
      if (!el || topModal() !== el || el.contains(document.activeElement)) return;
      const first = focusables(el)[0];
      if (first) first.focus({ preventScroll: true });
      else { if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); }
    };
    const t = setTimeout(place, 0);
    const onKey = (e) => {
      if (e.key !== "Tab") return;
      const el = ref.current;
      if (!el || topModal() !== el) return;
      const list = focusables(el);
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0]; const last = list[list.length - 1];
      const active = document.activeElement;
      if (!el.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus({ preventScroll: true }); return; }
      if (e.shiftKey && active === first) { e.preventDefault(); last.focus({ preventScroll: true }); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus({ preventScroll: true }); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey, true);
      if (opener && opener.isConnected && typeof opener.focus === "function" && !topModal()) opener.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
