import { useEffect, useMemo, useState } from "react";
import { ZBtn, ZField, ZI, ZNote, ZSection, ZSheet } from "../ZenKit.jsx";
import { BASE } from "./sparkChat.mjs";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";
import { connectedAiPhaseLabel, CONNECTED_AI_PHASE, createSparkConnectedAiClient } from "./sparkConnectedAi.mjs";
import { formatSparkReset, formatTokenCount, normalizeSparkStatus, normalizeTokenUsageReport, tokenThresholdState } from "./sparkUsage.mjs";
import "./spark-usage.css";

const TOKEN_METRICS = [
  ["Input tokens", "input"],
  ["Output tokens", "output"],
  ["Total reported tokens", "totalReported"],
];

function StatusMetric({ label, value }) {
  return <div className="spark-usage-metric"><small>{label}</small><strong>{value}</strong></div>;
}

export function SparkQuotaMeter({ quota, unitLabel = "messages", fixtureLabel = "" }) {
  if (!quota) return <p className="spark-usage-unavailable" role="status">Quota unavailable.</p>;
  const used = Number(quota.used);
  const limit = Number(quota.dailyLimit ?? quota.daily_limit);
  const remaining = Number(quota.remaining);
  if (![used, limit, remaining].every(Number.isSafeInteger) || limit < 1 || used < 0 || remaining < 0) {
    return <p className="spark-usage-unavailable" role="status">Quota unavailable.</p>;
  }
  const pct = Math.max(0, Math.min(100, Math.round((used / limit) * 100)));
  return <div className="spark-quota" data-testid="spark-quota">
    {fixtureLabel && <span className="spark-fixture-label">{fixtureLabel}</span>}
    <div className="spark-usage-metrics">
      <StatusMetric label="Daily limit" value={`${limit.toLocaleString("en-IN")} ${unitLabel}`} />
      <StatusMetric label="Used today" value={used.toLocaleString("en-IN")} />
      <StatusMetric label="Remaining today" value={remaining.toLocaleString("en-IN")} />
    </div>
    <div className="spark-quota-progress" role="progressbar" aria-label={`Spark daily ${unitLabel} used`} aria-valuemin="0" aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}>
      <i style={{ width: `${pct}%` }} />
    </div>
  </div>;
}

function MetricGroup({ title, data }) {
  return <section className="spark-token-group" aria-label={title}>
    <h4>{title}</h4>
    <div className="spark-token-metrics">
      {TOKEN_METRICS.map(([label, key]) => <StatusMetric key={key} label={label} value={formatTokenCount(data?.[key])} />)}
    </div>
  </section>;
}

function TokenMeter({ usage }) {
  const report = normalizeTokenUsageReport(usage);
  const thresholdSource = report?.monthly?.totalReported ?? null;
  return <section className="spark-token-meter" aria-labelledby="spark-token-meter-title">
    <h3 id="spark-token-meter-title">BYOK token usage</h3>
    <p className="spark-usage-copy">This meter covers requests routed through HOWDI. It does not include calls made directly to a provider account.</p>
    <MetricGroup title="This session" data={report?.session || null} />
    <MetricGroup title="Monthly HOWDI-routed usage" data={report?.monthly || null} />
    <dl className="spark-usage-details">
      <div><dt>Provider / model</dt><dd>{report?.provider || report?.model ? [report.provider, report.model].filter(Boolean).join(" · ") : "Usage unavailable"}</dd></div>
      <div><dt>Reporting period</dt><dd>{report?.periodStart && report?.periodEnd ? `${report.periodStart} – ${report.periodEnd}` : "Usage unavailable"}</dd></div>
      <div><dt>Server enforcement</dt><dd>{report?.serverEnforcement === true ? "Available" : report?.serverEnforcement === false ? "Unavailable" : "Usage unavailable"}</dd></div>
    </dl>
    <p className="spark-usage-footnote">Provider token categories vary. Values and totals appear only when explicitly reported; missing usage is never shown as zero.</p>
    <p className="spark-usage-footnote">A client-side threshold cannot guarantee protection from provider invoices. A server-enforced request limit is unavailable.</p>
  </section>;
}

export function ConnectedAiDrawer({ onClose, phase, usage, threshold, onThresholdChange }) {
  const phaseLabel = connectedAiPhaseLabel(phase);
  const thresholdState = tokenThresholdState(normalizeTokenUsageReport(usage)?.monthly?.totalReported, threshold);
  return <ZSheet title="Connected AI" sub="Personal provider accounts" onClose={onClose}>
    <div className="spark-byok-state" data-testid="spark-byok-state" data-phase={phase} role="status">
      <span className="spark-byok-state-icon" aria-hidden="true">{phase === CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE ? ZI.lock : ZI.info}</span>
      <div><b>{phaseLabel}</b><p>No verified BYOK capability is available in this backend.</p></div>
    </div>
    <ZNote kind="lock">Personal API access stays disabled until a secure server capability confirms adult eligibility, School role policy and explicit billing consent. Minors, age-unverified accounts and School Student accounts cannot connect under the current policy.</ZNote>
    <div className="spark-byok-providers" aria-label="Supported provider targets">
      {["OpenAI API", "Anthropic API", "Google Gemini API", "OpenRouter API"].map((provider) => <button key={provider} type="button" disabled aria-disabled="true"><span>{provider}</span><small>Unavailable</small></button>)}
    </div>
    <ZBtn disabled className="spark-byok-connect">Connect provider</ZBtn>
    <p className="spark-usage-footnote">No key field is shown. No key is collected, submitted, persisted or logged. If BYOK is authorized later, provider billing is separate; a ChatGPT subscription does not include OpenAI API billing.</p>
    <TokenMeter usage={usage} />
    <section className="spark-token-threshold" aria-labelledby="spark-token-threshold-title">
      <h3 id="spark-token-threshold-title">Monthly warning threshold</h3>
      <ZField label="Token warning threshold" hint="Held in this screen only. It is not saved, enforced or an invoice cap.">
        <input className="zk-input" type="number" min="1" step="1" inputMode="numeric" value={threshold} onChange={(e) => onThresholdChange(e.target.value)} aria-label="Token warning threshold" />
      </ZField>
      <p role="status" className="spark-usage-copy">{thresholdState === "reached" ? "Reported usage has reached this warning threshold." : thresholdState === "warning" ? "Reported usage is nearing this warning threshold." : thresholdState === "below" ? "Reported usage is below this warning threshold." : "Usage unavailable; the threshold cannot be compared."}</p>
      <p className="spark-usage-footnote">The threshold only describes a future warning state when verified usage exists. It cannot stop provider charges.</p>
    </section>
  </ZSheet>;
}

