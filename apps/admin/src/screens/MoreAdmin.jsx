import React from "react";
import { PageHead } from "../core.jsx";

// ARV-007, ARV-013, ARV-014 and the LAD-001..003 lifecycle consoles. NEW ZEN-CONSISTENT PROPOSALS composed from the Atlas titles, awaiting final
// visual acceptance. No backend exists for any of them: nothing here grants a capability, starts a support session, changes a staff role,
// moves an account's lifecycle, memorialises a profile or runs a deletion job. Each screen says so and shows no records.
const WHY = {
  "regulated": "Regulated capabilities stay off. No capability can be switched on from here.",
  "view-as": "Support view-as sessions aren't available. No one can view an account as its owner, and no session is started.",
  "staff-roles": "Staff admin roles aren't managed here yet. Admin access is still set in the server configuration, and no role is changed from this screen.",
  "lifecycle": "Account lifecycle states aren't available yet. No account is deactivated, restored or moved between states from here.",
  "memorials": "Memorial and death reports aren't available yet. No report is received, verified or acted on, and no profile is memorialised.",
  "dormancy": "Dormancy and deletion jobs don't exist yet. Nothing is scheduled, run or deleted."
};
export const MORE = [
  ["regulated", "Regulated capability gate", "ARV-007"], ["view-as", "Support view-as session", "ARV-013"], ["staff-roles", "Staff admin roles", "ARV-014"],
  ["lifecycle", "Lifecycle state console", "LAD-001"], ["memorials", "Memorial & death reports", "LAD-002"], ["dormancy", "Dormancy & deletion jobs", "LAD-003"]
];
export default function MoreAdmin({ route }) {
  const m = MORE.find((x) => x[0] === route) || MORE[0];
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
