import React from "react";
import { PageHead, Denied } from "../core.jsx";
import SupportAccess from "./SupportAccess.jsx";
import StaffRoles from "./StaffRoles.jsx";
import PlatformControls from "./PlatformControls.jsx";
import { holds } from "../live.js";

// ARV-007, ARV-013, ARV-014 and the LAD-001..003 lifecycle consoles. NEW ZEN-CONSISTENT PROPOSALS composed from the Atlas titles, awaiting final
// visual acceptance. No backend exists for any of them: nothing here grants a capability, starts a support session, changes a staff role,
// moves an account's lifecycle, memorialises a profile or runs a deletion job. Each screen says so and shows no records.
const WHY = {
  "regulated": "Regulated capabilities stay off. No capability can be switched on from here.",
    "lifecycle": "Account lifecycle states aren't available yet. No account is deactivated, restored or moved between states from here.",
  "memorials": "Memorial and death reports aren't available yet. No report is received, verified or acted on, and no profile is memorialised.",
  "dormancy": "Dormancy and deletion jobs don't exist yet. Nothing is scheduled, run or deleted."
};
export const MORE = [
  ["regulated", "Regulated capability gate", "ARV-007"], ["view-as", "Support view-as session", "ARV-013"], ["staff-roles", "Staff admin roles", "ARV-014"],
  ["feature-controls", "Feature controls", "ADM-OPS"],
  ["lifecycle", "Lifecycle state console", "LAD-001"], ["memorials", "Memorial & death reports", "LAD-002"], ["dormancy", "Dormancy & deletion jobs", "LAD-003"]
];
// ARV-013 and ARV-014 are live (customer-authorised support access; staff roles). The rest still say plainly that they are not available.
export default function MoreAdmin({ route, grants }) {
  const m = MORE.find((x) => x[0] === route) || MORE[0];
  if (m[0] === "view-as") return holds(grants, "support.access.read") ? <SupportAccess grants={grants} /> : <><PageHead kicker={`${m[2]} · PROPOSAL`} title={m[1]} /><Denied need="support.access.read" /></>;
  if (m[0] === "staff-roles") return <StaffRoles />;
  if (m[0] === "feature-controls") return holds(grants, "platform.config.read") ? <PlatformControls /> : <><PageHead kicker="ADM-OPS" title={m[1]} /><Denied need="platform.config.read" /></>;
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
