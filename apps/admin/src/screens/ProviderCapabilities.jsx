import React from "react";
import { EmptyState, PageHead, stateView, useLive } from "../core.jsx";

const title = (value) => String(value || "Unknown").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

function Capability({ label, enabled }) {
  return <span className={`chip ${enabled ? "neutral" : "hold"}`}>{label}: {enabled ? "recorded" : "not recorded"}</span>;
}

export default function ProviderCapabilities() {
  const state = useLive("/api/admin/logistics/providers");
  const result = state.kind === "ok" && (!Array.isArray(state.data?.providers) || state.data?.runtime_verified !== false)
    ? { kind: "error", message: "The provider service returned an unexpected response." } : state;
  const blocked = stateView(result, { what: "provider capability registry", need: "platform.config.read" });
  const providers = state.kind === "ok" && Array.isArray(state.data?.providers) ? state.data.providers : [];

  return <>
    <PageHead kicker="ADMIN · PLATFORM OPERATIONS" title="Provider capabilities">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <section className="card" data-testid="provider-capabilities-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Registry view only</b>
      <p className="hint" style={{ marginBottom: 0 }}>These are stored capability records, not live provider health checks. Credentials, configuration JSON and free-text notes are not returned. Provider changes remain disabled until independent approval and verified runtime controls exist.</p>
    </div></section>
    {blocked || (providers.length ? <div className="card"><div className="pad" style={{ overflowX: "auto" }}>
      <table className="tbl stackm" aria-label="Provider capability records">
        <thead><tr><th>Provider</th><th>Enabled record</th><th>Operational record</th><th>Service zones</th><th>Recorded capabilities</th><th>Runtime check</th></tr></thead>
        <tbody>{providers.map((provider) => <tr key={provider.provider_key}>
          <td data-l="Provider"><b>{provider.provider_name}</b><div className="hint">{title(provider.provider_type)}</div></td>
          <td data-l="Enabled record">{provider.enabled_record ? "Enabled" : "Disabled"}</td>
          <td data-l="Operational record">{provider.operational_record ? "Marked operational" : "Not marked operational"}</td>
          <td data-l="Service zones">{provider.active_service_zone_count} active · {provider.total_service_zone_count} total</td>
          <td data-l="Recorded capabilities"><div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
            <Capability label="Pickup" enabled={provider.capabilities?.pickup} />
            <Capability label="Tracking" enabled={provider.capabilities?.tracking} />
            <Capability label="COD" enabled={provider.capabilities?.cash_on_delivery} />
            <Capability label="Reverse" enabled={provider.capabilities?.reverse_delivery} />
          </div></td>
          <td data-l="Runtime check"><span className="chip hold">Not tested</span></td>
        </tr>)}</tbody>
      </table>
    </div></div> : !blocked ? <EmptyState what="provider registry records" /> : null)}
  </>;
}
