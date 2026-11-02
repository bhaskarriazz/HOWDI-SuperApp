// Account / Security -> Add a password (Zen V2 sheet). Used only when the account has NO password yet.
// Flow: request code (POST /api/auth/password/add/request) -> enter the 4-digit code -> new password + confirm -> success.
// Backend: POST /api/auth/password/add checks the password policy FIRST, then the code (so a weak password never uses up a code),
// and writes password_hash + password_enabled=TRUE only while the account still has no password. Reuses the existing policy; no new one here.
// Writes run on the SHARED lifecycle (useLifecycle). Never auto-replayed. A write whose result is unknown shows "unconfirmed".
import { useEffect, useState } from "react";
import { ZBtn, ZField, ZInput, ZLink, ZNote, ZSheet } from "../../ZenKit.jsx";
import { useLifecycle } from "../../../lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../../../lifecycle/LifecycleStatus.jsx";
import { jsonWrite, writeStatusView } from "../../../../components/onboardingWrite.js";

const CODE_LEN = 4;

export function AddPasswordSheet({ ctx, onClose, onAdded }) {
  const [step, setStep] = useState("code"); // code | password | done
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [localText, setLocalText] = useState("");
  const requestLife = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const addLife = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const headers = () => (ctx.headers ? ctx.headers() : {});

  const requestCode = () => requestLife.run((signal) =>
    jsonWrite(`${ctx.apiBase}/api/auth/password/add/request`, { method: "POST", body: {}, headers: headers() }, signal))
    .then((res) => { if (res?.ok) setStep("code"); return res; });

  // Opening the sheet requests the first code. The person can resend it.
  useEffect(() => { requestCode(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const submit = () => {
    setLocalText("");
    if (code.replace(/\D/g, "").length !== CODE_LEN) { setLocalText(`Enter the ${CODE_LEN}-digit code.`); return; }
    if (pw.length === 0) { setLocalText("Enter a new password."); return; }
    if (pw !== pw2) { setLocalText("The two passwords don't match."); return; }
    addLife.run((signal) => jsonWrite(`${ctx.apiBase}/api/auth/password/add`,
      { method: "POST", body: { code: code.replace(/\D/g, ""), new_password: pw }, headers: headers() }, signal))
      .then((res) => {
        if (res?.ok) { setPw(""); setPw2(""); setStep("done"); onAdded?.(); }
        return res;
      });
  };

  const current = step === "password" ? addLife : requestLife;
  const view = writeStatusView(current);
  const retry = step === "password" ? submit : requestCode;
  const busy = requestLife.phase === "loading" || addLife.phase === "loading";

  return (
    <ZSheet title="Add a password" sub="A password is another secure way to sign in. You can keep signing in with a code." onClose={() => !busy && onClose?.()}>
      <div className="zv-sheetbody" data-testid="G20-add-password" data-step={step}>
        {step === "code" && <>
          <p>{`Enter the ${CODE_LEN}-digit code we sent to your mobile number.`}</p>
          <ZField label="Code">
            <ZInput inputMode="numeric" autoComplete="one-time-code" maxLength={CODE_LEN} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LEN))} aria-describedby="ap-code-help" />
          </ZField>
          <p id="ap-code-help" className="zv-none">Didn't get it? <ZLink onClick={requestCode} disabled={busy}>Send a new code</ZLink></p>
          <ZBtn onClick={() => { setLocalText(""); if (code.length === CODE_LEN) setStep("password"); else setLocalText(`Enter the ${CODE_LEN}-digit code.`); }} disabled={busy}>Continue</ZBtn>
        </>}
        {step === "password" && <>
          <ZField label="New password">
            <ZInput type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </ZField>
          <ZField label="Confirm password">
            <ZInput type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </ZField>
          <ZBtn onClick={submit} disabled={busy}>{addLife.phase === "loading" ? "Adding…" : "Add password"}</ZBtn>
          <ZLink onClick={() => setStep("code")} disabled={busy}>Back</ZLink>
        </>}
        {step === "done" && <ZNote kind="info"><span>Password added. You can now sign in with it or with a code.</span></ZNote>}
        {localText && <ZNote kind="err"><span>{localText}</span></ZNote>}
        {step !== "done" && <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={retry} />}
        {step === "done" && <ZBtn onClick={() => onClose?.()}>Done</ZBtn>}
      </div>
    </ZSheet>
  );
}
