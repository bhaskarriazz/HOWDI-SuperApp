import { useMemo, useRef, useState } from "react";
import { ZBtn, ZCard, ZI } from "../ZenKit.jsx";
import { createRetryHandler, failureCopy } from "./sparkFallbackState.mjs";

/** Presentation-only Spark failure card. Retry is an explicit new request. */
export function SparkFallbackCard({ prompt, kind = "provider_unavailable", retryEligible = false, onRetry, onAuthRequired, partialResponse = "" }) {
  const [pending, setPending] = useState(false);
  const lock = useRef({ busy: false });
  const retry = useMemo(() => createRetryHandler({
    allowed: retryEligible && typeof onRetry === "function",
    onRetry,
    onPendingChange: setPending,
    lock: lock.current,
  }), [retryEligible, onRetry]);
  const copy = failureCopy(kind);
  return <ZCard className="zsp-fallback" role="alert" aria-labelledby="zsp-fallback-title">
    <div className="zsp-head2"><b id="zsp-fallback-title" style={{ color: "var(--z-ink)", display: "inline-flex", gap: 7, alignItems: "center" }}>{ZI.alert}{copy.title}</b></div>
    <p>{copy.message}</p>
    {partialResponse ? <div className="zsp-partial" aria-label="Partial response">{partialResponse}</div> : null}
    <div className="zsp-original"><b>Your prompt</b><p>{prompt}</p></div>
    {kind === "auth_required" && onAuthRequired ? <ZBtn kind="sec" full={false} onClick={onAuthRequired}>Sign in</ZBtn> : null}
    {retryEligible && onRetry ? <ZBtn kind="sec" full={false} disabled={pending} onClick={retry} aria-label={`Retry: ${prompt}`}>
      {pending ? "Retrying…" : "Retry"}
    </ZBtn> : null}
    {retryEligible && onRetry ? <span className="sr-only" role="status" aria-live="polite">{pending ? "A new request is being sent." : ""}</span> : null}
  </ZCard>;
}
