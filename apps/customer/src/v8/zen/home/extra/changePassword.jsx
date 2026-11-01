// Account / Security -> Change password (accounts that already have a password; passwordless accounts use Add a password).
// Backend: POST /api/auth/change-password { current_password, new_password } — session-derived, throttled, current password checked,
// shared SR-05 policy, and every session is signed out afterwards (so this device signs in again with the new password).
// The write uses the SHARED lifecycle; it is never replayed automatically, and an unknown result is shown as "could not confirm".
import { useState } from "react";
import { ZBtn, ZField, ZInput, ZNote, ZSheet } from "../../ZenKit.jsx";
import { useLifecycle } from "../../../lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../../../lifecycle/LifecycleStatus.jsx";
import { jsonWrite, writeStatusView } from "../../../../components/onboardingWrite.js";
import { releaseAccountCaches, accountReleaseSettled } from "../../../../howdiAccountCache.js";

export function ChangePasswordSheet({ ctx, onClose }) {
  const life = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const [cur, setCur] = useState(""); const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [local, setLocal] = useState(""); const [done, setDone] = useState(false);
  const busy = life.phase === "loading";
  const submit = async () => {
    setLocal("");
    if (!cur) { setLocal("Enter your current password."); return; }
    if (!pw) { setLocal("Enter a new password."); return; }
    if (pw !== pw2) { setLocal("The two new passwords don't match."); return; }
    const res = await life.run((signal) => jsonWrite(`${ctx.apiBase || ""}/api/auth/change-password`,
      { method: "POST", headers: ctx.headers ? ctx.headers() : {}, body: { current_password: cur, new_password: pw } }, signal));
    if (res?.ok) { setCur(""); setPw(""); setPw2(""); setDone(true); }
  };
  // Q-010-R2 N3: let the departing account's IndexedDB cleanup finish (bounded) before the page reloads.
  const finish = () => { try { releaseAccountCaches(); localStorage.removeItem("howdiSessionToken"); localStorage.removeItem("howdiUser"); } catch { } accountReleaseSettled().finally(() => window.location.assign("/")); };
  const view = writeStatusView(life);
  return (
    <ZSheet title="Change password" sub="You'll be signed out on every device and sign in again with the new password." onClose={() => (done ? finish() : !busy && onClose?.())}>
      <div className="zv-sheetbody" data-testid="G20-change-password">
        {done ? <>
          <ZNote kind="info"><span role="status">Password changed. Sign in again with your new password.</span></ZNote>
          <ZBtn onClick={finish}>Sign in</ZBtn>
        </> : <>
          <ZField label="Current password"><ZInput type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} disabled={busy} /></ZField>
          <ZField label="New password"><ZInput type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} disabled={busy} /></ZField>
          <ZField label="Confirm new password"><ZInput type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} disabled={busy} /></ZField>
          <ZBtn onClick={submit} disabled={busy}>{busy ? "Changing…" : "Change password"}</ZBtn>
          {local && <ZNote kind="err"><span>{local}</span></ZNote>}
          <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={submit} />
        </>}
      </div>
    </ZSheet>
  );
}