function SparkUsageSession({ ctx }) {
  const [load, setLoad] = useState(() => ({ phase: ctx.user ? "loading" : "signed_out", value: null }));
  const [revision, setRevision] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [connectedAi, setConnectedAi] = useState({ phase: CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE });
  const [threshold, setThreshold] = useState("");
  const connectedAiClient = useMemo(() => createSparkConnectedAiClient(), []);
  const scope = moduleSessionKey(ctx);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!ctx.user) {
      setLoad({ phase: "signed_out", value: null });
      return () => { active = false; controller.abort(); };
    }
    if (!moduleSessionReady(ctx)) {
      setLoad({ phase: "session_unavailable", value: null });
      return () => { active = false; controller.abort(); };
    }
    setLoad({ phase: "loading", value: null });
    const scoped = sessionRequests(ctx);
    scoped.api(`${BASE}/status`, { signal: controller.signal }).then((payload) => {
      if (!active || !moduleSessionReady(ctx) || moduleSessionKey(ctx) !== scope) return;
      const value = normalizeSparkStatus(payload);
      setLoad(value ? { phase: "ready", value } : { phase: "error", value: null });
    }).catch((error) => {
      if (!active || controller.signal.aborted || error?.code === "SESSION_CHANGED") return;
      if (!moduleSessionReady(ctx) || moduleSessionKey(ctx) !== scope) return;
      setLoad({ phase: "error", value: null });
    });
    return () => { active = false; controller.abort(); };
  }, [ctx, revision, scope]);

  useEffect(() => {
    let active = true;
    connectedAiClient.getConnectionState().then((state) => {
      if (active) setConnectedAi(state);
    }).catch(() => {
      if (active) setConnectedAi({ phase: CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE });
    });
    return () => { active = false; };
  }, [connectedAiClient, scope]);

  const retry = () => {
    if (!moduleSessionReady(ctx)) return;
    setLoad({ phase: "loading", value: null });
    setRevision((n) => n + 1);
  };

  const engineLabel = load.value?.engine?.label || "Spark engine unavailable";
  const quota = load.value?.quota || null;
  const exhausted = quota?.remaining === 0;
  return <section className="spark-usage-panel" aria-labelledby="spark-usage-title" data-testid="spark-usage-panel" data-load-state={load.phase}>
    <div className="spark-usage-panel-head">
      <div><span className="zsp-kick">SPARK ACCOUNT</span><h2 id="spark-usage-title">Usage &amp; connected AI</h2></div>
      {load.phase === "ready" && <ZBtn kind="sec" full={false} onClick={retry} aria-label="Refresh Spark usage">Refresh</ZBtn>}
    </div>
    {load.phase === "signed_out" && <ZNote kind="lock">Sign in to view account-scoped Spark usage.</ZNote>}
    {load.phase === "session_unavailable" && <ZNote kind="lock">Your session is changing. Usage remains hidden until it is confirmed.</ZNote>}
    {load.phase === "loading" && <p className="spark-usage-unavailable" role="status">Loading your Spark usage…</p>}
    {load.phase === "error" && <ZNote kind="err" icon={ZI.alert}>Spark usage is unavailable right now. <button type="button" className="zk-link" onClick={retry}>Try again</button></ZNote>}
    {load.phase === "ready" && <>
      <div className="spark-engine-row"><span>Current Spark engine</span><strong data-testid="spark-engine-mode">{engineLabel}</strong></div>
      {load.value.engine.mode === "unavailable" && <ZNote kind="lock">Spark cannot answer while the server provider is unavailable. No alternative provider is used.</ZNote>}
      {load.value.engine.mode === "unconfirmed" && <ZNote kind="err">The server did not confirm an engine mode. No message should be sent until it is available.</ZNote>}
      {quota ? <>
        <SparkQuotaMeter quota={quota} />
        <p className="spark-usage-copy">Resets at {formatSparkReset(quota.resetAt)}. The current backend counts daily messages; weighted credits are not active.</p>
        {exhausted && <ZNote kind="info">Today’s Spark message quota is used. Your chats remain available; quota-consuming messages are blocked until reset.</ZNote>}
      </> : <ZNote kind="info">The server did not provide a valid quota summary.</ZNote>}
    </>}
    <div className="spark-usage-actions">
      <ZBtn kind="sec" onClick={() => setDrawer(true)} aria-haspopup="dialog">Open Connected AI</ZBtn>
    </div>
    {drawer && <ConnectedAiDrawer onClose={() => setDrawer(false)} phase={connectedAi.phase || CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE} usage={null} threshold={threshold} onThresholdChange={setThreshold} />}
  </section>;
}

export default function SparkUsagePanel({ ctx }) {
  return <SparkUsageSession key={moduleSessionKey(ctx)} ctx={ctx} />;
}
