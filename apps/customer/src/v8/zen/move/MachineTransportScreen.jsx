import { usePreviewRequest } from "./previewRequests.jsx";
// HOWDI Zen V2 — MOVE: MACH01 (AG09 / M16) Tractor & Agricultural Machinery Transportation
// Ported from approved AG09 foundation (claude-temp/agri-field-k03:366c119).
// Move carries machines on flatbed carriers; Work manages machinery hiring and operators (FD-A1).
import { useState } from "react";
import { ZI, ZCard, ZRow, ZBtn, ZChips, ZField, ZInput, ZRadio, ZNote, ZToggle, ZPreviewBanner } from "../ZenKit.jsx";
import { RI } from "../roles/rolesShared.jsx";
import { Screen, useMove, PREVIEW_MSG } from "./moveCore.jsx";

const MACHINES = [
  ["tractor", "Tractor"],
  ["harvester", "Combine Harvester"],
  ["rotavator", "Rotavator / Tiller"],
  ["cultivator", "Cultivator / Plough"],
  ["seed_drill", "Seed Drill / Planter"],
  ["baler", "Straw Baler"],
  ["other", "Other Implement"],
];

const LOADING_OPTIONS = [
  ["owner", "I will drive it on", "Owner / operator loads machine onto carrier"],
  ["driver", "Driver assists", "Driver assists with ramps, winch and tie-downs"],
  ["ramp", "Needs hydraulic ramp", "Requires carrier equipped with hydraulic tilt/ramp"],
];

const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => {
  const d = new Date(Date.now() + 86400e3);
  d.setHours(8, 0, 0, 0);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T08:00`;
};

export function MACH01({ go, back, say, ctx }) {
  const requestPreview = usePreviewRequest(go, say);
  const { draft } = useMove();
  const [kind, setKind] = useState("tractor");
  const [weight, setWeight] = useState("");
  const [from, setFrom] = useState(draft.pickup || "");
  const [to, setTo] = useState("");
  const [load, setLoad] = useState("owner");
  const [isScheduled, setIsScheduled] = useState(false);
  const [when, setWhen] = useState(whenDefault);

  const handleRequest = () => {
    if (!from.trim()) {
      say("Enter a pickup location.");
      return;
    }
    if (!to.trim()) {
      say("Enter a transport destination.");
      return;
    }
    const machLabel = MACHINES.find((m) => m[0] === kind)?.[1] || "Machine";
    requestPreview({
      serviceType: "machinery",
      payload: { machine_kind: kind, weight_kg: Number(weight || 1000), loading_method: load },
      title: `Carrier · ${machLabel}`,
      vehicle: "Flatbed Heavy Carrier",
      machine: machLabel,
      weight: weight ? `${weight} kg` : "Standard weight",
      from,
      to,
      scheduled: isScheduled ? when : null,
    });
  };

  return (
    <Screen id="MACH01" kicker="MOVE · MACHINERY CARRIER" title="Move a Machine" onBack={back} needsData={false}>
      {() => (
        <>
          <ZPreviewBanner>Preview — Agricultural machinery carrier transport. Flatbed availability, route permits and transit rates are sample preview estimates.</ZPreviewBanner>

          {/* Cross-Pillar Clarification Banner */}
          <ZCard pad={false}>
            <div className="zmv-work-bridge">
              <span className="zmv-bridge-ic">{RI.tractor}</span>
              <div className="zmv-bridge-tx">
                <b>Looking to hire a tractor or operator to work your land?</b>
                <small>Hiring machinery to plough or harvest your fields is managed under <b>Work</b>.</small>
              </div>
              <button
                type="button"
                className="zk-btn sec zmv-btn-sm"
                onClick={() => (ctx?.openArea ? ctx.openArea("work") : say("Navigating to Work pillar..."))}
              >
                Hire on Work →
              </button>
            </div>
          </ZCard>

          <ZNote kind="info">
            This service is for carrying a heavy machine on a transport flatbed vehicle from one field or district to another.
          </ZNote>

          <ZField label="Machine type">
            <ZChips scroll items={MACHINES} value={kind} onChange={setKind} />
          </ZField>

          <ZField label="Approximate weight (kg)" hint="Used to match carrier capacity and axle rating">
            <ZInput
              inputMode="numeric"
              value={weight}
              onChange={(e) => setWeight(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="e.g. 2400 (Tractor) or 6500 (Harvester)"
            />
          </ZField>

          <ZCard pad={false}>
            <div style={{ padding: "12px 14px" }}>
              <ZField label="Pick up location">
                <ZInput
                  value={from}
                  maxLength={100}
                  onChange={(e) => setFrom(e.target.value)}
                  placeholder="Field location, farm shed or workshop"
                />
              </ZField>
            </div>
            <div style={{ borderTop: "1px solid var(--z-line)", padding: "12px 14px" }}>
              <ZField label="Take to (Destination)">
                <ZInput
                  value={to}
                  maxLength={100}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="Destination field, repair facility or district"
                />
              </ZField>
            </div>
          </ZCard>

          <ZField label="Loading arrangement">
            <ZRadio items={LOADING_OPTIONS} value={load} onChange={setLoad} />
          </ZField>

          <ZCard pad={false}>
            <div className="zk-row" style={{ borderBottom: isScheduled ? "1px solid var(--z-line)" : 0 }}>
              <span className="zk-rt">
                <b>Schedule transport date</b>
                <small>{isScheduled ? "Advance booking" : "Earliest carrier dispatch"}</small>
              </span>
              <ZToggle on={isScheduled} onChange={setIsScheduled} label="Schedule transport date" />
            </div>
            {isScheduled && (
              <div className="zk-row" style={{ borderBottom: 0 }}>
                <span className="zf-ic">{ZI.calendar}</span>
                <span className="zk-rt"><b>Loading time</b></span>
                <input
                  type="datetime-local"
                  className="zk-input"
                  style={{ width: "auto" }}
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                  aria-label="Machinery loading date and time"
                />
              </div>
            )}
          </ZCard>

          <ZNote icon={ZI.shield}>
            Oversize loads (such as combine harvesters with cutter headers attached) require state route clearance permits. Operators check transport clearance before assignment.
          </ZNote>

          <ZBtn onClick={handleRequest}>
            Request Machine Carrier
          </ZBtn>
        </>
      )}
    </Screen>
  );
}

export const AG09 = MACH01;
export const M16 = MACH01;
