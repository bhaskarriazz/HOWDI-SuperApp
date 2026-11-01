// Account / Security -> Deactivate account, and Audiences & data -> Delete account (one sheet, two separate actions).
// Backend: account-lifecycle.cjs. Step-up: a fresh code to the account's phone. Both actions sign the person out everywhere and
// can be undone for 30 days by verifying the phone number from the sign-in screen ("Restore your account").
// Deletion: the request never erases anything by itself. Final deletion waits for the retention schedule and is held while
// anything is open (for example an HPay balance, which is never forfeited). Reads and writes use the SHARED lifecycle;
// writes are never replayed automatically, and an unknown result is shown as "could not confirm".
import { useEffect, useState } from "react";
import { ZBtn, ZField, ZInput, ZLink, ZNote, ZSheet, ZI } from "../../ZenKit.jsx";
import { useLifecycle } from "../../../lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../../../lifecycle/LifecycleStatus.jsx";
import { jsonWrite, writeStatusView } from "../../../../components/onboardingWrite.js";
import { releaseAccountCaches, accountReleaseSettled } from "../../../../howdiAccountCache.js";

const CODE_LEN = 4;
const OBLIGATION_TEXT = {
  hpay_balance: "You have an HPay balance. It stays yours: final deletion waits until it is withdrawn or transferred.",
  open_orders: "You have orders that are not finished. Final deletion waits until they are completed or cancelled.",
  open_disputes: "You have an open dispute. Final deletion waits until it is resolved.",
  open_work_orders: "You have Work bookings that are not finished. Final deletion waits until they are closed.",
  hpay_balance_v8: "You have an HPay balance. It stays yours: final deletion waits until it is withdrawn or transferred.",
  open_shop_orders: "You have Shop orders on the way. Final deletion waits until they are delivered or cancelled.",
  open_store_sales: "Your store has orders still to deliver. Final deletion waits until they are completed.",
  organisation_last_owner: "You are the only owner of an organisation. Make someone else an owner first; final deletion waits until then.",
};

