import React from "react";
import { PageHead, Denied } from "../core.jsx";
import SupportAccess from "./SupportAccess.jsx";
import StaffRoles from "./StaffRoles.jsx";
import PlatformControls from "./PlatformControls.jsx";
import AccountLifecycle from "./AccountLifecycle.jsx";
import ProviderCapabilities from "./ProviderCapabilities.jsx";
import RuntimeIncidents from "./RuntimeIncidents.jsx";
import NotificationActivity from "./NotificationActivity.jsx";
import { holds } from "../live.js";

// Remaining capability, memorialization and dormancy proposals stay fail-closed. Support access and staff roles reuse their established
// permissioned services. Account lifecycle is a read-only projection of the existing status/event contract; no destructive action is exposed.
const WHY = {
  "regulated": "Regulated capabilities stay off. No capability can be switched on from here.",
  "memorials": "Memorial and death reports aren't available yet. No report is received, verified or acted on, and no profile is memorialised.",
  "dormancy": "Dormancy and deletion jobs don't exist yet. Nothing is scheduled, run or deleted."
};
export const MORE = [
  ["regulated", "Regulated capability gate", "ARV-007"], ["view-as", "Support view-as session", "ARV-013"], ["staff-roles", "Staff admin roles", "ARV-014"],
  ["feature-controls", "Feature controls", "ADM-OPS"], ["provider-capabilities", "Provider capabilities", "ADM-016"],
  ["runtime-incidents", "Runtime incidents", "ADM-022"],
  ["notification-activity", "Notification activity", "ADM-018"],
  ["lifecycle", "Account lifecycle", "LAD-001"], ["memorials", "Memorial & death reports", "LAD-002"], ["dormancy", "Dormancy & deletion jobs", "LAD-003"]
];
// Support access and staff-role routes are governed by their existing workflows. Lifecycle records are visible only under the masked platform user-read grant.
export default function MoreAdmin({ route, grants, search = "" }) {
  const m = MORE.find((x) => x[0] === route) || MORE[0];
  if (m[0] === "view-as") return holds(grants, "support.access.read") ? <SupportAccess grants={grants} /> : <><PageHead kicker={`${m[2]} · PROPOSAL`} title={m[1]} /><Denied need="support.access.read" /></>;
  if (m[0] === "staff-roles") return <StaffRoles />;
  if (m[0] === "feature-controls") return holds(grants, "platform.config.read") ? <PlatformControls grants={grants} /> : <><PageHead kicker="ADM-OPS" title={m[1]} /><Denied need="platform.config.read" /></>;
  if (m[0] === "lifecycle") return holds(grants, "users.read.masked") ? <AccountLifecycle search={search} /> : <><PageHead kicker={`${m[2]} · ADMIN`} title={m[1]} /><Denied need="users.read.masked" /></>;
  if (m[0] === "provider-capabilities") return holds(grants, "platform.config.read") ? <ProviderCapabilities /> : <><PageHead kicker={`${m[2]} · ADMIN`} title={m[1]} /><Denied need="platform.config.read" /></>;
  if (m[0] === "runtime-incidents") return holds(grants, "audit.read") ? <RuntimeIncidents grants={grants} /> : <><PageHead kicker={`${m[2]} · ADMIN`} title={m[1]} /><Denied need="audit.read" /></>;
  if (m[0] === "notification-activity") return holds(grants, "platform.config.read") ? <NotificationActivity /> : <><PageHead kicker={`${m[2]} · ADMIN`} title={m[1]} /><Denied need="platform.config.read" /></>;
  return (
    <>
      <PageHead kicker={`${m[2]} · PROPOSAL`} title={m[1]} />
      <div className="card"><div className="pad">
        <p className="chip soft" style={{ margin: "0 0 14px" }}>New proposal — awaiting final visual acceptance</p>
        <p style={{ margin: 0 }} data-testid={m[2]}>{WHY[m[0]]}</p>
      </div></div>
    </>
  );
}
