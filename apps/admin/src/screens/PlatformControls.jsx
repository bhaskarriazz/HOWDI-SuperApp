import React from "react";
import { EmptyState, PageHead, stateView, useLive, when } from "../core.jsx";

const moduleNames = {
  CONNECT: "Connect",
  SHOP: "Shop",
  WORKS: "Work",
  LEARN: "Learn",
  HPAY: "HPay",
  MY_HOWDI: "My HOWDI",
};

function RegistryTable({ rows, type }) {
  if (!rows.length) return <EmptyState what={type === "module" ? "module control records" : "feature flag records"} />;
  if (type === "module") return <div style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Module control records">
    <thead><tr><th>Module</th><th>Enabled record</th><th>Maintenance record</th><th>Message</th><th>Last recorded</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.module}>
      <td data-l="Module"><b>{moduleNames[row.module] || row.module}</b></td>
      <td data-l="Enabled record"><span className={row.enabled ? "chip neutral" : "chip hold"}>{row.enabled ? "Enabled" : "Disabled"}</span></td>
      <td data-l="Maintenance record">{row.maintenance_mode ? "On" : "Off"}</td>
      <td data-l="Message">{row.maintenance_message || "—"}</td>
      <td data-l="Last recorded">{when(row.updated_at)}</td>
    </tr>)}</tbody>
  </table></div>;
  return <div style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Feature flag records">
    <thead><tr><th>Flag key</th><th>Module</th><th>Enabled record</th><th>Saved rollout</th><th>Kill-switch record</th><th>Last recorded</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.flag_key}>
      <td data-l="Flag key"><code>{row.flag_key}</code></td><td data-l="Module">{moduleNames[row.module] || row.module}</td>
      <td data-l="Enabled record"><span className={row.enabled ? "chip neutral" : "chip hold"}>{row.enabled ? "Enabled" : "Disabled"}</span></td>
      <td data-l="Saved rollout">{row.rollout_percentage == null ? "Not configured" : `${row.rollout_percentage}%`}</td>
      <td data-l="Kill-switch record">{row.kill_switch == null ? "Not configured" : row.kill_switch ? "On" : "Off"}</td>
      <td data-l="Last recorded">{when(row.updated_at)}</td>
    </tr>)}</tbody>
  </table></div>;
}

export default function PlatformControls() {
  const modules = useLive("/api/admin/v165c/module-controls");
  const flags = useLive("/api/admin/v165c/feature-flags");
  const moduleResult = modules.kind === "ok" && !Array.isArray(modules.data?.controls) ? { kind: "error" } : modules;
  const flagResult = flags.kind === "ok" && !Array.isArray(flags.data?.flags) ? { kind: "error" } : flags;
  const moduleState = stateView(moduleResult, { what: "module controls", need: "platform.config.read" });
  const flagState = stateView(flagResult, { what: "feature flags", need: "platform.config.read" });
  return <>
    <PageHead kicker="ADMIN · PLATFORM CONFIG" title="Feature controls">
      <button className="btn" type="button" onClick={() => { modules.reload(); flags.reload(); }}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="platform-controls-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Registry view only</b>
      <p className="hint" style={{ marginBottom: 0 }}>These rows show saved configuration records. Rollout and kill-switch values are limited to validated fields from the stored config. Changes are disabled until independent approval and verified runtime bindings are available. Runtime routes have not been verified to consume this registry, so these records do not establish module availability. Other configuration payloads and internal actor identifiers are not exposed.</p>
    </div></div>
    <div className="split">
      <section className="card"><div className="pad">
        <div className="sectionlbl">MODULE CONTROL RECORDS</div>
        {moduleState || <RegistryTable rows={modules.data.controls} type="module" />}
      </div></section>
      <section className="card"><div className="pad">
        <div className="sectionlbl">FEATURE FLAG RECORDS</div>
        {flagState || <RegistryTable rows={flags.data.flags} type="flag" />}
      </div></section>
    </div>
  </>;
}