export function AccountCloseSheet({ ctx, mode, onClose }) {
  const deleting = mode === "delete";
  const headers = () => (ctx.headers ? ctx.headers() : {});
  const base = ctx.apiBase || "";
  const info = useLifecycle({ kind: "read", method: "GET", signedIn: true });
  const codeLife = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const actLife = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const [sent, setSent] = useState(false); const [code, setCode] = useState(""); const [agree, setAgree] = useState(false);
  const [local, setLocal] = useState(""); const [done, setDone] = useState(null);

  useEffect(() => {
    if (!deleting) return;
    info.run(async (signal) => {
      try { const r = await fetch(`${base}/api/account/lifecycle`, { headers: headers(), signal }); return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) }; }
      catch (e) { return { ok: false, status: 0, aborted: e?.name === "AbortError", json: {} }; }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ob = info.phase === "done" && info.result?.ok ? info.result.json?.deletion : null;
  const infoKey = info.phase === "failed" ? info.key : (info.phase === "loading" && info.stage === "slow" ? "slow" : null);

  const sendCode = async () => {
    setLocal("");
    const res = await codeLife.run((signal) => jsonWrite(`${base}/api/account/close/request`, { method: "POST", headers: headers(), body: {} }, signal));
    if (res?.ok) setSent(true);
  };
  const submit = async () => {
    setLocal("");
    if (code.length !== CODE_LEN) { setLocal(`Enter the ${CODE_LEN}-digit code.`); return; }
    if (!agree) { setLocal(deleting ? "Confirm that you want to delete your account." : "Confirm that you want to deactivate your account."); return; }
    const res = await actLife.run((signal) => jsonWrite(`${base}/api/account/${deleting ? "delete" : "deactivate"}`,
      { method: "POST", headers: headers(), body: deleting ? { code, confirm: "DELETE" } : { code } }, signal));
    if (res?.ok) setDone(res.json || {});
  };
  // After success the session no longer works: clear it on this device and start again at sign-in.
  // Q-010-R2 N3: let the departing account's IndexedDB cleanup finish (bounded) before the page reloads.
  const finish = () => { try { releaseAccountCaches(); localStorage.removeItem("howdiSessionToken"); localStorage.removeItem("howdiUser"); } catch { } accountReleaseSettled().finally(() => window.location.assign("/")); };
  const busy = codeLife.phase === "loading" || actLife.phase === "loading";
  const view = writeStatusView(sent ? actLife : codeLife);
  const until = done?.window_ends_at ? new Date(done.window_ends_at).toLocaleDateString() : "";

  return (
    <ZSheet title={deleting ? "Delete account" : "Deactivate account"} onClose={() => (done ? finish() : !busy && onClose?.())}
      sub={deleting ? "Request deletion. You have 30 days to cancel." : "Take a break. You can come back within 30 days."}>
      <div className="zv-sheetbody" data-testid={deleting ? "account-delete" : "account-deactivate"}>
        {done ? <>
          <ZNote kind="info"><span role="status">{deleting
            ? `Deletion requested. You can cancel it until ${until} from the sign-in screen: choose "Restore your account" and verify your phone number.`
            : `Account deactivated. You can reactivate it until ${until} from the sign-in screen: choose "Restore your account" and verify your phone number.`}</span></ZNote>
          <ZBtn onClick={finish}>OK</ZBtn>
        </> : <>
          <ul style={{ margin: "0 0 8px", paddingLeft: 18, display: "grid", gap: 4 }}>
            <li>You will be signed out on every device.</li>
            <li>{deleting ? "Your account can't be used while the request is open." : "Your account can't be used while it is deactivated."}</li>
            <li>{deleting ? "Within 30 days you can cancel by verifying your phone number." : "Within 30 days you can reactivate by verifying your phone number."}</li>
            {deleting && <li>Records the law requires us to keep are kept for the required time. Nothing is erased while something is still open.</li>}
          </ul>
          {deleting && infoKey && <LifecycleStatus state={infoKey} variant="inline" method="GET" onRetry={info.retry} />}
          {deleting && ob && ob.items.map((i) => <ZNote key={i.kind} icon={ZI.info}><span>{OBLIGATION_TEXT[i.kind] || "Something on your account is still open; final deletion waits until it is resolved."}</span></ZNote>)}
          {deleting && ob && ob.unconfirmed.length > 0 && <ZNote icon={ZI.info}><span>We couldn't check everything on your account right now. Final deletion stays on hold until it is checked.</span></ZNote>}
          {deleting && ob && ob.retention && ob.retention.unapproved.length > 0 && <ZNote icon={ZI.info}><span>Final deletion happens only after HOWDI's record-keeping rules are approved. Until then your request stays open, your account can't be used, and you can cancel it within 30 days.</span></ZNote>}
          {!sent ? <ZBtn onClick={sendCode} disabled={busy}>{codeLife.phase === "loading" ? "Sending…" : "Send a code to my phone"}</ZBtn> : <>
            <ZField label={`Code (${CODE_LEN} digits)`}><ZInput inputMode="numeric" autoComplete="one-time-code" maxLength={CODE_LEN} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LEN))} /></ZField>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
              <span>{deleting ? "I want to delete my HOWDI account." : "I want to deactivate my HOWDI account."}</span>
            </label>
            <ZBtn onClick={submit} disabled={busy}>{actLife.phase === "loading" ? "Working…" : deleting ? "Request deletion" : "Deactivate"}</ZBtn>
            <ZLink onClick={sendCode} disabled={busy}>Send a new code</ZLink>
          </>}
          {local && <ZNote kind="err"><span>{local}</span></ZNote>}
          <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={sent ? submit : sendCode} />
        </>}
      </div>
    </ZSheet>
  );
}
