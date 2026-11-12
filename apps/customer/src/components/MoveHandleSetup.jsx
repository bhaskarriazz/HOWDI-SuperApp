import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HandleStep } from "./HowdiOnboardingV2.jsx";

// Reuse the accepted handle form, then confirm persistence with the same session
// before allowing the host to resume the originally requested Move route.
export default function MoveHandleSetup({ apiBase, user, isCurrent: boundaryCurrent, onSaved, onBack }) {
  const headers = useRef((() => { try { const token = localStorage.getItem("howdiSessionToken"); return token ? { Authorization: `Bearer ${token}` } : {}; } catch { return {}; } })()).current;
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrent = () => { try { return mounted.current && boundaryCurrent() === true; } catch { return false; } };
  const savedHandle = useRef("");
  const confirm = async ({ handle }) => {
    if (!isCurrent()) return;
    savedHandle.current = handle;
    setError("");
    try {
      const r = await fetch(`${apiBase}/api/connect/bootstrap`, { headers, cache: "no-store" });
      const data = await r.json();
      if (!isCurrent()) return;
      if (!r.ok || data.profile?.public_username !== handle) throw new Error("Your username could not be confirmed. Please retry.");
      const gate = await fetch(`${apiBase}/api/v8/rides/config`, { headers, cache: "no-store" });
      const config = await gate.json();
      if (!isCurrent()) return;
      if (!gate.ok || config.preview !== true || config.production_gate !== "CLOSED") throw new Error("Your username was saved, but Move could not be reopened. Please retry.");
      onSaved({ ...user, public_username: handle });
    } catch (e) { if (isCurrent()) setError(e.message || "Could not confirm your username. Please retry."); }
  };
  return createPortal(<div className="ch-handle-layer" style={{ position: "fixed", inset: 0, zIndex: 2147481200, overflowY: "auto", background: "var(--v-page, #f3f6fc)" }}>
    <HandleStep apiBase={apiBase} user={{ ...user, public_username: "", publicUsername: "" }} isCurrent={isCurrent} onBack={onBack} onNext={confirm} />
    {error && <div role="alert" style={{ position: "fixed", bottom: 16, left: "5%", right: "5%", zIndex: 1 }}><p>{error}</p><button type="button" onClick={() => confirm({ handle: savedHandle.current })}>Retry confirmation</button></div>}
  </div>, document.body);
}
