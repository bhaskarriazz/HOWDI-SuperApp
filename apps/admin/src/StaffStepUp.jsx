import React, { useEffect, useRef, useState } from "react";
import { adminSessionBoundary, call, STAFF_STEP_UP_PATH } from "./live.js";

export default function StaffStepUp({ onClose }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const input = useRef(null);
  const close = useRef(null);
  const pending = useRef(false);

  useEffect(() => {
    const previousFocus = document.activeElement;
    input.current?.focus();
    return () => {
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => { if (verified) close.current?.focus(); }, [verified]);

  async function verify(event) {
    event.preventDefault();
    const origin = adminSessionBoundary();
    if (origin == null || pending.current || !/^\d{6}$/.test(code)) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const request = call(STAFF_STEP_UP_PATH, { method: "POST", body: { code } });
    setCode("");
    const response = await request;
    pending.current = false;
    if (origin !== adminSessionBoundary()) return;
    setBusy(false);
    if (response.ok && response.data?.status === "success" && response.data.step_up_valid_seconds > 0) {
      setVerified(true);
    } else {
      setError(response.code === "STAFF_AUTH_FAILED" ? "That code didn’t work. Use a fresh code from your authenticator." :
        response.message || "Verification could not be confirmed. Try again.");
      input.current?.focus();
    }
  }

  return <section className="card staff-step-up" aria-labelledby="staff-step-up-title">
    <div className="pad">
      <h2 id="staff-step-up-title">Verify with your authenticator</h2>
      {verified ? <>
        <p role="status">Authenticator verified. Return to the action and retry it.</p>
        <button ref={close} type="button" className="btn" onClick={onClose}>Done</button>
      </> : <form onSubmit={verify}>
        <p className="hint">This action requires a fresh code from your authenticator app.</p>
        <label className="flabel" htmlFor="staff-step-up-code">6-digit authenticator code</label>
        <input ref={input} id="staff-step-up-code" className="input" autoComplete="one-time-code" inputMode="numeric"
          maxLength={6} value={code} readOnly={busy} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
        {error && <p className="chip danger" role="alert">{error}</p>}
        <div className="row">
          <button type="submit" className="btn primary" disabled={busy || !/^\d{6}$/.test(code)}>{busy ? "Verifying…" : "Verify"}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </form>}
    </div>
  </section>;
}
